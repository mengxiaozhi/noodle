import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, FolderPlus, Pause, Play, Trash2 } from "lucide-react";
import { addProject, controlProject, fetchProjects, removeProject } from "~/client/projects";
import type { ProjectStatus } from "~/client/projects";
import { ConfirmAction } from "./ConfirmAction";
import { useT } from "~/i18n";

function ProjectCard({ project }: { project: ProjectStatus }) {
  const t = useT();
  const queryClient = useQueryClient();
  const [error, setError] = useState("");
  const control = useMutation({
    mutationFn: (action: "pause" | "resume") => controlProject(project.id, action),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["projects"] }),
    onError: (cause: Error) => setError(t(cause.message)),
  });
  const remove = useMutation({
    mutationFn: () => removeProject(project.id),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["projects"] }),
    onError: (cause: Error) => setError(t(cause.message)),
  });
  const action = project.loop_state === "paused" ? "resume" : "pause";
  const workspaceURL = project.current ? globalThis.location.origin : project.url;

  return (
    <article className="project-card">
      <div className="project-card-heading">
        <span className={`project-indicator ${project.running ? "online" : ""}`} />
        <div>
          <h2>{project.name}</h2>
          <p title={project.path}>{project.path}</p>
        </div>
        {project.current && <span className="project-current">{t("Current project")}</span>}
      </div>
      <div className="project-card-metrics">
        <span>{t(project.running ? project.loop_state || "running" : "offline")}</span>
        <span>
          {t("Active Agents")} <strong>{project.running ? project.active : "—"}</strong>
        </span>
        <span>
          {t("Orders")} <strong>{project.running ? project.orders : "—"}</strong>
        </span>
        <span>
          {t("Reviews")} <strong>{project.running ? project.pending_reviews : "—"}</strong>
        </span>
      </div>
      <div className="project-card-actions">
        {project.running && workspaceURL && (
          <a href={workspaceURL} aria-label={`${t("Open workspace")}: ${project.name}`}>
            <ExternalLink size={15} /> {t("Open workspace")}
          </a>
        )}
        {project.running && (
          <ConfirmAction
            className="project-schedule"
            prompt={
              action === "resume"
                ? `${project.name} · ${t("Resume scheduling for this project and its backlog?")}`
                : undefined
            }
            disabled={control.isPending || project.loop_state === "draining"}
            onClick={() => {
              setError("");
              control.mutate(action);
            }}
          >
            {action === "pause" ? <Pause size={15} /> : <Play size={15} />}
            {t(action === "pause" ? "Pause scheduling" : "Resume scheduling")}
          </ConfirmAction>
        )}
        {!project.current && (
          <button
            type="button"
            disabled={remove.isPending}
            onClick={() => {
              setError("");
              remove.mutate();
            }}
          >
            <Trash2 size={15} /> {t("Remove from list")}
          </button>
        )}
      </div>
      {!project.running && (
        <p className="project-hint">{t("Run mxz_noodel in this folder to open the workspace.")}</p>
      )}
      {error && (
        <p className="project-error" role="alert">
          {error}
        </p>
      )}
    </article>
  );
}

export function Projects() {
  const t = useT();
  const queryClient = useQueryClient();
  const [path, setPath] = useState("");
  const [error, setError] = useState("");
  const projects = useQuery({
    queryKey: ["projects"],
    queryFn: fetchProjects,
    refetchInterval: 5000,
  });
  const add = useMutation({
    mutationFn: () => addProject(path.trim()),
    onSuccess: () => {
      setPath("");
      setError("");
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
    },
    onError: (cause: Error) => setError(t(cause.message)),
  });

  return (
    <main className="projects-page">
      <header className="feed-header">
        <div className="feed-title">{t("Projects")}</div>
      </header>
      <div className="projects-content">
        <div className="projects-intro">
          <div>
            <span className="projects-eyebrow">mzx noodle</span>
            <h1>{t("Project overview")}</h1>
            <p>{t("Monitor your local projects and open each workspace.")}</p>
          </div>
          <strong>
            {projects.data?.length ?? 0} <small>{t("Projects")}</small>
          </strong>
        </div>
        <form
          className="project-add"
          onSubmit={(event) => {
            event.preventDefault();
            if (path.trim() && !add.isPending) {
              add.mutate();
            }
          }}
        >
          <label htmlFor="project-path">{t("Add project folder")}</label>
          <div>
            <input
              id="project-path"
              disabled={add.isPending}
              value={path}
              onChange={(event) => setPath(event.target.value)}
              placeholder={t("Absolute folder path")}
              autoComplete="off"
            />
            <button type="submit" disabled={!path.trim() || add.isPending}>
              <FolderPlus size={16} /> {t("Add project")}
            </button>
          </div>
          {error && (
            <p role="alert" className="project-error">
              {error}
            </p>
          )}
        </form>
        {projects.isLoading && <p>{t("Loading projects…")}</p>}
        {projects.isError && (
          <p role="alert" className="project-error">
            {t("Project catalog unavailable.")}
          </p>
        )}
        {projects.data?.length === 0 && <p className="projects-empty">{t("No projects yet.")}</p>}
        <div className="project-list">
          {projects.data?.map((project) => (
            <ProjectCard key={project.id} project={project} />
          ))}
        </div>
      </div>
    </main>
  );
}
