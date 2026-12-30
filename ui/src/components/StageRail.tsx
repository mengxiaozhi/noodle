import { useT } from "~/i18n";
import type { Stage, StageStatus } from "~/client";

const dotClass: Record<StageStatus, string> = {
  completed: "done",
  active: "active",
  merging: "active",
  pending: "pending",
  failed: "failed",
  cancelled: "pending",
};

export function StageRail({ stages }: { stages: Stage[] }) {
  const t = useT();
  if (stages.length === 0) {
    return null;
  }

  return (
    <div className="stage-rail">
      {stages.map((stage, i) => {
        const isActive = stage.status === "active";
        const label = `${t(stage.task_key || stage.skill || "Stage")} ${i + 1}`;
        const stageKey = stage.session_id || `${stage.task_key || stage.skill || "stage"}:${i}`;
        return (
          <div
            key={stageKey}
            className={`stage-item ${isActive ? "current" : ""}`}
            style={{
              animation: "fade-in 0.15s ease-out both",
              animationDelay: `${i * 30}ms`,
            }}
          >
            <div className={`stage-dot ${dotClass[stage.status] || "pending"}`} />
            <span>{label}</span>
          </div>
        );
      })}
    </div>
  );
}
