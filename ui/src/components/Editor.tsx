import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useBlocker } from "@tanstack/react-router";
import { useQuery, useMutation } from "@tanstack/react-query";
import { EditorView, basicSetup } from "codemirror";
import { keymap } from "@codemirror/view";
import { Compartment } from "@codemirror/state";
import { oneDark } from "@codemirror/theme-one-dark";
import { LanguageDescription } from "@codemirror/language";
import { languages } from "@codemirror/language-data";
import { openSearchPanel } from "@codemirror/search";
import { FileCode2, FolderClosed, CodeXml, RefreshCw, Search, Save, GitBranch } from "lucide-react";
import { project, projectError } from "~/client/project";
import { useT } from "~/i18n";
import "~/studio.css";

interface DocumentData {
  path: string;
  content: string;
  version: string;
}
interface Tree {
  folders: Map<string, Tree>;
  files: string[];
}
function tree(): Tree {
  return { folders: new Map(), files: [] };
}
function buildTree(paths: string[]) {
  const root = tree();
  for (const path of paths) {
    const parts = path.split("/");
    parts.pop();
    let node = root;
    for (const part of parts) {
      const folder = node.folders.get(part) ?? tree();
      node.folders.set(part, folder);
      node = folder;
    }
    node.files.push(path);
  }
  return root;
}
function FileLink({ path, current, full }: { path: string; current?: string; full?: boolean }) {
  return (
    <Link
      to="/ide"
      search={{ path }}
      title={path}
      aria-current={current === path ? "page" : undefined}
      className="studio-file"
    >
      <FileCode2 size={15} />
      <span>{full ? path : path.split("/").at(-1)}</span>
    </Link>
  );
}
function Folder({ node, current, prefix = "" }: { node: Tree; current?: string; prefix?: string }) {
  return (
    <>
      {[...node.folders].map(([name, child]) => {
        const next = `${prefix}${name}/`;
        return (
          <details key={name} open={current?.startsWith(next) || undefined}>
            <summary>
              <FolderClosed size={15} />
              {name}
            </summary>
            <div>
              <Folder node={child} current={current} prefix={next} />
            </div>
          </details>
        );
      })}
      {node.files.map((file) => (
        <FileLink key={file} path={file} current={current} />
      ))}
    </>
  );
}

