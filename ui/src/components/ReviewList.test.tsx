import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ReviewList } from "./ReviewList";
import { buildReview, buildSnapshot } from "~/test-utils";

let mockSnapshot = buildSnapshot();
const mockMutate = vi.fn();

vi.mock("~/client", async () => {
  const actual = await vi.importActual("~/client");
  return {
    ...(actual as Record<string, unknown>),
    useSuspenseSnapshot: () => ({ data: mockSnapshot }),
    useSendControl: () => ({ mutate: mockMutate, isPending: false }),
    useReviewDiff: () => ({ data: { diff: "", stat: "" }, isLoading: false, error: undefined }),
  };
});

describe("ReviewList", () => {
  beforeEach(() => {
    mockMutate.mockReset();
    mockSnapshot = buildSnapshot();
  });

  it("retains feedback when a submission fails and targets the selected order", () => {
    mockSnapshot = buildSnapshot({
      pending_reviews: [buildReview({ order_id: "one" }), buildReview({ order_id: "two" })],
    });
    mockMutate.mockImplementation((_command, options) => options.onError());
    render(<ReviewList order="two" onSelect={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Request Changes" }));
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Fix contrast" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(mockMutate.mock.calls[0][0]).toEqual({
      action: "request-changes",
      order_id: "two",
      prompt: "Fix contrast",
    });
    expect(screen.getByRole("alert")).toHaveTextContent("Submission failed");
    expect(screen.getByRole("textbox")).toHaveValue("Fix contrast");
  });

  it("keeps a valid selection when reviews shrink", () => {
    const first = buildReview({ order_id: "o-1", title: "First" });
    const second = buildReview({ order_id: "o-2", title: "Second" });
    mockSnapshot = buildSnapshot({
      pending_reviews: [first, second],
      pending_review_count: 2,
    });

    const onSelect = vi.fn();
    const view = render(<ReviewList onSelect={onSelect} />);
    fireEvent.click(screen.getByRole("tab", { name: "Second" }));

    expect(onSelect).toHaveBeenCalledWith("o-2");
    view.rerender(<ReviewList order="o-2" onSelect={onSelect} />);
    expect(screen.getByRole("tab", { name: "Second" })).toHaveAttribute("aria-selected", "true");
    fireEvent.click(screen.getByRole("button", { name: "Request Changes" }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Second only" } });
    mockSnapshot = buildSnapshot({
      pending_reviews: [first],
      pending_review_count: 1,
    });
    view.rerender(<ReviewList order="o-2" onSelect={onSelect} />);
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();

    expect(screen.getByText("Review Actions")).toBeInTheDocument();
    expect(screen.getByText(/Quality Review:/)).toBeInTheDocument();
    expect(screen.getByText("o-1")).toBeInTheDocument();
  });
});
