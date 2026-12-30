import { orderVisibility } from "./order-visibility";
import { ConfirmAction } from "./ConfirmAction";
import { useT } from "~/i18n";
import { useCallback, useMemo, useRef, useState } from "react";
import { Welcome } from "./Welcome";
import { Pause, Play } from "lucide-react";
import { useSuspenseSnapshot, useSessionEvents, useSendControl } from "~/client";
import type { Session } from "~/client";
import { StreamingDelta } from "./StreamingDelta";
import { groupConsecutiveTools } from "./group-tools";
import { VirtualizedFeed } from "./VirtualizedFeed";

function findSchedulerSession(sessions: Session[]): Session | undefined {
  return sessions.find((s) => s.task_key?.toLowerCase().trim() === "schedule");
}

export function SchedulerFeed() {
  const t = useT();
  const { data: snapshot } = useSuspenseSnapshot();
  const { mutate: send, isPending, isError } = useSendControl();
  const [input, setInput] = useState("");

  const schedulerSession = findSchedulerSession(snapshot.sessions);
  const activeSchedulerSession = snapshot.active.find(
    (s) => s.task_key?.toLowerCase().trim() === "schedule" && s.status === "running",
  );
  const {
    bootstrapScheduleRunning: isBootstrappingSchedule,
    bootstrapSchedulePending: isBootstrappingSchedulePending,
  } = orderVisibility(snapshot);
  const isSchedulerThinking =
    snapshot.loop_state === "running" && Boolean(activeSchedulerSession?.current_action?.trim());
  const initialEvents = schedulerSession?.id
    ? snapshot.events_by_session[schedulerSession.id]
    : undefined;
  const { data: events = [] } = useSessionEvents(schedulerSession?.id, initialEvents);

  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const resizeTextarea = useCallback(() => {
    const el = textareaRef.current;
    if (!el) {
      return;
    }
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, []);

  const items = useMemo(() => groupConsecutiveTools(events), [events]);

  const paused = snapshot.loop_state === "paused";
  let emptyMessage: React.ReactNode | undefined;
  if (events.length === 0) {
    if (isBootstrappingSchedule || isBootstrappingSchedulePending) {
      emptyMessage = t("Bootstrapping schedule skill. This usually takes a few seconds.");
    } else if (!schedulerSession || schedulerSession.status === "failed" || paused) {
      emptyMessage = <Welcome paused={paused} failed={schedulerSession?.status === "failed"} />;
    } else {
      emptyMessage = t("Waiting for scheduler activity");
    }
  }

  function toggleSchedule() {
    send({ action: paused ? "resume" : "pause" });
  }

  function handleSubmit() {
    const prompt = input.trim();
    if (!prompt || isPending) {
      return;
    }
    send({ action: "steer", target: "schedule", prompt });
    setInput("");
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (
      e.key === "Enter" &&
      !e.nativeEvent.isComposing &&
      e.nativeEvent.keyCode !== 229 &&
      !e.shiftKey
    ) {
      e.preventDefault();
      handleSubmit();
    }
  }

  function handleStopAll() {
    send({ action: "stop-all" });
  }

  function handleStop() {
    if (schedulerSession) {
      send({ action: "stop", name: schedulerSession.id });
    }
  }

  function renderInputLabel() {
    if (isBootstrappingSchedule || isBootstrappingSchedulePending) {
      return t("Bootstrapping schedule skill...");
    }
    if (isSchedulerThinking) {
      return (
        <>
          <span className="thinking-dots">
            <span className="thinking-dot" />
            <span className="thinking-dot" />
            <span className="thinking-dot" />
          </span>
          {t("Thinking…")}
        </>
      );
    }
    return t("Talk to the scheduler...");
  }

  return (
    <>
      <header className="feed-header">
        <div className="feed-title">
          {t("Scheduler")}
          <span className="feed-badge badge-task">{t(snapshot.loop_state)}</span>
          {(isBootstrappingSchedule || isBootstrappingSchedulePending) && (
            <span className="feed-badge badge-task">{t("bootstrap")}</span>
          )}
          {schedulerSession && <span className="feed-badge">{schedulerSession.model}</span>}
        </div>
        <div className="feed-actions">
          <ConfirmAction
            prompt={paused ? t("Resume scheduling for this project and its backlog?") : undefined}
            className="feed-action-btn schedule-control"
            disabled={isPending || snapshot.loop_state === "draining"}
            onClick={toggleSchedule}
          >
            {paused ? <Play size={14} /> : <Pause size={14} />}
            {t(paused ? "Resume" : "Pause")}
          </ConfirmAction>
          {snapshot.active.length > 0 && (
            <ConfirmAction
              prompt={t("Stop all running agents?")}
              className="feed-action-btn stop-btn"
              onClick={handleStopAll}
              disabled={isPending}
            >
              {t("Stop All")}
            </ConfirmAction>
          )}
        </div>
      </header>

      {isError && (
        <p className="control-error" role="alert">
          {t("Command failed. Try again.")}
        </p>
      )}

      <VirtualizedFeed
        items={items}
        emptyMessage={emptyMessage}
        tail={
          isSchedulerThinking && schedulerSession?.id ? (
            <StreamingDelta sessionId={schedulerSession.id} />
          ) : undefined
        }
      />

      <div className="input-area">
        <div className="input-label">{renderInputLabel()}</div>
        <div className="input-row">
          <div className="input-row-field">
            <textarea
              aria-label={t("Scheduler instructions")}
              ref={textareaRef}
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                resizeTextarea();
              }}
              onKeyDown={handleKeyDown}
              placeholder={t("Enter instructions or critique...")}
              rows={1}
            />
            <div className="input-hint">
              <kbd>Enter</kbd>
              <span>{t("send")}</span>
              <kbd>Shift+Enter</kbd>
              <span>{t("newline")}</span>
            </div>
          </div>
          <div className="input-row-actions">
            {isSchedulerThinking && (
              <button type="button" className="btn-stop" onClick={handleStop} disabled={isPending}>
                {isPending ? t("Stopping…") : t("Stop")}
              </button>
            )}
            <button
              type="button"
              className="btn-submit"
              onClick={handleSubmit}
              disabled={isPending || !input.trim()}
            >
              {t("Send")}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
