import { Link } from "@tanstack/react-router";
import { ArrowRight, BookOpen } from "lucide-react";
import { useT } from "~/i18n";

export function Welcome({ paused, failed }: { paused: boolean; failed: boolean }) {
  const t = useT();
  let title = paused ? "Scheduling paused" : "Start with a task";
  let message = paused
    ? "You can queue work now. Resuming will also let the scheduler read your project backlog."
    : "Choose an AI assistant and describe your task. Progress and results will appear here.";
  if (failed) {
    title = "Scheduler failed";
    message = "Check the CLI and model, then try again.";
  }
  return (
    <section className="welcome">
      <svg
        viewBox="0 0 128 112"
        width="116"
        fill="none"
        stroke="currentColor"
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path pathLength={1} d="M44 28 113 6M45 32l72-14M49 32v18m9-21v13m9-14v22m9-24v20" />
        <path
          d="M17 56h94c-3 21-17 35-36 39H53C34 91 20 77 17 56Z"
          fill="var(--color-accent-subtle)"
        />
        <path d="M45 101h38M24 56c6-12 22-15 33-6 8-10 24-10 33 1 4-3 10-3 14 5M37 56c4-5 11-5 15 0m11 0c5-6 13-6 18 0M48 72v2m32-2v2m-22 4q6 6 12 0" />
        <path opacity=".5" d="M28 20v12m-6-6h12M104 34v7m-3.5-3.5h7" />
      </svg>
      <h1>{t(title)}</h1>
      <p>{t(message)}</p>
      <div>
        <Link to="/connect" className="primary-action">
          {t(failed ? "Open AI connections" : "New AI order")}
          <ArrowRight size={16} />
        </Link>
        <Link to="/onboarding" className="guide-link">
          <BookOpen size={16} />
          {t("Learn how the loop works")}
        </Link>
      </div>
    </section>
  );
}
