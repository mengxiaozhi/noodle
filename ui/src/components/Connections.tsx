import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Check, Copy, RefreshCw, Terminal } from "lucide-react";
import { useConfig, useSendControl, useSuspenseSnapshot } from "~/client";
import type { ConfigDefaults } from "~/client";
import { SelectionMarker } from "./SelectionMarker";
import { useT } from "~/i18n";

const providers = {
  gemini: { name: "Gemini CLI", login: "npx @google/gemini-cli", model: "auto" },
  codex: { name: "Codex", login: "codex login", model: "gpt-5.4" },
  claude: { name: "Claude Code", login: "claude auth login", model: "claude-opus-4-6" },
};
type Provider = keyof typeof providers;
const ids: Provider[] = ["codex", "claude", "gemini"];

function LoginCommand({ command }: { command: string }) {
  const t = useT();
  const [status, setStatus] = useState<"idle" | "copied" | "error">("idle");
  async function copy() {
    try {
      await navigator.clipboard.writeText(command);
      setStatus("copied");
    } catch {
      setStatus("error");
    }
  }
  return (
    <>
      <div className="login-command">
        <Terminal size={16} />
        <code>{command}</code>
        <button type="button" onClick={copy}>
          {status === "copied" ? <Check size={14} /> : <Copy size={14} />}
          {t(status === "copied" ? "Copied" : "Copy command")}
        </button>
      </div>
      {status === "error" && <p role="alert">{t("Select the command and copy it manually.")}</p>}
    </>
  );
}

export function Connections() {
  const t = useT();
  const { data, refetch, isFetching, isError } = useConfig();
  return (
    <main className="connections">
      <header className="feed-header">
        <h1 className="feed-title">{t("AI connections")}</h1>
        <button
          className="feed-action-btn"
          type="button"
          onClick={() => void refetch()}
          disabled={isFetching}
        >
          <RefreshCw className={isFetching ? "refreshing" : ""} size={14} />
          {t("Check again")}
        </button>
      </header>
      {isError && <p role="alert">{t("Unable to load AI settings.")}</p>}
      {!data && !isError && (
        <p className="loading-text" role="status">
          {t("Loading settings…")}
        </p>
      )}
      {data && <OrderForm config={data} checking={isFetching || isError} />}
    </main>
  );
}

function OrderForm({ config, checking }: { config: ConfigDefaults; checking: boolean }) {
  const t = useT();
  const { data: snapshot } = useSuspenseSnapshot();
  const { mutate, isPending } = useSendControl();
  const [provider, setProvider] = useState<Provider>(
    ids.find((id) => id === config.provider) ?? "codex",
  );
  const [models, setModels] = useState({
    gemini: providers.gemini.model,
    codex: providers.codex.model,
    claude: providers.claude.model,
    [config.provider]: config.model,
  });
  const tasks = config.task_types.filter((key) => key !== "schedule");
  const [selected, setSelected] = useState("");
  const defaultTask = tasks.includes("execute") ? "execute" : tasks[0];
  const task = tasks.includes(selected) ? selected : defaultTask;
  const [prompt, setPrompt] = useState("");
  const [notice, setNotice] = useState<"sent" | "error" | null>(null);
  const model = models[provider].trim();
  const local = config.runtime === "process";
  const available = !local || config.cli_available[provider];
  const ready = available && !checking && Boolean(task && prompt.trim() && model) && !isPending;
  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!ready) {
      return;
    }
    setNotice(null);
    mutate(
      {
        action: "enqueue",
        order_id: `ui-${crypto.randomUUID()}`,
        task_key: task,
        skill: task,
        model,
        provider,
        prompt: prompt.trim(),
      },
      {
        onSuccess: (ack) => {
          if (ack.status !== "ok") {
            setNotice("error");
            return;
          }
          setPrompt("");
          setNotice("sent");
        },
        onError: () => setNotice("error"),
      },
    );
  }
  return (
    <form onSubmit={submit} className="order-form">
      <h2>{t("New AI order")}</h2>
      <p>{t("Choose a CLI and model for this order. Your project defaults stay unchanged.")}</p>
      <fieldset disabled={isPending}>
        <legend>{t("CLI")}</legend>
        <div className="provider-options">
          <SelectionMarker selection={provider} />
          {ids.map((id) => (
            <label key={id} className={id === provider ? "chosen" : ""}>
              <input
                type="radio"
                name="provider"
                value={id}
                checked={provider === id}
                onChange={() => setProvider(id)}
              />
              <strong>{providers[id].name}</strong>
              {id === config.provider && <small>{t("Project default")}</small>}
              {local && (
                <span className={config.cli_available[id] ? "detected" : ""}>
                  {t(config.cli_available[id] ? "CLI detected" : "CLI missing")}
                </span>
              )}
            </label>
          ))}
        </div>
        {local ? (
          <>
            <p>
              {t(
                available
                  ? "Run this in your terminal to sign in. CLI detection does not verify login."
                  : "Install the CLI first, then restart mzx noodle if your PATH changed.",
              )}
            </p>
            <LoginCommand
              key={provider}
              command={
                provider === "gemini" && !available
                  ? "npm install -g @google/gemini-cli"
                  : providers[provider].login
              }
            />
            {provider === "gemini" && available && (
              <p>{t("Sign in with Google in the CLI. Use auto or enter a Gemini model ID.")}</p>
            )}
          </>
        ) : (
          <p>{t("Remote execution uses the runtime’s own CLI.")}</p>
        )}
        {provider === "claude" && (
          <p className="permission-note">
            {t("Claude Code runs with permission checks bypassed. Only submit trusted work.")}
          </p>
        )}
        <div className="order-fields">
          <label>
            {t("Model")}
            <input
              required
              maxLength={128}
              value={models[provider]}
              onChange={(e) => setModels({ ...models, [provider]: e.target.value })}
              placeholder={t("Choose a model available to your account.")}
            />
          </label>
          <label>
            {t("Skill")}
            <select required value={task ?? ""} onChange={(e) => setSelected(e.target.value)}>
              {tasks.map((key) => (
                <option value={key} key={key}>
                  {t(key)}
                </option>
              ))}
            </select>
          </label>
        </div>
        {!task && (
          <p role="alert">{t("No task skills found. Install an execute skill and check again.")}</p>
        )}
        <label>
          {t("Describe the work")}
          <textarea
            required
            maxLength={10_000}
            rows={4}
            value={prompt}
            onChange={(e) => {
              setPrompt(e.target.value);
              setNotice(null);
            }}
            placeholder={t("Describe a change and how to verify it…")}
          />
        </label>
      </fieldset>
      {snapshot.loop_state === "paused" && (
        <p>{t("Scheduling is paused. Resume in Live Feed when ready.")}</p>
      )}
      {notice === "error" && (
        <p role="alert">{t("Submission failed. Your draft is still here.")}</p>
      )}
      <footer>
        {available && task && !model && (
          <span>{t("Choose a model available to your account.")}</span>
        )}
        {available && task && model && !prompt.trim() && !notice && (
          <span>{t("Enter a task to enable submission.")}</span>
        )}
        {notice === "sent" && (
          <span role="status">
            <Check size={16} />
            {t("Order submitted")}
          </span>
        )}
        <Link to="/">{t("Back to feed")}</Link>
        <button type="submit" className="primary-action" disabled={!ready}>
          {t(isPending ? "Sending…" : "Submit order")}
          <ArrowRight size={16} />
        </button>
      </footer>
    </form>
  );
}
