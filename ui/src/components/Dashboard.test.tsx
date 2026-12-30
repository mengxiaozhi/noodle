import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { buildSnapshot, buildSession } from "~/test-utils";
import { Dashboard } from "./Dashboard";
import type { Snapshot } from "~/client";

let mockSnapshot: Snapshot = buildSnapshot();

vi.mock("~/client", async () => {
  const actual = await vi.importActual("~/client");
  return {
    ...(actual as object),
    useSuspenseSnapshot: () => ({ data: mockSnapshot }),
  };
});

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => () => ({}),
  Link: ({
    to,
    params,
    search,
    children,
  }: {
    to: string;
    params?: { id: string };
    search?: { order: string };
    children: React.ReactNode;
  }) => (
    <a href={to.replace("$id", params?.id ?? "") + (search ? "?order=" + search.order : "")}>
      {children}
    </a>
  ),
}));

function setSnapshot(overrides: Partial<Snapshot>) {
  mockSnapshot = buildSnapshot(overrides);
}

describe("Dashboard", () => {
  it("clicking an active session row navigates to actor route", () => {
    setSnapshot({
      active: [buildSession({ id: "s1", status: "running", title: "Active Session" })],
      recent: [],
    });

    render(<Dashboard />);
    expect(screen.getByRole("link", { name: "Active Session" })).toHaveAttribute(
      "href",
      "/actor/s1",
    );
  });

  it("clicking a completed session without a review opens its history", () => {
    setSnapshot({
      active: [],
      recent: [buildSession({ id: "s2", status: "completed", title: "Completed Session" })],
    });

    render(<Dashboard />);
    expect(screen.getByRole("link", { name: "Completed Session" })).toHaveAttribute(
      "href",
      "/actor/s2",
    );
  });

  it("clicking a pending-review session row navigates to review route", () => {
    setSnapshot({
      active: [buildSession({ id: "s3", status: "running", title: "Needs Review Session" })],
      recent: [],
      pending_reviews: [
        {
          order_id: "order-1",
          stage_index: 0,
          worktree_name: "wt-order-1",
          worktree_path: "/tmp/wt-order-1",
          session_id: "s3",
        },
      ],
      pending_review_count: 1,
    });

    render(<Dashboard />);
    expect(screen.getByRole("link", { name: "Needs Review Session" })).toHaveAttribute(
      "href",
      "/reviews?order=order-1",
    );
  });

  it("filters failures independently of completions and resets an empty search", async () => {
    const user = userEvent.setup();
    setSnapshot({
      active: [],
      recent: [
        buildSession({ id: "bad", status: "failed", model: "Codex" }),
        buildSession({ id: "ok", status: "completed" }),
      ],
    });
    render(<Dashboard />);
    expect(screen.getByRole("button", { name: /COMPLETED/ })).toHaveTextContent("1");
    await user.click(screen.getByRole("button", { name: /FAILED/ }));
    expect(screen.queryByText("ok")).not.toBeInTheDocument();
    await user.type(screen.getByRole("searchbox"), "codex");
    expect(screen.getByText("bad", { selector: ".session-id" })).toBeInTheDocument();
    await user.type(screen.getByRole("searchbox"), "z");
    await user.click(screen.getByRole("button", { name: "Reset filters" }));
    expect(screen.getAllByTestId("status-badge")).toHaveLength(2);
  });

  it("does not invent unavailable fields for historical sessions", () => {
    setSnapshot({
      active: [],
      recent: [
        buildSession({
          id: "old",
          task_key: "schedule",
          status: "completed",
          model: "",
          duration_seconds: 0,
          total_cost_usd: 0,
        }),
      ],
    });
    render(<Dashboard />);
    expect(screen.getAllByText("—")).toHaveLength(4);
    expect(screen.queryByText("local")).not.toBeInTheDocument();
  });

  it("renders stats bar with correct totals", () => {
    const active = [
      buildSession({ id: "s1", status: "running" }),
      buildSession({ id: "s2", status: "running" }),
    ];
    const recent = [buildSession({ id: "s3", status: "merged" })];
    setSnapshot({ active, recent, total_cost_usd: 5.67 });

    render(<Dashboard />);

    const statsBar = screen.getByTestId("stats-bar");
    expect(within(statsBar).getByText("3")).toBeInTheDocument(); // total
    expect(within(statsBar).getByText("2")).toBeInTheDocument(); // active
    expect(within(statsBar).getByText("1")).toBeInTheDocument(); // completed
    expect(within(statsBar).getByText("$5.67")).toBeInTheDocument(); // cost
  });

  it("renders session grid rows from snapshot data", () => {
    const active = [
      buildSession({
        id: "sess-1",
        title: "Fix auth",
        status: "running",
        model: "opus-4",
        remote_host: "remote-1",
        duration_seconds: 90,
        total_cost_usd: 1.5,
      }),
    ];
    const recent = [
      buildSession({
        id: "sess-2",
        display_name: "agent-bravo",
        status: "merged",
        model: "sonnet",
        duration_seconds: 300,
        total_cost_usd: 3,
      }),
    ];
    setSnapshot({ active, recent });

    render(<Dashboard />);

    expect(screen.getByText("sess-1")).toBeInTheDocument();
    expect(screen.getByText("Fix auth")).toBeInTheDocument();
    expect(screen.getByText("opus-4")).toBeInTheDocument();
    expect(screen.getByText("remote-1")).toBeInTheDocument();
    expect(screen.getByText("1m 30s")).toBeInTheDocument();
    expect(screen.getByText("$1.50")).toBeInTheDocument();

    expect(screen.getByText("sess-2")).toBeInTheDocument();
    expect(screen.getByText("agent-bravo")).toBeInTheDocument();
    expect(screen.getByText("sonnet")).toBeInTheDocument();
    expect(screen.getByText("5m")).toBeInTheDocument();
    expect(screen.getByText("$3.00")).toBeInTheDocument();
  });

  it("status badges show correct variant colors", () => {
    const active = [buildSession({ id: "s1", status: "running" })];
    const recent = [
      buildSession({ id: "s2", status: "merged" }),
      buildSession({ id: "s3", status: "failed" }),
    ];
    setSnapshot({ active, recent });

    render(<Dashboard />);

    const badges = screen.getAllByTestId("status-badge");
    const runningBadge = badges.find((b) => b.textContent === "running");
    const mergedBadge = badges.find((b) => b.textContent === "merged");
    const failedBadge = badges.find((b) => b.textContent === "failed");

    expect(runningBadge?.className).toContain("bg-accent");
    expect(mergedBadge?.className).toContain("bg-green");
    expect(failedBadge?.className).toContain("bg-red");
  });

  it("sort by column works", async () => {
    const user = userEvent.setup();
    const active = [
      buildSession({ id: "a-first", title: "Alpha", status: "running" }),
      buildSession({ id: "b-second", title: "Bravo", status: "running" }),
    ];
    setSnapshot({ active, recent: [] });

    render(<Dashboard />);

    // Default sort by ID ascending — a-first should be before b-second
    const rows = screen.getAllByRole("row");
    // rows[0] is header, rows[1] and rows[2] are data
    expect(rows[1]).toHaveTextContent("a-first");
    expect(rows[2]).toHaveTextContent("b-second");

    // Click ID header to flip to descending
    const idHeader = screen.getByRole("button", { name: "ID" });
    await user.click(idHeader);

    const rowsAfter = screen.getAllByRole("row");
    expect(rowsAfter[1]).toHaveTextContent("b-second");
    expect(rowsAfter[2]).toHaveTextContent("a-first");
  });

  it("shows empty state when no sessions", () => {
    setSnapshot({ active: [], recent: [] });

    render(<Dashboard />);

    expect(screen.getByText(/No sessions yet/)).toBeInTheDocument();
    expect(screen.getByText("Learn how the loop works")).toBeInTheDocument();
  });

  it("uses display_name as title fallback", () => {
    const active = [buildSession({ id: "s1", display_name: "my-agent", title: undefined })];
    setSnapshot({ active, recent: [] });

    render(<Dashboard />);

    expect(screen.getByText("my-agent")).toBeInTheDocument();
  });

  it("shows local as host fallback", () => {
    const active = [buildSession({ id: "s1", remote_host: undefined })];
    setSnapshot({ active, recent: [] });

    render(<Dashboard />);

    expect(screen.getByText("local")).toBeInTheDocument();
  });
});

