import { getStaticTOMLValue, parseTOML } from "toml-eslint-parser";
import type { AST } from "toml-eslint-parser";

export interface ConfigDocument {
  content: string;
  version: string;
  settings: Record<string, unknown>;
  problems?: string[];
}

export type FieldKind = "text" | "script" | "number" | "list" | "select";
export interface ConfigField {
  section: string;
  key: string;
  label: string;
  kind: FieldKind;
  options?: string[];
  hint?: string;
  adapter?: string;
}

export const configGroups: { title: string; fields: ConfigField[] }[] = [
  {
    title: "General",
    fields: [
      {
        section: "",
        key: "mode",
        label: "Oversight mode",
        kind: "select",
        options: ["auto", "supervised", "manual"],
      },
      {
        section: "routing.defaults",
        key: "provider",
        label: "Default provider",
        kind: "select",
        options: ["claude", "codex", "gemini"],
      },
      { section: "routing.defaults", key: "model", label: "Default model", kind: "text" },
      {
        section: "concurrency",
        key: "max_concurrency",
        label: "Maximum concurrent agents",
        kind: "number",
      },
      {
        section: "skills",
        key: "paths",
        label: "Skill directories",
        kind: "list",
        hint: "One path per line",
      },
    ],
  },
  {
    title: "Agent CLIs",
    fields: ["claude", "codex", "gemini"].flatMap((agent) => [
      { section: `agents.${agent}`, key: "path", label: `${agent} path`, kind: "text" as const },
      {
        section: `agents.${agent}`,
        key: "args",
        label: `${agent} arguments`,
        kind: "list" as const,
        hint: "One argument per line",
      },
    ]),
  },
  {
    title: "Runtime",
    fields: [
      {
        section: "runtime",
        key: "default",
        label: "Default runtime",
        kind: "select",
        options: ["process", "sprites", "cursor"],
      },
      { section: "runtime.process", key: "max_concurrent", label: "Process limit", kind: "number" },
      { section: "runtime.sprites", key: "max_concurrent", label: "Sprites limit", kind: "number" },
      {
        section: "runtime.sprites",
        key: "token_env",
        label: "Sprites token variable",
        kind: "text",
      },
      { section: "runtime.sprites", key: "base_url", label: "Sprites base URL", kind: "text" },
      { section: "runtime.sprites", key: "sprite_name", label: "Sprite name", kind: "text" },
      {
        section: "runtime.sprites",
        key: "git_token_env",
        label: "Sprites Git token variable",
        kind: "text",
      },
      { section: "runtime.cursor", key: "max_concurrent", label: "Cursor limit", kind: "number" },
      {
        section: "runtime.cursor",
        key: "api_key_env",
        label: "Cursor API key variable",
        kind: "text",
      },
      { section: "runtime.cursor", key: "base_url", label: "Cursor base URL", kind: "text" },
      { section: "runtime.cursor", key: "repository", label: "Cursor repository", kind: "text" },
    ],
  },
  {
    title: "Web server",
    fields: [
      { section: "server", key: "port", label: "Port", kind: "number" },
      {
        section: "server",
        key: "enabled",
        label: "Server",
        kind: "select",
        options: ["auto", "true", "false"],
        hint: "Auto follows the terminal environment",
      },
    ],
  },
];

export function adapterGroups(
  settings: Record<string, unknown>,
): { title: string; fields: ConfigField[] }[] {
  const adapters = settings.Adapters as
    | Record<string, { Skill: string; Scripts: Record<string, string> }>
    | undefined;
  return Object.entries(adapters ?? {}).map(([name, adapter]) => ({
    title: `Adapter: ${name}`,
    fields: [
      {
        section: `adapters.${name}`,
        adapter: name,
        key: "skill",
        label: "Skill",
        kind: "text" as const,
      },
      ...Object.keys(adapter.Scripts ?? {})
        .toSorted()
        .map((action) => ({
          section: `adapters.${name}.scripts`,
          adapter: name,
          key: action,
          label: `${action} script`,
          kind: "script" as const,
        })),
    ],
  }));
}

function parts(field: ConfigField): string[] {
  if (field.adapter !== undefined) {
    const path = ["adapters", field.adapter];
    if (field.kind === "script") {
      path.push("scripts");
    }
    return [...path, field.key];
  }
  return [...field.section.split(".").filter(Boolean), field.key];
}

export function fieldID(field: ConfigField) {
  return JSON.stringify(parts(field));
}

