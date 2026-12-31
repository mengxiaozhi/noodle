import { within, render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { Projects } from "./Projects";
import type { ProjectStatus } from "~/client/projects";

const current: ProjectStatus = {
  id: "current",
  name: "alpha",
  path: "/code/alpha",
  url: "http://localhost:3001",
  current: true,
  running: true,
  loop_state: "running",
  active: 2,
  orders: 3,
  pending_reviews: 1,
};
const other: ProjectStatus = {
  id: "other",
  name: "beta",
  path: "/code/beta",
  url: "http://localhost:3002",
  current: false,
  running: true,
  loop_state: "paused",
  active: 0,
  orders: 1,
  pending_reviews: 0,
};

function renderProjects(fetcher: ReturnType<typeof vi.fn>) {
  vi.stubGlobal("fetch", fetcher);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <Projects />
    </QueryClientProvider>,
  );
}

afterEach(() => vi.unstubAllGlobals());

it("lists two projects and sends resume only to the selected project", async () => {
  const fetcher = vi.fn((_url: string, options?: RequestInit) =>
    Promise.resolve(
      Response.json(options?.method === "POST" ? { status: "ok" } : [current, other]),
    ),
  );
  renderProjects(fetcher);
  expect(await screen.findByRole("heading", { name: "beta" })).toBeVisible();
  expect(screen.getByRole("heading", { name: "alpha" })).toBeVisible();
  expect(screen.getByRole("link", { name: "Open workspace: beta" })).toHaveAttribute(
    "href",
    other.url,
  );
  const dialog = document.querySelector("dialog");
  if (!dialog) {
    throw new Error("Resume confirmation missing");
  }
  dialog.showModal = () => dialog.setAttribute("open", "");
  dialog.close = () => dialog.removeAttribute("open");
  fireEvent.click(screen.getByRole("button", { name: "Resume scheduling" }));
  expect(fetcher.mock.calls.filter(([_, opts]) => opts?.method === "POST")).toHaveLength(0);
  fireEvent.click(
    within(screen.getByRole("dialog")).getByRole("button", { name: "Resume scheduling" }),
  );
  await waitFor(() =>
    expect(fetcher).toHaveBeenCalledWith(
      "/api/projects/other/control",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ action: "resume" }),
      }),
    ),
  );
});

it("adds an existing folder and keeps offline projects visible", async () => {
  const offline = { ...other, running: false };
  const fetcher = vi.fn((_url: string, options?: RequestInit) =>
    Promise.resolve(Response.json(options?.method === "POST" ? offline : [current, offline])),
  );
  renderProjects(fetcher);
  expect(
    await screen.findByText("Run mxz_noodel in this folder to open the workspace."),
  ).toBeVisible();
  expect(screen.queryByRole("link", { name: "Open workspace: beta" })).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Add project folder"), {
    target: { value: " /code/new " },
  });
  fireEvent.click(screen.getByRole("button", { name: "Add project" }));
  await waitFor(() =>
    expect(fetcher).toHaveBeenCalledWith(
      "/api/projects",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ path: "/code/new" }),
      }),
    ),
  );
});
