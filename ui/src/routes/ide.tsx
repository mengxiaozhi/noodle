import { createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense } from "react";
const Editor = lazy(async () => {
  const mod = await import("~/components/Editor");
  return { default: mod.Editor };
});
export const Route = createFileRoute("/ide")({
  validateSearch: (s): { path?: string } => (typeof s.path === "string" ? { path: s.path } : {}),
  component: EditorPage,
});
function EditorPage() {
  const { path } = Route.useSearch();
  return (
    <Suspense fallback={<div role="status">…</div>}>
      <Editor path={path} />
    </Suspense>
  );
}