export function fieldValue(settings: Record<string, unknown>, field: ConfigField): string {
  let value: unknown = settings;
  const names: Record<string, string> = { base_url: "BaseURL", api_key_env: "APIKeyEnv" };
  for (const [index, part] of parts(field).entries()) {
    if (!value || typeof value !== "object") {
      return "";
    }
    const mapKey = field.adapter !== undefined && (index === 1 || index === 3);
    const key = mapKey
      ? part
      : (names[part] ??
        part
          .split("_")
          .map((word) => word[0].toUpperCase() + word.slice(1))
          .join(""));
    const object = value as Record<string, unknown>;
    value = Object.hasOwn(object, key) ? object[key] : undefined;
  }
  if (
    field.section === "server" &&
    field.key === "enabled" &&
    (value === null || value === undefined)
  ) {
    return "auto";
  }
  if (Array.isArray(value)) {
    return value.join("\n");
  }
  return value === null || value === undefined ? "" : String(value);
}

function literal(field: ConfigField, value: string): string {
  if (field.kind === "number") {
    const number = Number(value);
    if (
      !value.trim() ||
      !Number.isSafeInteger(number) ||
      number < 0 ||
      (field.key === "max_concurrency" && number < 1) ||
      (field.key === "port" && number > 65_535)
    ) {
      throw new Error(`${field.label}: invalid number`);
    }
    return String(number);
  }
  if (field.kind === "list") {
    return `[${value
      .split("\n")
      .map((v) => v.trim())
      .filter(Boolean)
      .map((v) => JSON.stringify(v))
      .join(", ")}]`;
  }
  if (field.section === "server" && field.key === "enabled") {
    return value;
  }
  return JSON.stringify(field.kind === "script" ? value : value.trim());
}

function samePath(a: (string | number)[], b: string[]) {
  return a.length === b.length && a.every((part, i) => part === b[i]);
}

// Work exclusively with parser ranges. In particular, blank lines, comments
// and table-like text inside multiline strings do not mark table boundaries.
function assignment(content: string, path: string[]) {
  const [root] = parseTOML(content).body;
  let match: AST.TOMLKeyValue | undefined;
  let insert = path.length === 1 ? content.length : undefined;
  function find(key: AST.TOMLKeyValue, prefix: (string | number)[]) {
    const name = [...prefix, ...getStaticTOMLValue(key.key)];
    if (samePath(name, path)) {
      match = key;
    }
    if (key.value.type === "TOMLInlineTable") {
      for (const child of key.value.body) {
        find(child, name);
      }
    }
  }
  for (const [i, node] of root.body.entries()) {
    if (node.type === "TOMLKeyValue") {
      find(node, []);
      continue;
    }
    if (path.length === 1 && insert === content.length) {
      [insert] = node.range;
    }
    if (samePath(node.resolvedKey, path.slice(0, -1))) {
      insert = root.body[i + 1]?.range[0] ?? content.length;
    }
    for (const child of node.body) {
      find(child, node.resolvedKey);
    }
  }
  return { match, insert };
}

function quoteKey(key: string) {
  return /^[\w-]+$/.test(key) ? key : JSON.stringify(key);
}

export function updateConfigText(
  source: string,
  changes: { field: ConfigField; value: string }[],
): string {
  let content = source;
  const newline = content.includes("\r\n") ? "\r\n" : "\n";
  for (const { field, value } of changes) {
    const path = parts(field);
    const { match, insert } = assignment(content, path);
    const remove = field.section === "server" && field.key === "enabled" && value === "auto";
    const replacement = remove ? "" : literal(field, value);
    if (remove) {
      if (!match) {
        continue;
      }
      if (match.parent.type === "TOMLInlineTable") {
        throw new Error("Edit this inline table in the IDE.");
      }
      const [start, end] = match.range;
      const tail = content.slice(end);
      content =
        content.slice(0, start) + (tail.startsWith(newline) ? tail.slice(newline.length) : tail);
    } else if (match) {
      const [start, end] = match.value.range;
      content = content.slice(0, start) + replacement + content.slice(end);
    } else {
      const offset = insert ?? content.length;
      let prefix = content.slice(0, offset);
      if (prefix && !prefix.endsWith("\n")) {
        prefix += newline;
      }
      if (insert === undefined) {
        prefix += `[${path
          .slice(0, -1)
          .map((key) => quoteKey(key))
          .join(".")}]${newline}`;
      }
      content = `${prefix}${quoteKey(field.key)} = ${replacement}${newline}${content.slice(offset)}`;
    }
    const saved = assignment(content, path).match;
    if (
      remove
        ? saved
        : !saved ||
          JSON.stringify(getStaticTOMLValue(saved.value)) !==
            JSON.stringify(JSON.parse(replacement))
    ) {
      throw new Error("Could not verify this setting. Edit the file in the IDE.");
    }
  }
  return content;
}

export function savedField(document: ConfigDocument, field: ConfigField) {
  const path = parts(field);
  if (document.problems?.includes(path.join("."))) {
    const node = assignment(document.content, path).match;
    if (node) {
      const raw = getStaticTOMLValue(node.value);
      return Array.isArray(raw) ? raw.join("\n") : String(raw);
    }
  }
  return fieldValue(document.settings, field);
}
