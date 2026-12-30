import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import {
  LockKeyhole,
  GitBranch,
  GitCommitHorizontal,
  Files,
  RefreshCw,
  Search,
  Plus,
  Minus,
  CheckCircle2,
  GitCompareArrows,
} from "lucide-react";
import { SelectionMarker } from "./SelectionMarker";
import { useT } from "~/i18n";
import { project, projectError } from "~/client/project";
import type { Change, Overview, Preview } from "~/client/project";
import "~/studio.css";

const options = { retry: false, staleTime: 0, refetchOnWindowFocus: true } as const;
interface Picked {
  path: string;
  staged: boolean;
}
const codes: Record<string, string> = {
  M: "Modified",
  A: "Added",
  D: "Deleted",
  "?": "Untracked",
  U: "Conflict",
  T: "Type changed",
};
function FileGroup({
  files,
  staged,
  selection,
  choose,
}: {
  files: Change[];
  staged: boolean;
  selection?: Picked;
  choose: (p: Picked) => void;
}) {
  const t = useT();
  const rows = files.filter((f) => (staged ? f.index : f.work));
  if (rows.length === 0) {
    return null;
  }
  return (
    <section>
      <h3>
        {t(staged ? "Staged" : "Working tree")} <span>{rows.length}</span>
      </h3>
      {rows.map((f) => {
        const code = staged ? f.index : f.work;
        return (
          <button
            type="button"
            className="studio-file"
            key={f.path}
            disabled={f.protected}
            title={f.protected ? t("Protected file") : f.path}
            aria-pressed={selection?.path === f.path && selection.staged === staged}
            onClick={() => choose({ path: f.path, staged })}
          >
            <span className="file-code" data-code={code} title={t(codes[code] ?? code)}>
              {f.protected ? <LockKeyhole size={13} aria-label={t("Protected file")} /> : code}
            </span>
            <span dir="auto" title={f.path}>
              {f.path}
            </span>
          </button>
        );
      })}
    </section>
  );
}
function Patch({ diff }: { diff: string }) {
  const t = useT();
  if (!diff) {
    return <p className="studio-empty">{t("Empty file")}</p>;
  }
  const lines = diff.split("\n");
  if (lines.length > 6000) {
    return <pre className="studio-patch">{diff}</pre>;
  }
  return (
    <pre className="studio-patch">
      {lines.map((text, i) => (
        // oxlint-disable-next-line react/no-array-index-key -- Immutable lines may repeat within a patch.
        <span key={i} data-mark={text.charAt(0)}>
          {text}
          {"\n"}
        </span>
      ))}
    </pre>
  );
}
function ChangePreview({
  file,
  refresh,
  notify,
}: {
  file: Picked;
  refresh: () => Promise<unknown>;
  notify: (s: string) => void;
}) {
  const t = useT();
  const { path, staged } = file;
  const preview = useQuery({
    queryKey: ["project", "diff", path, staged],
    queryFn: ({ signal }) =>
      project<Preview>(
        `diff?${new URLSearchParams({ path, staged: String(staged) })}`,
        undefined,
        signal,
      ),
    ...options,
  });
  const change = useMutation({
    mutationFn: (version: string) => project("index", { path, staged, version }),
    onSuccess: async () => {
      notify(staged ? "File unstaged" : "File staged");
      await refresh();
    },
  });
  const error = preview.error ?? change.error;
  const { data } = preview;
  return (
    <section className="studio-main">
      <header className="studio-filebar">
        <div>
          <small>{t(staged ? "Staged" : "Working tree")}</small>
          <strong>{path}</strong>
        </div>
        <div className="studio-actions">
          {data?.editable && (
            <Link to="/ide" search={{ path }}>
              {t("Open in IDE")}
            </Link>
          )}
          <button
            className="studio-primary"
            type="button"
            disabled={!data || preview.isFetching || Boolean(error) || change.isPending}
            onClick={() => {
              if (data) {
                change.mutate(data.version);
              }
            }}
          >
            {staged ? <Minus size={16} /> : <Plus size={16} />}
            {t(staged ? "Unstage file" : "Stage file")}
          </button>
        </div>
      </header>
      {error && (
        <div className="studio-notice" role="alert">
          {t(projectError(error))}
          <button
            type="button"
            onClick={() => {
              change.reset();
              void refresh();
            }}
          >
            {t("Reload")}
          </button>
        </div>
      )}
      {preview.isPending && (
        <p role="status" className="studio-empty loading-text">
          {t("Loading…")}
        </p>
      )}
      {data && !preview.isError && <Patch diff={data.diff} />}
    </section>
  );
}
function GitLog({ data, branches, filter }: { data: Overview; branches: boolean; filter: string }) {
  const t = useT();
  if (branches) {
    const names = data.branches.filter((name) => name.toLowerCase().includes(filter));
    return (
      <div className="studio-log">
        {names.map((name) => (
          <div key={name}>
            <GitBranch size={17} />
            <strong>{name}</strong>
            {name === data.branch && <span>{t("Current branch")}</span>}
          </div>
        ))}
        {names.length === 0 && <p className="studio-empty">{t("No branches found")}</p>}
      </div>
    );
  }
  const rows = data.history.filter((row) =>
    [row.id, row.title, row.author].some((x) => x.toLowerCase().includes(filter)),
  );
  return (
    <div className="studio-log">
      {rows.map((row) => (
        <div key={row.id}>
          <GitCommitHorizontal size={20} />
          <div>
            <strong>{row.title}</strong>
            <small>
              {row.author} · {new Date(row.date).toLocaleString()}
            </small>
          </div>
          <code title={row.id}>{row.id.slice(0, 8)}</code>
        </div>
      ))}
      {rows.length === 0 && <p className="studio-empty">{t("No commits found")}</p>}
    </div>
  );
}
const tabs = [
  { title: "Changes", icon: Files },
  { title: "Commit history", icon: GitCommitHorizontal },
  { title: "Branches", icon: GitBranch },
];
export function GitPanel() {
  const t = useT();
  const [tab, setTab] = useState(0);
  const [search, setSearch] = useState("");
  const [picked, setPicked] = useState<Picked>();
  const [notice, setNotice] = useState("");
  const [revision, bump] = useState(0);
  const overview = useQuery({
    queryKey: ["project", "git"],
    queryFn: ({ signal }) => project<Overview>("git", undefined, signal),
    ...options,
  });
  const { data } = overview;
  const filter = search.toLowerCase().trim();
  const files = data?.changes.filter((f) => f.path.toLowerCase().includes(filter)) ?? [];
  const first = files.find((f) => !f.protected);
  let selected = picked;
  if (
    !picked ||
    !files.some((f) => !f.protected && f.path === picked.path && (picked.staged ? f.index : f.work))
  ) {
    selected = first ? { path: first.path, staged: !first.work } : undefined;
  }
  const emptyLabel = filter ? "No matching files" : "Working tree clean";
  async function refresh() {
    await overview.refetch();
    bump((x) => x + 1);
  }
  return (
    <main className="studio">
      <header className="feed-header">
        <div className="feed-title">{t("Source control")}</div>
        {data && (
          <span className="studio-branch">
            <GitBranch size={15} />
            {data.branch}
          </span>
        )}
        <button
          type="button"
          className="studio-icon"
          disabled={overview.isFetching}
          aria-label={t("Refresh")}
          onClick={() => {
            setNotice("");
            void refresh();
          }}
        >
          <RefreshCw className={overview.isFetching ? "refreshing" : ""} size={17} />
        </button>
      </header>
      <div className="studio-tools">
        <div className="studio-tabs">
          <SelectionMarker selection={tab} />
          {tabs.map(({ title, icon: Icon }, i) => (
            <button
              type="button"
              key={title}
              aria-pressed={tab === i}
              onClick={() => {
                setTab(i);
                setSearch("");
                setNotice("");
              }}
            >
              <Icon size={16} />
              {t(title)}
              {i === 0 && <span>{data?.changes.length ?? 0}</span>}
            </button>
          ))}
        </div>
        <label className="studio-search">
          <Search size={16} />
          <input
            type="search"
            aria-label={t("Filter")}
            placeholder={t("Filter")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
      </div>
      {overview.error && (
        <p className="studio-notice" role="alert">
          {t(projectError(overview.error))}
        </p>
      )}
      {notice && (
        <div className="studio-notice success" role="status">
          <CheckCircle2 size={16} />
          {t(notice)}
        </div>
      )}
      {overview.isPending && (
        <p role="status" className="studio-empty loading-text">
          {t("Loading…")}
        </p>
      )}
      {data &&
        !overview.error &&
        (tab === 0 ? (
          <div className="studio-split">
            <aside className="studio-list">
              {[false, true].map((staged) => (
                <FileGroup
                  files={files}
                  staged={staged}
                  key={String(staged)}
                  selection={selected}
                  choose={(s) => {
                    setPicked(s);
                    setNotice("");
                  }}
                />
              ))}
              {files.length === 0 && (
                <p className="studio-empty">{t(filter ? "No matching files" : "No changes")}</p>
              )}
            </aside>
            {selected ? (
              <ChangePreview
                key={JSON.stringify([selected.path, selected.staged, revision])}
                file={selected}
                refresh={refresh}
                notify={setNotice}
              />
            ) : (
              <div className="studio-empty">
                <GitCompareArrows size={32} />
                {files.length > 0 ? t("Only protected files have changes") : t(emptyLabel)}
              </div>
            )}
          </div>
        ) : (
          <GitLog data={data} filter={filter} branches={tab === 2} />
        ))}
    </main>
  );
}
