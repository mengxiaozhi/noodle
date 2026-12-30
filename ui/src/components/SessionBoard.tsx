import { useId, useLayoutEffect, useRef } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowUpRight,
  ChevronDown,
  CircleCheck,
  CircleAlert,
  LoaderCircle,
  Clock3,
} from "lucide-react";
import { formatCost, formatDuration } from "~/client";
import type { SessionRow } from "./Dashboard";
import { useT } from "~/i18n";
import { RollingValue } from "./RollingValue";

const lanes = [
  { key: "attention", title: "Needs attention", icon: CircleAlert },
  { key: "doing", title: "Active", icon: LoaderCircle },
  { key: "history", title: "Finished", icon: CircleCheck },
] as const;

function lane(row: SessionRow) {
  if (row.review || row.group === "FAILED") {
    return "attention";
  }
  return row.group === "ACTIVE" ? "doing" : "history";
}

export function StatusBadge({ row }: { row: SessionRow }) {
  const tone = {
    ACTIVE: "bg-accent",
    REVIEW: "bg-yellow",
    FAILED: "bg-red",
    COMPLETED: "bg-green",
    TOTAL: "bg-border-subtle",
  }[row.group ?? "TOTAL"];
  return (
    <span className={`session-badge ${tone}`} data-testid="status-badge" key={tone}>
      {row.status}
    </span>
  );
}

function SessionCard({
  row,
  open,
  toggle,
}: {
  row: SessionRow;
  open: boolean;
  toggle: () => void;
}) {
  const t = useT();
  const button = useRef<HTMLButtonElement>(null);
  const details = useId();
  return (
    <article
      className="session-card"
      data-session={row.id}
      data-lane={lane(row)}
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          toggle();
          button.current?.focus();
        }
      }}
    >
      <button
        type="button"
        ref={button}
        className="card-summary"
        aria-expanded={open}
        aria-controls={details}
        onClick={toggle}
      >
        <span className="card-heading">
          <strong>{row.title}</strong>
          <ChevronDown size={16} />
        </span>
        {row.description && <span className="card-summary-text">{row.description}</span>}
        <span className="card-meta">
          <StatusBadge row={row} />
          {row.duration !== null && (
            <span>
              <Clock3 size={13} />
              {formatDuration(row.duration)}
            </span>
          )}
        </span>
      </button>
      <div id={details} className="card-fold" inert={!open} aria-hidden={!open}>
        <div>
          <div className="card-details">
            <code>{row.id}</code>
            <dl>
              <div>
                <dt>{t("HOST")}</dt>
                <dd>{row.host ?? "—"}</dd>
              </div>
              <div>
                <dt>{t("MODEL")}</dt>
                <dd>{row.model ?? "—"}</dd>
              </div>
              <div>
                <dt>{t("COST")}</dt>
                <dd>{row.cost === null ? "—" : formatCost(row.cost)}</dd>
              </div>
            </dl>
            {row.stages.length > 0 && (
              <ol aria-label={t("Pipeline")} className="card-timeline">
                {row.stages.map((stage) => (
                  <li key={stage.key} data-state={stage.status}>
                    <span>{t(stage.task_key || stage.skill || "Stage")}</span>
                    <span>{t(stage.status)}</span>
                  </li>
                ))}
              </ol>
            )}
            {row.review ? (
              <Link className="session-jump" to="/reviews" search={{ order: row.review }}>
                {t("Review changes")} <ArrowUpRight size={14} />
              </Link>
            ) : (
              <Link className="session-jump" to="/actor/$id" params={{ id: row.id }}>
                {t("Open session")} <ArrowUpRight size={14} />
              </Link>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}

interface Placement {
  lane: string | undefined;
  x: number;
  y: number;
}

// Measure relative to the board. Scrolls, sorting and expanding another card
// should never start a migration. Only a real lane change should do that.
function useLaneMotion(rows: SessionRow[]) {
  const board = useRef<HTMLDivElement>(null);
  const positions = useRef(new Map<string, Placement>());
  const layout = JSON.stringify(rows.map((row) => [row.id, lane(row)]));
  useLayoutEffect(() => {
    const root = board.current;
    if (!root) {
      return;
    }
    const cards = root.querySelectorAll<HTMLElement>("[data-session]");
    function measure(animate: boolean) {
      const placements = new Map<string, Placement>();
      const reduced = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      for (const card of cards) {
        const id = card.dataset.session;
        if (!id) {
          continue;
        }
        const old = positions.current.get(id);
        const next = { lane: card.dataset.lane, x: card.offsetLeft, y: card.offsetTop };
        placements.set(id, next);
        if (animate && old && old.lane !== next.lane && !reduced) {
          card.animate?.(
            [
              { transform: `translate(${old.x - next.x}px,${old.y - next.y}px)`, opacity: 0.7 },
              { transform: "none", opacity: 1 },
            ],
            { duration: 360, easing: "cubic-bezier(.2,.85,.25,1)" },
          );
        }
      }
      positions.current = placements;
    }
    measure(true);
    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(() => measure(false));
      observer.observe(root);
      for (const card of cards) {
        observer.observe(card);
      }
      return () => observer.disconnect();
    }
  }, [layout]);
  return board;
}

export function SessionBoard({
  rows,
  expanded,
  onExpand,
}: {
  rows: SessionRow[];
  expanded?: string;
  onExpand: (id?: string) => void;
}) {
  const t = useT();
  const board = useLaneMotion(rows);
  return (
    <div className="session-board" ref={board}>
      {lanes.map(({ key, title, icon: Icon }) => {
        const cards = rows.filter((row) => lane(row) === key);
        return (
          <section className="session-lane" key={key} data-lane={key} aria-label={t(title)}>
            <h2>
              <Icon size={15} />
              {t(title)}
              <span>
                <RollingValue value={String(cards.length)} />
              </span>
            </h2>
            {cards.map((row) => (
              <SessionCard
                key={row.id}
                row={row}
                open={expanded === row.id}
                toggle={() => onExpand(expanded === row.id ? undefined : row.id)}
              />
            ))}
            {cards.length === 0 && <p>{t("No sessions")}</p>}
          </section>
        );
      })}
    </div>
  );
}
