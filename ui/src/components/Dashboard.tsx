import { useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowUp,
  ArrowDown,
  Search,
  Plus,
  ChevronRight,
  LayoutList,
  Columns3,
  Layers,
  Activity,
  BadgeCheck,
  CircleCheck,
  CircleX,
  Wallet,
} from "lucide-react";
import { useSuspenseSnapshot, formatCost, formatDuration } from "~/client";
import type { Snapshot } from "~/client";
import { SelectionMarker } from "./SelectionMarker";
import { RollingValue } from "./RollingValue";
import { SessionBoard, StatusBadge } from "./SessionBoard";
import { RecentActivity } from "./RecentActivity";
import { useT } from "~/i18n";

const columns = [
  ["id", "ID"],
  ["title", "TITLE"],
  ["status", "STATUS"],
  ["host", "HOST"],
  ["model", "MODEL"],
  ["duration", "DURATION"],
  ["cost", "COST"],
] as const;
type SortKey = (typeof columns)[number][0];
const filters = ["TOTAL", "ACTIVE", "REVIEW", "COMPLETED", "FAILED"] as const;
const icons = {
  TOTAL: Layers,
  ACTIVE: Activity,
  REVIEW: BadgeCheck,
  COMPLETED: CircleCheck,
  FAILED: CircleX,
};
type Filter = (typeof filters)[number];

function sessionRows(snapshot: Snapshot, t: (s: string) => string) {
  const reviews = new Map(snapshot.pending_reviews?.map((r) => [r.session_id, r]));
  const bySession = new Map(
    snapshot.orders.flatMap((order) =>
      order.stages
        .filter((stage) => stage.session_id)
        .map((stage) => [stage.session_id, order] as const),
    ),
  );
  return [...snapshot.active, ...snapshot.recent].map((s, index) => {
    const active = index < snapshot.active.length;
    const status = s.status.toLowerCase();
    const completed = ["done", "completed", "merged"].includes(status);
    const failed = ["failed", "error"].includes(status);
    const review = reviews.get(s.id);
    let group: Filter | undefined;
    if (review) {
      group = "REVIEW";
    } else if (active) {
      group = "ACTIVE";
    } else if (completed) {
      group = "COMPLETED";
    } else if (failed) {
      group = "FAILED";
    }
    const order = bySession.get(s.id);
    const name = s.display_name === s.id ? "" : s.display_name;
    return {
      id: s.id,
      title:
        s.title || review?.title || order?.title || name || (s.task_key && t(s.task_key)) || s.id,
      status: t(review ? "Ready for review" : status),
      review: review?.order_id,
      description: review?.reason || s.current_action || s.worktree_name,
      stages:
        order?.stages.map((stage, slot) => ({
          status: stage.status,
          task_key: stage.task_key,
          skill: stage.skill,
          key: `${order.id}:${slot}`,
        })) ?? [],
      group,
      host: s.remote_host || (active ? t("local") : null),
      model: s.model || review?.model || null,
      duration: active || s.duration_seconds > 0 ? s.duration_seconds : null,
      cost: active || s.total_cost_usd > 0 ? s.total_cost_usd : null,
    };
  });
}
export type SessionRow = ReturnType<typeof sessionRows>[number];

function SessionLine({ row }: { row: SessionRow }) {
  const t = useT();
  const link = row.review ? (
    <Link to="/reviews" search={{ order: row.review }}>
      {row.title}
      <ChevronRight size={15} />
    </Link>
  ) : (
    <Link to="/actor/$id" params={{ id: row.id }}>
      {row.title}
      <ChevronRight size={15} />
    </Link>
  );
  return (
    <tr className="session-line">
      <td className="session-id" title={row.id}>
        {row.id}
      </td>
      <td className="session-title">{link}</td>
      <td className="session-status">
        <StatusBadge row={row} />
      </td>
      <td data-label={t("HOST")}>{row.host ?? "—"}</td>
      <td data-label={t("MODEL")}>{row.model ?? "—"}</td>
      <td data-label={t("DURATION")}>
        {row.duration === null ? "—" : formatDuration(row.duration)}
      </td>
      <td data-label={t("COST")}>{row.cost === null ? "—" : formatCost(row.cost)}</td>
    </tr>
  );
}

