import { render, screen, fireEvent } from "@testing-library/react";
import { it, expect, vi, beforeEach } from "vitest";
import { Connections } from "./Connections";
import { buildSnapshot } from "~/test-utils";

const send = vi.fn();
const config = {
  provider: "codex",
  model: "custom",
  runtime: "process",
  cli_available: { codex: true, claude: false, gemini: true },
  task_types: ["schedule", "execute", "quality"],
};
vi.mock("~/client", () => ({
  useConfig: () => ({ data: config, isFetching: false }),
  useSendControl: () => ({ mutate: send, isPending: false }),
  useSuspenseSnapshot: () => ({ data: buildSnapshot({ loop_state: "paused" }) }),
}));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: React.ReactNode }) => <a href="/">{children}</a>,
}));
beforeEach(() => {
  send.mockReset();
});
it("checks the selected binary, preserves model choices and submits a single stage", () => {
  render(<Connections />);
  const text = screen.getByLabelText("Describe the work");
  const button = screen.getByRole("button", { name: "Submit order" });
  expect(button).toBeDisabled();
  fireEvent.change(text, { target: { value: " 測試 " } });
  fireEvent.change(screen.getByLabelText("Model"), { target: { value: "custom-model" } });
  fireEvent.click(screen.getByLabelText(/Claude Code/));
  expect(button).toBeDisabled();
  expect(screen.getByText("claude auth login")).toBeVisible();
  fireEvent.click(screen.getByLabelText(/Codex/));
  expect(screen.getByLabelText("Model")).toHaveValue("custom-model");
  fireEvent.change(screen.getByLabelText("Skill"), { target: { value: "quality" } });
  fireEvent.click(button);
  expect(send).toHaveBeenCalledWith(
    {
      action: "enqueue",
      provider: "codex",
      model: "custom-model",
      task_key: "quality",
      skill: "quality",
      prompt: "測試",
      order_id: expect.stringMatching(/^ui-/),
    },
    expect.anything(),
  );
});
it("keeps the draft on a failed acknowledgment", () => {
  send.mockImplementation((_, callbacks) => callbacks.onSuccess({ status: "error" }));
  render(<Connections />);
  const input = screen.getByLabelText("Describe the work");
  fireEvent.change(input, { target: { value: "test" } });
  fireEvent.click(screen.getByRole("button", { name: "Submit order" }));
  expect(input).toHaveValue("test");
  expect(screen.getByRole("alert")).toBeVisible();
});
it("submits a Gemini order with the chosen model", () => {
  render(<Connections />);
  fireEvent.click(screen.getByLabelText(/Gemini CLI/));
  expect(screen.getByLabelText("Model")).toHaveValue("auto");
  fireEvent.change(screen.getByLabelText("Model"), { target: { value: "gemini-example" } });
  fireEvent.change(screen.getByLabelText("Describe the work"), { target: { value: "review" } });
  fireEvent.click(screen.getByRole("button", { name: "Submit order" }));
  expect(send).toHaveBeenCalledWith(
    expect.objectContaining({ provider: "gemini", model: "gemini-example", prompt: "review" }),
    expect.anything(),
  );
});
