import { useT } from "~/i18n";
import { useState, useRef, useEffect } from "react";
import { useSendControl } from "~/client";
import type { PendingReviewItem } from "~/client";

export function ReviewBanner({ review }: { review: PendingReviewItem }) {
  const t = useT();
  const { mutate: send, isPending, variables, data, isError } = useSendControl();
  const [showFeedback, setShowFeedback] = useState(false);
  const [feedback, setFeedback] = useState("");

  const changeButton = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  useEffect(() => {
    if (restoreFocus.current && !showFeedback && !isPending) {
      changeButton.current?.focus();
      restoreFocus.current = false;
    }
  }, [showFeedback, isPending]);
  const pending = isPending ? variables?.action : undefined;
  const failed = isError || data?.status === "error";

  function handleMerge() {
    send({ action: "merge", order_id: review.order_id });
  }

  function handleReject() {
    send({ action: "reject", order_id: review.order_id });
  }

  function handleRequestChanges() {
    if (!showFeedback) {
      setShowFeedback(true);
      return;
    }
    if (isPending || !feedback.trim()) {
      return;
    }
    send(
      { action: "request-changes", order_id: review.order_id, prompt: feedback.trim() },
      {
        onSuccess: (ack) => {
          if (ack.status === "ok") {
            setShowFeedback(false);
            setFeedback("");
            changeButton.current?.focus();
          }
        },
      },
    );
  }

  let requestChangesLabel = t("REQUEST CHANGES");
  if (pending === "request-changes") {
    requestChangesLabel = t("SENDING…");
  } else if (showFeedback) {
    requestChangesLabel = t("SEND");
  }

  return (
    <div className="review-banner mx-4 mb-2" aria-busy={isPending}>
      <div className="review-banner-title mb-1">{t("Ready for review")}</div>
      {review.reason && (
        <div className="text-xs font-body text-neutral-400 mb-3">{review.reason}</div>
      )}

      {failed && (
        <p role="alert" className="text-red mb-2">
          {t(
            variables?.action === "request-changes"
              ? "Submission failed. Your draft is still here."
              : "Command failed. Try again.",
          )}
        </p>
      )}
      {showFeedback && (
        <div className="mb-3">
          <input
            type="text"
            disabled={isPending}
            aria-label={t("What needs to change?")}
            className="review-banner-input w-full px-3 py-2 font-body text-sm text-text-primary outline-none"
            placeholder={t("What needs to change?")}
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                !e.nativeEvent.isComposing &&
                e.nativeEvent.keyCode !== 229
              ) {
                handleRequestChanges();
              }
              if (e.key === "Escape" && !e.nativeEvent.isComposing) {
                restoreFocus.current = true;
                setShowFeedback(false);
              }
            }}
            autoFocus
          />
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={handleMerge}
          disabled={isPending}
          className="review-banner-button review-banner-merge"
        >
          {pending === "merge" ? t("MERGING…") : t("MERGE")}
        </button>
        <button
          type="button"
          onClick={handleReject}
          disabled={isPending}
          className="review-banner-button review-banner-reject"
        >
          {pending === "reject" ? t("REJECTING…") : t("REJECT")}
        </button>
        <button
          type="button"
          ref={changeButton}
          aria-expanded={showFeedback}
          onClick={handleRequestChanges}
          disabled={isPending || (showFeedback && !feedback.trim())}
          className="review-banner-button review-banner-changes"
        >
          {requestChangesLabel}
        </button>
      </div>
    </div>
  );
}
