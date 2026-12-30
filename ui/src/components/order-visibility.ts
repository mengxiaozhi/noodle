import type { Snapshot } from "~/client";

export function isScheduleOnlyOrder(order: { stages: { task_key?: string }[] }): boolean {
  return (
    order.stages.length > 0 &&
    order.stages.every((s) => s.task_key?.toLowerCase().trim() === "schedule")
  );
}

export function orderVisibility(snapshot: Snapshot) {
  const hasSchedulerSession = snapshot.sessions.some(
    (s) => s.task_key?.toLowerCase().trim() === "schedule",
  );
  const bootstrapScheduleSession = snapshot.sessions.find(
    (s) => s.id.toLowerCase().startsWith("bootstrap-schedule") && s.status === "running",
  );
  const bootstrapScheduleRunning = Boolean(bootstrapScheduleSession);
  const bootstrapSchedulePending =
    snapshot.loop_state === "running" &&
    !hasSchedulerSession &&
    snapshot.orders.some(isScheduleOnlyOrder);
  const visibleOrders = snapshot.orders.filter((o) => {
    if (!isScheduleOnlyOrder(o)) {
      return true;
    }
    return bootstrapScheduleRunning || bootstrapSchedulePending;
  });

  return {
    visibleOrders,
    bootstrapScheduleSession,
    bootstrapScheduleRunning,
    bootstrapSchedulePending,
  };
}
