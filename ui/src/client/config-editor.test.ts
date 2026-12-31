import { describe, expect, it } from "vitest";
import { adapterGroups, configGroups, fieldValue, updateConfigText } from "./config-editor";

const fields = configGroups.flatMap((group) => group.fields);
const field = (section: string, key: string) => {
  const found = fields.find((item) => item.section === section && item.key === key);
  if (!found) {
    throw new Error(`field ${section}.${key} missing`);
  }
  return found;
};

describe("config editor", () => {
  it("reads Go config field names including snake case", () => {
    expect(
      fieldValue({ Concurrency: { MaxConcurrency: 3 } }, field("concurrency", "max_concurrency")),
    ).toBe("3");
    expect(
      fieldValue({ Skills: { Paths: [".agents/skills", "other"] } }, field("skills", "paths")),
    ).toBe(".agents/skills\nother");
    const [group] = adapterGroups({
      Adapters: { backlog: { Skill: "todo", Scripts: { sync: "run sync" } } },
    });
    const [, scriptField] = group.fields;
    expect(
      fieldValue(
        { Adapters: { backlog: { Skill: "todo", Scripts: { sync: "run sync" } } } },
        scriptField,
      ),
    ).toBe("run sync");
  });

  it("preserves comments and unrelated sections while changing fields", () => {
    const raw =
      '# note\nmode = "supervised"\n\n[routing.defaults]\nprovider = "claude" # old\n\n[adapters.backlog]\nskill = "todo"\n';
    const result = updateConfigText(raw, [
      { field: field("", "mode"), value: "manual" },
      { field: field("routing.defaults", "provider"), value: "codex" },
      { field: field("skills", "paths"), value: ".agents/skills\ncustom" },
    ]);
    expect(result).toContain('# note\nmode = "manual"');
    expect(result).toContain('provider = "codex"');
    expect(result).toContain('[adapters.backlog]\nskill = "todo"');
    expect(result).toContain('[skills]\npaths = [".agents/skills", "custom"]');
  });

  it("removes auto server override", () => {
    expect(
      updateConfigText("[server]\nenabled = true\nport = 3000\n", [
        { field: field("server", "enabled"), value: "auto" },
      ]),
    ).toBe("[server]\nport = 3000\n");
  });

  it("replaces a multiline array without leaving old values behind", () => {
    const raw = '[skills]\npaths = [\n  "old]path",\n  "other",\n]\n\n[server]\nport = 3000\n';
    expect(updateConfigText(raw, [{ field: field("skills", "paths"), value: "new" }])).toBe(
      '[skills]\npaths = ["new"]\n\n[server]\nport = 3000\n',
    );
  });
});

describe("settings round trips", () => {
  it("leaves TOML examples, multiline scripts and inline comments intact", () => {
    const source = [
      'example = """',
      'mode = "auto"',
      '"""',
      'mode = "supervised" # keep',
      "[adapters.backlog.scripts]",
      'sync = """',
      "[server]",
      "port = 4400",
      '"""',
      "[server] # local",
      "port = 3000  # http",
      "enabled = true",
      "",
    ].join("\r\n");
    expect(
      updateConfigText(source, [
        { field: field("server", "port"), value: "3010" },
        { field: field("", "mode"), value: "manual" },
        { field: field("server", "enabled"), value: "auto" },
      ]),
    ).toBe(
      source
        .replace("3000", "3010")
        .replace("supervised", "manual")
        .replace("enabled = true\r\n", ""),
    );
  });
  it("supports dotted and quoted adapter assignments", () => {
    const src = '[adapters."my.repo"]\nscripts.sync = "old" # retain\n';
    const [, f] = adapterGroups({ Adapters: { "my.repo": { Scripts: { sync: "old" } } } })[0]
      .fields;
    expect(updateConfigText(src, [{ field: f, value: "first\nsecond" }])).toBe(
      src.replace("old", String.raw`first\nsecond`),
    );
  });
  it("maps API and URL abbreviations in the Go response", () => {
    const settings = {
      Runtime: {
        Cursor: { APIKeyEnv: "EXAMPLE", BaseURL: "http://localhost" },
        Sprites: { BaseURL: "https://example.com" },
      },
    };
    expect(fieldValue(settings, field("runtime.cursor", "api_key_env"))).toBe("EXAMPLE");
    expect(fieldValue(settings, field("runtime.cursor", "base_url"))).toBe("http://localhost");
    expect(fieldValue(settings, field("runtime.sprites", "base_url"))).toBe("https://example.com");
  });
});
