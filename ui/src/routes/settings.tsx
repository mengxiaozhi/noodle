import { createFileRoute, Link, useBlocker } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import { RefreshCw, Save, Settings2 } from "lucide-react";
import { project, projectError } from "~/client/project";
import {
  adapterGroups,
  configGroups,
  fieldID,
  savedField,
  updateConfigText,
} from "~/client/config-editor";
import type { ConfigDocument, ConfigField } from "~/client/config-editor";
import { useT } from "~/i18n";
import "~/settings.css";

function SettingInput({
  field,
  value,
  change,
}: {
  field: ConfigField;
  value: string;
  change: (value: string) => void;
}) {
  const t = useT();
  if (field.kind === "select") {
    return (
      <select value={value} onChange={(event) => change(event.target.value)}>
        {field.options?.map((option) => (
          <option key={option} value={option}>
            {t(option)}
          </option>
        ))}
      </select>
    );
  }
  if (field.kind === "list" || field.kind === "script") {
    return (
      <textarea
        rows={Math.min(8, Math.max(2, value.split("\n").length))}
        value={value}
        onChange={(event) => change(event.target.value)}
      />
    );
  }
  let minimum: number | undefined;
  if (field.kind === "number") {
    minimum = field.key === "max_concurrency" ? 1 : 0;
  }
  return (
    <input
      type={field.kind === "number" ? "number" : "text"}
      min={minimum}
      max={field.key === "port" ? 65_535 : undefined}
      value={value}
      onChange={(event) => change(event.target.value)}
    />
  );
}

