import { useState } from "react";
import { Activity, CalendarClock, ChevronDown, GitMerge, Layers, ListChecks } from "lucide-react";
import type { FeedEvent } from "~/client";
import { useT } from "~/i18n";
import { SelectionMarker } from "./SelectionMarker";

const categories = new Map([
  ["stage_completed", { label: "Stage completed", icon: ListChecks }],
  ["stage_failed", { label: "Stage failed", icon: ListChecks }],
  ["order_completed", { label: "Order completed", icon: Layers }],
  ["order_failed", { label: "Order failed", icon: Layers }],
  ["order_requeued", { label: "Order requeued", icon: Layers }],
  ["worktree_merged", { label: "Worktree merged", icon: GitMerge }],
  ["merge_conflict", { label: "Merge conflict", icon: GitMerge }],
  ["schedule_completed", { label: "Schedule completed", icon: CalendarClock }],
]);
const filters = ["All events", "Orders", "Scheduler"] as const;

// Loop events persist across restarts. They are distinct from the current
// snapshot's sessions and must never increase the counters or link to /actor/loop.
export function RecentActivity({ events }: { events: FeedEvent[] }) {
  const t = useT();
  const [filter, setFilter] = useState<(typeof filters)[number]>("All events");
  const [expanded, setExpanded] = useState(false);
  const recent = events.filter((e) => e.session_id === "loop" && categories.has(e.category));
  if (recent.length === 0) {
    return null;
  }
  const matches = recent.filter(
    (e) =>
      filter === "All events" || (filter === "Scheduler") === (e.category === "schedule_completed"),
  );
  const visible = matches.slice(expanded ? -20 : -5).toReversed();

  return (
    <section className="recent-activity" aria-label={t("Recent activity")}>
      <header>
        <h2>
          <Activity size={17} />
          {t("Recent activity")}
        </h2>
        <div className="view-switch" role="group" aria-label={t("Filter events")}>
          <SelectionMarker selection={filter} />
          {filters.map((item) => (
            <button
              type="button"
              key={item}
              aria-pressed={item === filter}
              onClick={() => {
                setFilter(item);
                setExpanded(false);
              }}
            >
              {t(item)}
            </button>
          ))}
        </div>
      </header>
      <ol key={filter}>
        {visible.map((event) => {
          const kind = categories.get(event.category);
          if (!kind) {
            return null;
          }
          const Icon = kind.icon;
          const when = new Date(event.at);
          const detail = event.task_type ? t(event.task_type) : event.body;
          return (
            <li key={`${event.at}-${event.category}-${event.task_type}`} data-kind={event.category}>
              <span className="event-icon">
                <Icon size={15} />
              </span>
              <strong>{t(kind.label)}</strong>
              {detail && event.category !== "schedule_completed" && (
                <span className="event-detail" title={detail}>
                  {detail}
                </span>
              )}
              <time dateTime={event.at} title={when.toLocaleString()}>
                {when.toLocaleString(undefined, {
                  month: "numeric",
                  day: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                  hour12: false,
                })}
              </time>
            </li>
          );
        })}
      </ol>
      {visible.length === 0 && <p>{t("No matching events")}</p>}
      {matches.length > 5 && (
        <button
          className="event-more"
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {t(expanded ? "Show less" : "Show older events")} <ChevronDown size={14} />
        </button>
      )}
    </section>
  );
}
