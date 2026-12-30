import { useT } from "~/i18n";
import { useState } from "react";
import { useSuspenseSnapshot, useSendControl, useReviewDiff } from "~/client";
import type { PendingReviewItem } from "~/client";
import { DiffViewer } from "./DiffViewer";

function ReviewReport({ review }: { review: PendingReviewItem }) {
  const t = useT();
  const { data, isLoading, error } = useReviewDiff(review.order_id);

  return (
    <main className="review-report">
      <header className="feed-header">
        <div className="feed-title">
          {t("Quality Review:")}{" "}
          <span className="review-session-name">{review.session_id || review.order_id}</span>
          {review.task_key && <span className="feed-badge badge-task">{t(review.task_key)}</span>}
        </div>
        {review.reason && (
          <span
            style={{
              fontFamily: "var(--font-mono)",
              fontSize: 12,
              color: "var(--color-text-tertiary)",
            }}
          >
            {review.reason}
          </span>
        )}
      </header>

      <section className="review-section">
        <h2 className="review-section-title">{t("Generated Diff")}</h2>
        <DiffViewer
          diff={data?.diff ?? ""}
          stat={data?.stat ?? ""}
          isLoading={isLoading}
          error={error?.message}
        />
      </section>
    </main>
  );
}

function ReviewActions({ review }: { review: PendingReviewItem }) {
  const t = useT();
  const { mutate: send, isPending } = useSendControl();
  const [showFeedback, setShowFeedback] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [failed, setFailed] = useState(false);

  function handleMerge() {
    send({ action: "merge", order_id: review.order_id });
  }

  function handleRequestChanges() {
    if (!showFeedback) {
      setShowFeedback(true);
      return;
    }
    if (!feedback.trim() || isPending) {
      return;
    }
    setFailed(false);
    send(
      { action: "request-changes", order_id: review.order_id, prompt: feedback.trim() },
      {
        onSuccess: (ack) => {
          if (ack.status === "error") {
            setFailed(true);
            return;
          }
          setShowFeedback(false);
          setFeedback("");
        },
        onError: () => setFailed(true),
      },
    );
  }

  function handleReject() {
    send({ action: "reject", order_id: review.order_id });
  }

  let requestChangesLabel = t("Request Changes");
  if (isPending) {
    requestChangesLabel = t("Sending…");
  } else if (showFeedback) {
    requestChangesLabel = t("Send");
  }

  return (
    <aside className="context-panel">
      <div className="context-header">{t("Review Actions")}</div>

      <div className="review-actions-body">
        {review.skill && (
          <div className="review-meta-item">
            <span className="review-meta-label">{t("Skill")}</span>
            <span className="review-meta-value">{review.skill}</span>
          </div>
        )}
        {review.model && (
          <div className="review-meta-item">
            <span className="review-meta-label">{t("Model")}</span>
            <span className="review-meta-value">{review.model}</span>
          </div>
        )}
        {review.worktree_name && (
          <div className="review-meta-item">
            <span className="review-meta-label">{t("Worktree")}</span>
            <span className="review-meta-value">{review.worktree_name}</span>
          </div>
        )}
      </div>

      <div style={{ flex: 1 }} />

      <div className="review-action-footer">
        {showFeedback && failed && (
          <p role="alert" className="text-red">
            {t("Submission failed. Your draft is still here.")}
          </p>
        )}
        {showFeedback && (
          <input
            type="text"
            className="review-feedback-input"
            placeholder={t("What needs to change?")}
            disabled={isPending}
            aria-label={t("What needs to change?")}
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
              if (e.key === "Escape") {
                setShowFeedback(false);
              }
            }}
            autoFocus
          />
        )}
        <button
          type="button"
          className="review-action-btn review-action-primary"
          onClick={handleMerge}
          disabled={isPending}
        >
          {isPending ? t("Merging…") : t("Approve & Merge")}
        </button>
        <div className="review-action-row">
          <button
            type="button"
            className="review-action-btn review-action-outline"
            onClick={handleRequestChanges}
            disabled={isPending || (showFeedback && !feedback.trim())}
          >
            {requestChangesLabel}
          </button>
          <button
            type="button"
            className="review-action-btn review-action-danger"
            onClick={handleReject}
            disabled={isPending}
          >
            {isPending ? t("Dismissing…") : t("Dismiss Order")}
          </button>
        </div>
      </div>
    </aside>
  );
}

function EmptyReviews() {
  const t = useT();
  return (
    <>
      <main className="review-report">
        <header className="feed-header">
          <div className="feed-title">{t("Reviews")}</div>
        </header>
        <div className="review-empty">
          {t("No pending reviews. Completed sessions in supervised mode appear here for review.")}
        </div>
      </main>
      <aside className="context-panel">
        <div className="context-header">{t("Review Actions")}</div>
      </aside>
    </>
  );
}

export function ReviewList({
  order,
  onSelect,
}: {
  order?: string;
  onSelect: (id: string) => void;
}) {
  const { data: snapshot } = useSuspenseSnapshot();
  const reviews = snapshot.pending_reviews ?? [];

  if (reviews.length === 0) {
    return (
      <div className="review-layout grid grid-cols-[1fr_300px] h-full overflow-hidden">
        <EmptyReviews />
      </div>
    );
  }

  const activeIdx = Math.max(
    0,
    reviews.findIndex((r) => r.order_id === order),
  );
  const review = reviews[activeIdx];
  if (!review) {
    return (
      <div className="review-layout grid grid-cols-[1fr_300px] h-full overflow-hidden">
        <EmptyReviews />
      </div>
    );
  }

  return (
    <div className="review-layout grid grid-cols-[1fr_300px] h-full overflow-hidden">
      {reviews.length > 1 && (
        <div className="review-tab-bar" role="tablist">
          {reviews.map((r, i) => (
            <button
              key={r.order_id}
              type="button"
              role="tab"
              aria-selected={i === activeIdx}
              className={`review-tab ${i === activeIdx ? "active" : ""}`}
              onClick={() => onSelect(r.order_id)}
            >
              {r.title || r.task_key || r.order_id}
            </button>
          ))}
        </div>
      )}
      <ReviewReport review={review} />
      <ReviewActions key={review.order_id} review={review} />
    </div>
  );
}