describe("Session board", () => {
  it("keeps review counts distinct and opens the correct review from the card", async () => {
    const user = userEvent.setup();
    setSnapshot({
      active: [
        buildSession({ id: "build" }),
        buildSession({ id: "qa", title: "Review navigation" }),
      ],
      pending_reviews: [
        {
          order_id: "order-2",
          stage_index: 0,
          session_id: "qa",
          worktree_name: "qa",
          worktree_path: "/tmp/qa",
        },
      ],
      recent: [buildSession({ id: "failed", status: "failed" })],
    });
    render(<Dashboard />);
    const stats = within(screen.getByTestId("stats-bar"));
    expect(stats.getByRole("button", { name: /ACTIVE/ })).toHaveTextContent("1");
    expect(stats.getByRole("button", { name: /REVIEW/ })).toHaveTextContent("1");
    await user.click(screen.getByRole("button", { name: "Board" }));
    const attention = within(screen.getByRole("region", { name: "Needs attention" }));
    expect(attention.getAllByRole("article")).toHaveLength(2);
    const card = attention.getByRole("button", { name: /Review navigation/ });
    expect(screen.queryByRole("link", { name: "Review changes" })).toBeNull();
    await user.click(card);
    const link = attention.getByRole("link", { name: "Review changes" });
    expect(link).toHaveAttribute("href", "/reviews?order=order-2");
    link.focus();
    await user.keyboard("{Escape}");
    expect(card).toHaveFocus();
    expect(card).toHaveAttribute("aria-expanded", "false");
    await user.click(stats.getByRole("button", { name: /REVIEW/ }));
    expect(screen.getAllByRole("article")).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: "List" }));
    expect(screen.getByRole("link", { name: "Review navigation" })).toHaveAttribute(
      "href",
      "/reviews?order=order-2",
    );
  });

  it("retains the open session as the snapshot changes lanes and never invents a stage", async () => {
    const user = userEvent.setup();
    const session = buildSession({ id: "test-0", title: "Fix status" });
    setSnapshot({
      active: [session],
      orders: [
        {
          id: "test",
          status: "active",
          stages: [
            {
              provider: "codex",
              model: "test",
              task_key: "execute",
              session_id: "test-0",
              status: "active",
            },
          ],
        },
      ],
    });
    const view = render(<Dashboard />);
    await user.click(screen.getByRole("button", { name: "Board" }));
    await user.click(screen.getByRole("button", { name: /Fix status/ }));
    expect(screen.getByRole("list", { name: "Pipeline" })).toHaveTextContent("execute");
    setSnapshot({
      recent: [buildSession({ id: "test-0", status: "completed", title: "Fix status" })],
    });
    view.rerender(<Dashboard />);
    const done = within(screen.getByRole("region", { name: "Finished" }));
    expect(done.getByRole("link", { name: "Open session" })).toHaveAttribute(
      "href",
      "/actor/test-0",
    );
    expect(screen.queryByRole("list", { name: "Pipeline" })).toBeNull();
  });

  it("keeps loop events out of totals and excludes private steer commands", async () => {
    const user = userEvent.setup();
    const base = {
      agent_name: "loop",
      session_id: "loop",
      at: "2026-01-08T00:01:00Z",
      label: "",
      task_type: "",
      body: "",
    };
    setSnapshot({
      feed_events: [
        { ...base, category: "steer", body: "private prompt" },
        { ...base, category: "order_completed", body: "completed-order" },
        { ...base, category: "schedule_completed", task_type: "schedule" },
      ],
    });
    render(<Dashboard />);
    expect(screen.getByRole("button", { name: /TOTAL/ })).toHaveTextContent("0");
    const log = within(screen.getByRole("region", { name: "Recent activity" }));
    expect(log.queryByText("private prompt")).toBeNull();
    expect(log.getByText("completed-order")).toBeInTheDocument();
    await user.click(log.getByRole("button", { name: "Scheduler" }));
    expect(log.queryByText("completed-order")).toBeNull();
    expect(log.getByText("Schedule completed")).toBeInTheDocument();
    expect(log.queryByRole("link")).toBeNull();
  });
});
