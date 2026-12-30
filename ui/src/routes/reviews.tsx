import { createFileRoute } from "@tanstack/react-router";
import { ReviewList } from "~/components/ReviewList";
import { AppError } from "~/components/AppError";

export const Route = createFileRoute("/reviews")({
  validateSearch: (search): { order?: string } =>
    typeof search.order === "string" ? { order: search.order } : {},
  component: ReviewsPage,
  errorComponent: AppError,
});

function ReviewsPage() {
  const { order } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <ReviewList
      order={order}
      onSelect={(id) => navigate({ search: { order: id }, replace: true })}
    />
  );
}
