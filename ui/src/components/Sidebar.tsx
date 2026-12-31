import { orderVisibility, isScheduleOnlyOrder } from "./order-visibility";
import { SelectionMarker } from "./SelectionMarker";
import { useT, LanguagePicker } from "~/i18n";
import { useState } from "react";
import { useActiveChannel, useSuspenseSnapshot, useWSStatus, formatCost } from "~/client";
import type { ChannelId, StageStatus } from "~/client";
import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import {
  CodeXml,
  GitBranch,
  Cable,
  LayoutGrid,
  User,
  Network,
  BadgeCheck,
  Play,
  Check,
  X,
  Square,
  ChevronRight,
  Settings2,
  FolderKanban,
} from "lucide-react";
import { OverflowTooltip } from "./OverflowTooltip";

const stageStatusIcon: Record<StageStatus, { icon: React.ReactNode; cls: string }> = {
  active: { icon: <Play size={12} strokeWidth={2.25} />, cls: "stage-active" },
  merging: { icon: <Play size={12} strokeWidth={2.25} />, cls: "stage-active" },
  pending: { icon: <Square size={11} />, cls: "stage-pending" },
  completed: { icon: <Check size={11} />, cls: "stage-done" },
  failed: { icon: <X size={11} />, cls: "stage-done" },
  cancelled: { icon: <Square size={11} />, cls: "stage-pending" },
};

function ConnectionDot() {
  const t = useT();
  const status = useWSStatus();
  let cls = "idle";
  if (status === "connected") {
    cls = "active";
  } else if (status === "connecting") {
    cls = "thinking";
  }
  return (
    <div
      className={`status-dot ${cls}`}
      role="status"
      aria-label={`${t("Connection")}: ${t(status)}`}
    />
  );
}

function NavLink({
  to,
  label,
  active,
  icon,
}: {
  to: string;
  label: string;
  active: boolean;
  icon: React.ReactNode;
}) {
  return (
    <Link
      to={to}
      className={`nav-item ${active ? "active" : ""}`}
      aria-current={active ? "page" : undefined}
    >
      {icon}
      {label}
    </Link>
  );
}

function channelEq(a: ChannelId, b: ChannelId): boolean {
  if (a.type !== b.type) {
    return false;
  }
  if (a.type === "agent" && b.type === "agent") {
    return a.sessionId === b.sessionId;
  }
  return true;
}

function statusLabel(status: ReturnType<typeof useWSStatus>): string {
  if (status === "connected") {
    return "connected";
  }
  if (status === "connecting") {
    return "connecting";
  }
  return "offline";
}

function stageNodeKey(orderID: string, stageIndex: number): string {
  return `${orderID}:${stageIndex}`;
}