export function SettingsPage() {
  const t = useT();
  const qc = useQueryClient();
  const {
    data: latest,
    isPending,
    error,
    refetch,
    isFetching,
  } = useQuery({
    queryKey: ["project-config"],
    queryFn: () => project<ConfigDocument>("config"),
    staleTime: 0,
  });
  const [draft, setDraft] = useState<{ base: ConfigDocument; edits: Record<string, string> }>();
  const data = draft?.base ?? latest;
  const edits = draft?.edits ?? {};
  const [reloading, setReloading] = useState(false);
  const [saved, setSaved] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const groups = useMemo(() => [...configGroups, ...adapterGroups(data?.settings ?? {})], [data]);
  const fields = useMemo(() => groups.flatMap((group) => group.fields), [groups]);
  const dirty = Boolean(draft);
  const save = useMutation({
    mutationFn: (document: ConfigDocument) =>
      project<{ content: string; version: string }>("config", {
        content: document.content,
        version: document.version,
      }),
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["project-config"] }),
        qc.invalidateQueries({ queryKey: ["config"] }),
      ]);
      setDraft(undefined);
      setSaved(true);
    },
  });
  const busy = save.isPending || reloading;
  const stale = Boolean(draft && latest && draft.base.version !== latest.version);
  function confirmDiscard() {
    if (!dirty) return Promise.resolve(true);
    const element = dialog.current;
    if (!element || element.open) return Promise.resolve(false);
    element.returnValue = "";
    return new Promise<boolean>((resolve) => {
      element.addEventListener("close", () => resolve(element.returnValue === "discard"), {
        once: true,
      });
      element.showModal();
    });
  }
  useBlocker({
    shouldBlockFn: async () => busy || !(await confirmDiscard()),
    enableBeforeUnload: dirty,
  });
  async function reload() {
    if (busy || !(await confirmDiscard())) return;
    setReloading(true);
    try {
      const result = await refetch();
      if (result.isSuccess) {
        setDraft(undefined);
        setLocalError("");
        setSaved(false);
        save.reset();
      }
    } finally {
      setReloading(false);
    }
  }
  function change(field: ConfigField, value: string) {
    if (!data || busy) return;
    const id = fieldID(field);
    setSaved(false);
    setLocalError("");
    setDraft((previous) => {
      const base = previous?.base ?? data;
      const next = { ...previous?.edits };
      if (value === savedField(base, field)) {
        delete next[id];
      } else {
        next[id] = value;
      }
      return Object.keys(next).length ? { base, edits: next } : undefined;
    });
  }
  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!data || !dirty || busy || stale) {
      return;
    }
    try {
      const content = updateConfigText(
        data.content,
        fields
          .filter((field) => fieldID(field) in edits)
          .map((field) => ({ field, value: edits[fieldID(field)] })),
      );
      save.mutate({ ...data, content });
    } catch (saveError) {
      save.reset();
      setLocalError(saveError instanceof Error ? saveError.message : String(saveError));
    }
  }
  const [localError, setLocalError] = useState("");
  return (
    <main className="settings-page">
      <dialog className="confirm-action" ref={dialog} aria-label={t("Discard unsaved changes?")}>
        <p>{t("Discard unsaved changes?")}</p>
        <div>
          <button type="button" onClick={() => dialog.current?.close()}>
            {t("Cancel")}
          </button>
          <button type="button" onClick={() => dialog.current?.close("discard")}>
            {t("Discard changes")}
          </button>
        </div>
      </dialog>
      <header className="feed-header">
        <h1 className="feed-title">
          <Settings2 size={21} /> {t("Settings")}
        </h1>
        <button
          className="feed-action-btn"
          type="button"
          disabled={isFetching || busy}
          onClick={() => void reload()}
        >
          <RefreshCw size={14} className={isFetching ? "refreshing" : ""} />
          {t("Reload")}
        </button>
      </header>
      <div className="settings-content">
        <p className="settings-intro">
          {t("Edit .noodle.toml through the form. Restart Noodle to apply saved changes.")}
        </p>
        {isPending && <p role="status">{t("Loading settings…")}</p>}
        {error && (
          <p role="alert">
            {t(
              error.message.startsWith("invalid configuration:")
                ? error.message
                : projectError(error),
            )}{" "}
            <Link to="/ide" search={{ path: ".noodle.toml" }}>
              {t("Open .noodle.toml in IDE")}
            </Link>
          </p>
        )}
        {data && (
          <form onSubmit={submit} id="project-settings">
            {Boolean(data.problems?.length) && (
              <p role="alert">
                {t("Correct these settings before saving.")} {data.problems?.join(", ")}
              </p>
            )}
            <fieldset disabled={busy}>
              {groups.map((group) => (
                <section className="settings-group" key={group.title}>
                  <h2>{t(group.title)}</h2>
                  <div className="settings-grid">
                    {group.fields.map((field) => {
                      const id = fieldID(field);
                      const value = edits[id] ?? savedField(data, field);
                      return (
                        <label
                          key={id}
                          className={
                            field.kind === "list" || field.kind === "script" ? "settings-wide" : ""
                          }
                        >
                          <span>{t(field.label)}</span>
                          <SettingInput
                            field={field}
                            value={value}
                            change={(next) => change(field, next)}
                          />
                          {field.hint && <small>{t(field.hint)}</small>}
                        </label>
                      );
                    })}
                  </div>
                </section>
              ))}
            </fieldset>
            <section className="settings-group">
              <h2>{t("Advanced settings")}</h2>
              <p>{t("Add or remove adapters and edit other TOML fields in the built-in IDE.")}</p>
              <Link to="/ide" search={{ path: ".noodle.toml" }}>
                {t("Open .noodle.toml in IDE")}
              </Link>
            </section>
            <div className="settings-bar">
              {stale && <p role="alert">{t("Changed on disk. Reload before continuing.")}</p>}
              {!stale && (localError || save.error) && (
                <p role="alert">
                  {t(localError) ||
                    (save.error?.message === "changed"
                      ? t(projectError(save.error))
                      : save.error?.message?.startsWith("invalid configuration: ")
                        ? t("Correct these settings before saving.") +
                          " " +
                          save.error.message.slice("invalid configuration: ".length)
                        : t(projectError(save.error)))}
                </p>
              )}
              {saved && !dirty && (
                <p role="status">{t("Saved. Restart Noodle to apply changes.")}</p>
              )}
              <button className="settings-save" type="submit" disabled={!dirty || busy || stale}>
                <Save size={16} /> {save.isPending ? t("Saving…") : t("Save")}
              </button>
            </div>
          </form>
        )}
      </div>
    </main>
  );
}

export const Route = createFileRoute("/settings")({ component: SettingsPage });