export function Dashboard() {
  const t = useT();
  const { data: snapshot } = useSuspenseSnapshot();
  const [sortKey, setSortKey] = useState<SortKey>("id");
  const [ascending, setAscending] = useState(true);
  const [filter, setFilter] = useState<Filter>("TOTAL");
  const [query, setQuery] = useState("");
  const [board, setBoard] = useState(false);
  const [expanded, setExpanded] = useState<string>();
  const all = sessionRows(snapshot, t);
  const hasHistory = snapshot.feed_events.some((e) => e.session_id === "loop");
  const match = query.trim().toLowerCase();
  const rows = all
    .filter(
      (row) =>
        (filter === "TOTAL" || row.group === filter) &&
        [row.id, row.title, row.status, row.host, row.model].some((value) =>
          value?.toLowerCase().includes(match),
        ),
    )
    .toSorted((a, b) => {
      const left = a[sortKey],
        right = b[sortKey];
      if (left === null || right === null) {
        return Number(left === null) - Number(right === null);
      }
      const order =
        typeof left === "number" && typeof right === "number"
          ? left - right
          : String(left).localeCompare(String(right));
      return ascending ? order : -order;
    });

  function sort(key: SortKey) {
    setAscending(key !== sortKey || !ascending);
    setSortKey(key);
  }
  const directionLabel = ascending ? "ascending" : "descending";
  const Direction = ascending ? ArrowUp : ArrowDown;
  const nextDirection = t(ascending ? "Sort descending" : "Sort ascending");

  return (
    <main className="dashboard">
      <header className="feed-header">
        <div className="feed-title">{t("Dashboard")}</div>
        <Link to="/connect" className="new-order">
          <Plus size={16} />
          {t("New Order")}
        </Link>
      </header>
      <div className="session-grid">
        <div className="dashboard-stats" data-testid="stats-bar">
          {filters.map((key) => {
            const Icon = icons[key];
            return (
              <button
                type="button"
                key={key}
                onClick={() => setFilter(key)}
                disabled={all.length === 0}
                data-filter={key}
                aria-pressed={filter === key}
              >
                <span>
                  <Icon size={15} />
                  {t(key)}
                </span>
                <strong>
                  <RollingValue
                    value={String(
                      key === "TOTAL" ? all.length : all.filter((r) => r.group === key).length,
                    )}
                  />
                </strong>
              </button>
            );
          })}
          <div>
            <span>
              <Wallet size={15} />
              {t("COST")}
            </span>
            <strong>
              <RollingValue value={formatCost(snapshot.total_cost_usd)} />
            </strong>
          </div>
        </div>
        <div className="session-tools">
          <div className="view-switch" role="group" aria-label={t("Session view")}>
            <SelectionMarker selection={Number(board)} />
            <button type="button" aria-pressed={!board} onClick={() => setBoard(false)}>
              <LayoutList size={15} />
              {t("List")}
            </button>
            <button type="button" aria-pressed={board} onClick={() => setBoard(true)}>
              <Columns3 size={15} />
              {t("Board")}
            </button>
          </div>
          {all.length > 0 && (
            <>
              <label>
                <Search size={17} />
                <input
                  type="search"
                  aria-label={t("Search sessions")}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t("Search by title, ID or model")}
                />
              </label>
              <output>
                {rows.length} / {all.length}
              </output>
              <div className={board ? "session-sort board-sort" : "session-sort"}>
                <select
                  aria-label={t("Sort by")}
                  value={sortKey}
                  onChange={(e) => sort(e.target.value as SortKey)}
                >
                  {columns.map(([key, label]) => (
                    <option key={key} value={key}>
                      {t(label)}
                    </option>
                  ))}
                </select>
                <button type="button" aria-label={nextDirection} onClick={() => sort(sortKey)}>
                  <Direction size={16} />
                </button>
              </div>
            </>
          )}
        </div>
        {board && (rows.length > 0 || all.length === 0) && (
          <SessionBoard rows={rows} expanded={expanded} onExpand={setExpanded} />
        )}
        {!board && rows.length > 0 && (
          <table aria-label={t("Dashboard")}>
            <thead>
              <tr>
                {columns.map(([key, label]) => (
                  <th key={key} aria-sort={key === sortKey ? directionLabel : undefined}>
                    <button
                      type="button"
                      onClick={() => sort(key)}
                      title={sortKey === key ? nextDirection : t("Sort ascending")}
                    >
                      {t(label)}
                      {sortKey === key && <Direction size={14} />}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody key={filter}>
              {rows.map((row) => (
                <SessionLine key={row.id} row={row} />
              ))}
            </tbody>
          </table>
        )}
        {rows.length === 0 && all.length > 0 && (
          <div className="session-empty">
            <p>{t("No matching sessions")}</p>
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setFilter("TOTAL");
              }}
            >
              {t("Reset filters")}
            </button>
          </div>
        )}
        {!board && all.length === 0 && (
          <div className="session-empty">
            {hasHistory ? (
              <>
                <p>{t("No sessions since startup.")}</p>
                <Link to="/">{t("View the live feed")}</Link>
              </>
            ) : (
              <>
                <p>
                  {t(
                    "No sessions yet. mzx noodle runs sessions when the scheduler creates orders from your backlog.",
                  )}
                </p>
                <Link to="/onboarding">{t("Learn how the loop works")}</Link>
              </>
            )}
          </div>
        )}
        <RecentActivity events={snapshot.feed_events} />
      </div>
    </main>
  );
}