function BufferView({ initial, openAgain }: { initial: DocumentData; openAgain: () => void }) {
  const t = useT();
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const saveButton = useRef<HTMLButtonElement>(null);
  const [saved, setSaved] = useState(initial);
  const original = initial.content.replaceAll("\r\n", "\n");
  const [text, setText] = useState(original);
  const [cursor, setCursor] = useState([1, 1]);
  const language = LanguageDescription.matchFilename(languages, initial.path);
  const dirty = text !== saved.content.replaceAll("\r\n", "\n");
  const save = useMutation({
    mutationFn: (doc: DocumentData) => project<DocumentData>("file", doc),
    onSuccess: setSaved,
  });
  const warning = t("Discard unsaved changes?");
  const dialog = useRef<HTMLDialogElement>(null);
  function discard() {
    const el = dialog.current;
    if (!dirty) {
      return Promise.resolve(true);
    }
    if (!el || el.open) {
      return Promise.resolve(false);
    }
    return new Promise<boolean>((resolve) => {
      el.returnValue = "";
      el.addEventListener("close", () => resolve(el.returnValue === "discard"), { once: true });
      el.showModal();
    });
  }
  useBlocker({
    shouldBlockFn: async () => save.isPending || !(await discard()),
    enableBeforeUnload: dirty,
  });
  useEffect(() => {
    if (!host.current) {
      return;
    }
    const syntax = new Compartment();
    const editor = new EditorView({
      parent: host.current,
      doc: original,
      extensions: [
        keymap.of([
          {
            key: "Mod-s",
            run: () => {
              saveButton.current?.click();
              return true;
            },
          },
        ]),
        basicSetup,
        oneDark,
        syntax.of([]),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            setText(update.state.doc.toString());
          }
          if (update.selectionSet || update.docChanged) {
            const offset = update.state.selection.main.head;
            const line = update.state.doc.lineAt(offset);
            setCursor([line.number, offset - line.from + 1]);
          }
        }),
      ],
    });
    view.current = editor;
    if (language) {
      void language
        .load()
        .then((extension) => {
          if (view.current === editor) {
            editor.dispatch({ effects: syntax.reconfigure(extension) });
          }
          return extension;
        })
        .catch(() => {
          /* Editing stays available without the syntax extension. */
        });
    }
    return () => {
      view.current = null;
      editor.destroy();
    };
  }, [original, language]);
  function submit() {
    if (!dirty || save.isPending) {
      return;
    }
    const content = saved.content.includes("\r\n") ? text.replaceAll("\n", "\r\n") : text;
    save.mutate({ ...saved, content });
  }
  const status = dirty ? t("Unsaved") : t("Saved");
  return (
    <section className="studio-main">
      <dialog className="confirm-action" aria-label={warning} ref={dialog}>
        <p>{warning}</p>
        <div>
          <button type="button" onClick={() => dialog.current?.close()}>
            {t("Cancel")}
          </button>
          <button
            type="button"
            className="studio-primary"
            onClick={() => dialog.current?.close("discard")}
          >
            {t("Discard changes")}
          </button>
        </div>
      </dialog>
      <header className="studio-filebar">
        <strong>{initial.path}</strong>
        <div className="studio-actions">
          <button
            type="button"
            className="studio-icon"
            aria-label={t("Find in file")}
            title={t("Find in file")}
            onClick={() => {
              if (view.current) {
                openSearchPanel(view.current);
              }
            }}
          >
            <Search size={16} />
          </button>
          <button
            type="button"
            aria-label={t("Reload")}
            disabled={save.isPending}
            onClick={async () => {
              if (await discard()) {
                openAgain();
              }
            }}
          >
            <RefreshCw size={15} />
          </button>
          <button
            type="button"
            className="studio-primary"
            ref={saveButton}
            onClick={submit}
            disabled={!dirty || save.isPending}
            title="⌘ / Ctrl + S"
          >
            <Save size={16} />
            {t(save.isPending ? "Saving…" : "Save")}
          </button>
        </div>
      </header>
      {save.error && (
        <p className="studio-notice" role="alert">
          {t(projectError(save.error))}
        </p>
      )}
      <div className="studio-buffer" ref={host} />
      <footer className="studio-status">
        <span key={status} role="status" data-dirty={dirty}>
          {status}
        </span>
        <span>{language?.name ?? t("Plain text")}</span>
        <span>
          {t("Line")} {cursor[0]} · {t("Column")} {cursor[1]}
        </span>
      </footer>
    </section>
  );
}
function OpenDocument({ path }: { path: string }) {
  const t = useT();
  const [revision, bump] = useState(0);
  const doc = useQuery({
    queryKey: ["project", "file", path, revision],
    queryFn: ({ signal }) =>
      project<DocumentData>(`file?${new URLSearchParams({ path })}`, undefined, signal),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  if (doc.error) {
    return (
      <div role="alert" className="studio-empty">
        {t(projectError(doc.error))}
        <button type="button" onClick={() => void doc.refetch()}>
          {t("Reload")}
        </button>
      </div>
    );
  }
  if (!doc.data) {
    return (
      <p role="status" className="studio-empty loading-text">
        {t("Loading…")}
      </p>
    );
  }
  return <BufferView key={revision} initial={doc.data} openAgain={() => bump((n) => n + 1)} />;
}
export function Editor({ path }: { path?: string }) {
  const t = useT();
  const [search, setSearch] = useState("");
  const files = useQuery({
    queryKey: ["project", "files"],
    queryFn: ({ signal }) => project<string[]>("files", undefined, signal),
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: true,
  });
  const treeRoot = useMemo(() => buildTree(files.data ?? []), [files.data]);
  const query = search.trim().toLowerCase();
  const results = files.data?.filter((file) => file.toLowerCase().includes(query)) ?? [];
  return (
    <main className="studio">
      <header className="feed-header">
        <div className="feed-title">{t("Built-in IDE")}</div>
        <Link to="/git">
          <GitBranch size={16} />
          {t("Source control")}
        </Link>
      </header>
      <div className="studio-split">
        <aside className="studio-list studio-tree">
          <h3>
            {t("Project files")}
            <button
              type="button"
              aria-label={t("Refresh files")}
              onClick={() => void files.refetch()}
            >
              <RefreshCw size={14} />
            </button>
          </h3>
          <label className="studio-search">
            <Search size={16} />
            <input
              type="search"
              aria-label={t("Find files")}
              placeholder={t("Find files")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          {files.error && <p role="alert">{t(projectError(files.error))}</p>}
          {files.isPending && (
            <p role="status" className="loading-text">
              {t("Loading…")}
            </p>
          )}
          {results.length === 0 && files.data && (
            <p className="studio-empty">{t("No matching files")}</p>
          )}
          {query ? (
            results.map((file) => <FileLink path={file} current={path} key={file} full />)
          ) : (
            <Folder node={treeRoot} current={path} />
          )}
        </aside>
        {path ? (
          <OpenDocument key={path} path={path} />
        ) : (
          <div className="studio-empty">
            <CodeXml size={44} />
            <strong>{t("Select a file to edit")}</strong>
            <span>
              {t("Search")} ⌘ / Ctrl + F　·　{t("Save")} ⌘ / Ctrl + S
            </span>
          </div>
        )}
      </div>
    </main>
  );
}
