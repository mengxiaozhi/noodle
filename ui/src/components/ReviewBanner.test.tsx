import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { buildReview } from "~/test-utils";
import { ReviewBanner } from "./ReviewBanner";

const mutate = vi.fn();
let pending = false;
let error = false;
vi.mock("~/client", () => ({
  useSendControl: () => ({
    mutate,
    isPending: pending,
    data: error ? { status: "error" } : undefined,
    variables: { action: "request-changes" },
  }),
}));

describe("Review banner", () => {
  it("retains a rejected draft and only shows progress on the action in flight", async () => {
    const user = userEvent.setup();
    const review = buildReview({ order_id: "review-one" });
    const view = render(<ReviewBanner review={review} />);
    await user.click(screen.getByRole("button", { name: "REQUEST CHANGES" }));
    await user.keyboard("{Escape}");
    expect(screen.getByRole("button", { name: "REQUEST CHANGES" })).toHaveFocus();
    await user.keyboard("{Enter}");
    const input = screen.getByRole("textbox");
    await user.type(input, "  ");
    expect(screen.getByRole("button", { name: "SEND" })).toBeDisabled();
    await user.type(input, "Fix navigation{Enter}");
    expect(mutate.mock.calls[0][0]).toEqual({
      action: "request-changes",
      order_id: "review-one",
      prompt: "Fix navigation",
    });
    pending = true;
    view.rerender(<ReviewBanner review={review} />);
    expect(screen.getByRole("button", { name: "SENDING…" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "MERGE" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "REJECT" })).toBeDisabled();
    pending = false;
    error = true;
    view.rerender(<ReviewBanner review={review} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Your draft is still here");
    expect(input).toHaveValue("  Fix navigation");
    await user.click(input);
    await user.keyboard("{Escape}");
    expect(screen.getByRole("button", { name: "REQUEST CHANGES" })).toHaveFocus();
  });
});
