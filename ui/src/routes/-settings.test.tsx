import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { it, expect, vi } from "vitest";
import { SettingsPage } from "./settings";

const { project } = vi.hoisted(() => ({ project: vi.fn() }));
vi.mock("~/client/project", () => ({ project, projectError: () => "Project unavailable" }));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (route: unknown) => route,
  useBlocker: () => null,
  Link: ({ children }: { children: React.ReactNode }) => <a href="/ide">{children}</a>,
}));

it("edits and saves the project configuration from the form", async () => {
  const initial = {
    content: 'mode = "supervised"\n# keep\n',
    version: "v1",
    settings: {
      Mode: "supervised",
      Routing: { Defaults: { Provider: "claude", Model: "claude-opus-4-6" } },
      Concurrency: { MaxConcurrency: 4 },
      Skills: { Paths: [".agents/skills"] },
      Runtime: {
        Default: "process",
        Process: { MaxConcurrent: 4 },
        Sprites: { MaxConcurrent: 50 },
        Cursor: { MaxConcurrent: 10 },
      },
      Agents: { Claude: {}, Codex: {}, Gemini: {} },
      Server: { Port: 3000, Enabled: null },
    },
  };
  project.mockImplementation((endpoint: string, body?: { content: string }) => {
    if (endpoint !== "config") {
      throw new Error("unexpected endpoint");
    }
    return Promise.resolve(body ? { ...body, version: "v2" } : initial);
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <SettingsPage />
    </QueryClientProvider>,
  );
  fireEvent.change(await screen.findByLabelText("Oversight mode"), { target: { value: "manual" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() =>
    expect(project).toHaveBeenCalledWith("config", {
      content: 'mode = "manual"\n# keep\n',
      version: "v1",
    }),
  );
});

function renderSettings() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <SettingsPage />
    </QueryClientProvider>,
  );
  return client;
}

const original = {
  content: 'mode = "supervised"\n',
  version: "v1",
  settings: { Mode: "supervised", Server: { Port: 3000 } },
};

it("keeps a draft tied to the original version when the query refreshes", async () => {
  project.mockResolvedValue(original);
  const client = renderSettings();
  const mode = await screen.findByLabelText("Oversight mode");
  fireEvent.change(mode, { target: { value: "manual" } });
  client.setQueryData(["project-config"], {
    content: 'mode = "auto"\n',
    version: "v2",
    settings: { Mode: "auto" },
  });
  expect(await screen.findByText("Changed on disk. Reload before continuing.")).toBeVisible();
  expect(mode).toHaveValue("manual");
  expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Reload" })).toBeEnabled();
});

it("freezes inputs while saving and keeps reload available after conflicts", async () => {
  let fail: (reason: Error) => void = () => {};
  project.mockImplementation((_: string, body?: object) =>
    body
      ? new Promise((_, reject) => {
          fail = reject;
        })
      : Promise.resolve(original),
  );
  renderSettings();
  fireEvent.change(await screen.findByLabelText("Oversight mode"), { target: { value: "manual" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(screen.getByLabelText("Port")).toBeDisabled());
  fail(new Error("changed"));
  await waitFor(() => expect(screen.getByLabelText("Port")).toBeEnabled());
  expect(screen.getByLabelText("Oversight mode")).toHaveValue("manual");
  expect(screen.getByRole("button", { name: "Reload" })).toBeEnabled();
});
