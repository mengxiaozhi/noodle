export interface Change {
  protected: boolean;
  path: string;
  index: string;
  work: string;
}
export interface Overview {
  branch: string;
  branches: string[];
  history: { id: string; title: string; author: string; date: string }[];
  changes: Change[];
}
export interface Preview {
  editable: boolean;
  diff: string;
  version: string;
}
export async function project<T>(
  endpoint: string,
  data?: object,
  signal?: AbortSignal,
): Promise<T> {
  const result = await fetch(`/api/project/${endpoint}`, {
    method: data ? "POST" : "GET",
    headers: { "X-Noodle-Project": "1", "Content-Type": "application/json" },
    body: data ? JSON.stringify(data) : undefined,
    signal,
  });
  if (!result.ok) {
    const message = await result.text();
    throw new Error(message.trim());
  }
  return result.json();
}
const errors: Record<string, string> = {
  changed: "Changed on disk. Reload before continuing.",
  busy: "Git is busy. Try again after the other operation finishes.",
  restricted: "This path is protected or unsupported.",
  binary: "Binary files cannot be previewed.",
  tooLarge: "This file or result exceeds the 1 MB limit.",
  forbidden: "Open the local app to use project tools.",
};
export function projectError(e: Error | null) {
  return errors[e?.message ?? ""] ?? "Project unavailable. Check the folder and try again.";
}