export function Sidebar() {
  const t = useT();
  const { data: snapshot } = useSuspenseSnapshot();
  const { activeChannel } = useActiveChannel();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [expandedOrders, setExpandedOrders] = useState<Set<string>>(() => {
    const initial = new Set<string>();
    for (const order of snapshot.orders) {
      if (order.stages.some((s) => s.status === "active" || s.status === "merging")) {
        initial.add(order.id);
      }
    }
    return initial;
  });

  function selectChannel(channel: ChannelId) {
    if (channel.type === "scheduler") {
      navigate({ to: "/" });
    } else {
      navigate({ to: "/actor/$id", params: { id: channel.sessionId } });
    }
  }

  function toggleOrder(orderId: string) {
    setExpandedOrders((prev) => {
      const next = new Set(prev);
      if (next.has(orderId)) {
        next.delete(orderId);
      } else {
        next.add(orderId);
      }
      return next;
    });
  }

  const schedulerChannel: ChannelId = { type: "scheduler" };
  const isSchedulerActive = channelEq(activeChannel, schedulerChannel);
  const isFeedRoute = pathname === "/" || pathname.startsWith("/actor/");
  const wsStatus = useWSStatus();
  const currentStatusLabel = statusLabel(wsStatus);
  const schedulerRunning = snapshot.sessions.some(
    (s) => s.task_key?.toLowerCase().trim() === "schedule" && s.status === "running",
  );
  const inactiveLabel = snapshot.loop_state === "paused" ? "paused" : "IDLE";
  const {
    visibleOrders,
    bootstrapScheduleSession,
    bootstrapScheduleRunning,
    bootstrapSchedulePending,
  } = orderVisibility(snapshot);

  return (
    <aside className="sidebar">
      <div className="sidebar-header">
        <div className="logo-mark" />
        <span>mzx noodle</span>
        <span className="header-status">
          <ConnectionDot /> {t(currentStatusLabel)}
        </span>
      </div>

      <nav className="sidebar-nav" aria-label={t("Main navigation")}>
        <SelectionMarker selection={pathname} />
        <NavLink
          to="/dashboard"
          label={t("Dashboard")}
          active={pathname === "/dashboard"}
          icon={<LayoutGrid className="nav-icon" size={16} strokeWidth={1.5} />}
        />
        <NavLink
          to="/projects"
          label={t("Projects")}
          active={pathname === "/projects"}
          icon={<FolderKanban className="nav-icon" size={16} strokeWidth={1.5} />}
        />
        <NavLink
          to="/"
          label={t("Live Feed")}
          active={isFeedRoute}
          icon={<User className="nav-icon" size={16} strokeWidth={1.5} />}
        />
        <NavLink
          to="/topology"
          label={t("Topology")}
          active={pathname === "/topology"}
          icon={<Network className="nav-icon" size={16} strokeWidth={1.5} />}
        />
        <NavLink
          to="/reviews"
          label={`${t("Reviews")}${snapshot.pending_review_count ? ` (${snapshot.pending_review_count})` : ""}`}
          active={pathname === "/reviews"}
          icon={<BadgeCheck className="nav-icon" size={16} strokeWidth={1.5} />}
        />
        <NavLink
          to="/git"
          label={t("Source control")}
          active={pathname === "/git"}
          icon={<GitBranch className="nav-icon" size={16} />}
        />
        <NavLink
          to="/ide"
          label={t("Built-in IDE")}
          active={pathname === "/ide"}
          icon={<CodeXml className="nav-icon" size={16} />}
        />
        <NavLink
          to="/connect"
          label={t("AI connections")}
          active={pathname === "/connect"}
          icon={<Cable className="nav-icon" size={16} strokeWidth={1.5} />}
        />
        <NavLink
          to="/settings"
          label={t("Settings")}
          active={pathname === "/settings"}
          icon={<Settings2 className="nav-icon" size={16} strokeWidth={1.5} />}
        />
      </nav>

      <div className="section-label">{t("Agents")}</div>
      <ul className="agent-list">
        <li>
          <button
            type="button"
            className={`agent-item manager ${isSchedulerActive && isFeedRoute ? "active" : ""}`}
            onClick={() => selectChannel(schedulerChannel)}
          >
            <div className="agent-avatar">S</div>
            <div className="agent-info">
              <span className="agent-name">{t("Scheduler")}</span>
              <span className="agent-meta-line">
                {t(schedulerRunning ? "MONITORING THE SITUATION" : inactiveLabel)}
              </span>
            </div>
            <div className={`status-dot ${schedulerRunning ? "active" : "idle"}`} />
          </button>
        </li>
      </ul>

      <div className="section-label">
        {t("Orders")} <span className="section-count">{visibleOrders.length}</span>
      </div>

      <div className="agent-tree">
        {visibleOrders.length === 0 && (
          <div className="orders-empty">
            {t("Empty queue")}
            <Link to="/connect">+ {t("Create order")}</Link>
          </div>
        )}
        {visibleOrders.map((order) => {
          const isExpanded = expandedOrders.has(order.id);
          const hasActiveStage = order.stages.some((s) => s.status === "active");
          const isBootstrapScheduleOrder =
            (bootstrapScheduleRunning || bootstrapSchedulePending) &&
            order.id.toLowerCase().trim() === "schedule" &&
            isScheduleOnlyOrder(order);
          const orderLabel = isBootstrapScheduleOrder
            ? t("Bootstrapping schedule skill")
            : order.title || order.id;
          const orderActive = order.stages.some((s) => {
            let sessionID = s.session_id;
            if (
              !sessionID &&
              isBootstrapScheduleOrder &&
              s.task_key?.toLowerCase().trim() === "schedule" &&
              bootstrapScheduleSession
            ) {
              sessionID = bootstrapScheduleSession.id;
            }
            if (!sessionID) {
              return false;
            }
            const ch: ChannelId = { type: "agent", sessionId: sessionID };
            return channelEq(activeChannel, ch);
          });

          return (
            <div key={order.id}>
              <button
                type="button"
                className={`tree-order ${orderActive ? "active" : ""} ${hasActiveStage ? "has-active-stage" : ""}`}
                onClick={() => toggleOrder(order.id)}
                aria-expanded={isExpanded}
              >
                <ChevronRight className={`tree-chevron ${isExpanded ? "open" : ""}`} size={14} />
                <OverflowTooltip className="tree-label" text={orderLabel} />
                {hasActiveStage && <div className="status-dot active" />}
              </button>
              <div className={`tree-stages ${isExpanded ? "open" : ""}`}>
                {order.stages.map((stage, i) => {
                  let stageSessionID = stage.session_id;
                  if (
                    !stageSessionID &&
                    isBootstrapScheduleOrder &&
                    stage.task_key?.toLowerCase().trim() === "schedule" &&
                    bootstrapScheduleSession
                  ) {
                    stageSessionID = bootstrapScheduleSession.id;
                  }
                  const agentChannel: ChannelId | null = stageSessionID
                    ? { type: "agent", sessionId: stageSessionID }
                    : null;
                  const info = stageStatusIcon[stage.status] || stageStatusIcon.pending;
                  const stageBaseLabel = t(stage.task_key || stage.skill || "Stage");
                  const stageKey = stageNodeKey(order.id, i);
                  const stageLabel = `${stageBaseLabel} ${i + 1}`;

                  return (
                    <button
                      type="button"
                      key={stageKey}
                      aria-label={`${stageLabel} · ${t(stage.status)}`}
                      title={t(stage.status)}
                      className={`tree-stage ${info.cls} ${agentChannel ? "stage-clickable" : ""}`}
                      onClick={(event) => {
                        event.stopPropagation();
                        if (agentChannel) {
                          selectChannel(agentChannel);
                        }
                      }}
                      disabled={!agentChannel}
                      style={{ cursor: agentChannel ? "pointer" : "default" }}
                    >
                      <span className="tree-icon" aria-hidden="true">
                        {info.icon}
                      </span>
                      <OverflowTooltip className="tree-stage-label" text={stageLabel} />
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <LanguagePicker />
      <div className="sidebar-footer">
        <span className="footer-label">{t("Session Cost")}</span>
        <span className="footer-value">{formatCost(snapshot.total_cost_usd)}</span>
      </div>
    </aside>
  );
}
