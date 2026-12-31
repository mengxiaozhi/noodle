export interface ProjectStatus {
  id: string;
  name: string;
  path: string;
  url?: string;
  current: boolean;
  running: boolean;
  loop_state?: string;
  active: number;
  orders: number;
  pending_reviews: number;
}

async function projectRequest<T>(endpoint: string, method = "GET", body?: object): Promise<T> {
  const options: RequestInit = {
    method,
    headers: { "X-Noodle-Project": "1", "Content-Type": "application/json" },
  };
  if (body) {
    options.body = JSON.stringify(body);
  }
  const response = await fetch(`/api/projects${endpoint}`, options);
  if (!response.ok) {
    const message = await response.text();
    throw new Error(message.trim());
  }
  return response.status === 204 ? (undefined as T) : ((await response.json()) as T);
}

export const fetchProjects = () => projectRequest<ProjectStatus[]>("");
export const addProject = (path: string) => projectRequest<ProjectStatus>("", "POST", { path });
export const removeProject = (id: string) =>
  projectRequest<unknown>(`/${encodeURIComponent(id)}`, "DELETE");
export const controlProject = (id: string, action: "pause" | "resume") =>
  projectRequest<unknown>(`/${encodeURIComponent(id)}/control`, "POST", { action });
