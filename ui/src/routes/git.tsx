import { createFileRoute } from "@tanstack/react-router";
import { GitPanel } from "~/components/GitPanel";
export const Route = createFileRoute("/git")({ component: GitPanel });
