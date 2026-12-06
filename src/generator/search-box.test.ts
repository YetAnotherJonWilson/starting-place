/**
 * The search box (ruled 2026-12-05): a text box whose words narrow the list, table, gallery
 * or checklist it is linked to; linked to nothing else, it stays a placeholder.
 */

import { describe, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import ts from "typescript";
import type { AppSpec, Component, ComponentType } from "../types/appspec";
import { validate } from "../engine/validate";
import type { Naming } from "./names";
import { planProject, NOT_BUILT } from "./plan";
import { sourceProject } from "./project";
import type { GeneratedFile } from "./files";

const SIGNED_IN: Naming = { handle: "alice.example.com" };

const text = (files: GeneratedFile[], path: string): string => {
  const file = files.find((f) => f.path === path);
  if (!file) throw new Error(`no file ${path}`);
  return String(file.content);
};

const shows = (id: string, componentType: ComponentType, extra: Partial<Component> = {}): Component => ({
  id,
  name: `${componentType} — of every item`,
  componentType,
  origin: "first-party",
  bindings: { requirementIds: ["r1"], dataTypeIds: ["dt-item"] },
  ...extra,
});

const search = (id: string, requirementId: string, target?: string): Component => ({
  id,
  name: id,
  componentType: "search",
  origin: "first-party",
  bindings: { requirementIds: [requirementId] },
  ...(target !== undefined ? { parameterizes: target } : {}),
});

/** A box of items: a search box over each kind it narrows, one over a detail, and one linked to nothing. */
function items(change: (spec: AppSpec) => void = () => {}): AppSpec {
  const control = (id: string) => ({ id, type: "do-ui", answerIds: ["a1"], description: `search ${id}` });
  const spec: AppSpec = {
    appspec: "0",
    app: { name: "Items" },
    archetype: "do-led",
    answers: [{ id: "a1", text: "Find my items" }],
    requirements: [
      { id: "r1", type: "read", answerIds: ["a1"], description: "see my items", dataTypeIds: ["dt-item"] },
      control("r2"),
      control("r3"),
      control("r4"),
      control("r5"),
      control("r6"),
      control("r7"),
    ],
    dataTypes: [
      {
        id: "dt-item",
        name: "Item",
        cardinality: "collection",
        source: "new",
        fields: [
          { name: "name", type: "text", required: true },
          { name: "notes", type: "text", required: false },
          { name: "done", type: "yes-no", required: true },
          { name: "picture", type: "blob", required: false, accept: ["image/*"] },
          { name: "createdAt", type: "created", required: true },
        ],
      },
    ],
    components: [
      search("c-find-list", "r2", "c-list"),
      search("c-find-table", "r3", "c-table"),
      search("c-find-gallery", "r4", "c-gallery"),
      search("c-find-checklist", "r5", "c-checklist"),
      search("c-find-detail", "r6", "c-detail"),
      search("c-find-nothing", "r7"),
      shows("c-list", "list"),
      shows("c-table", "table"),
      shows("c-gallery", "gallery", { componentConfig: { imageField: "picture" } }),
      shows("c-checklist", "checklist", { componentConfig: { labelField: "name", checkedField: "done" } }),
      shows("c-detail", "detail"),
    ],
    views: [
      {
        id: "v-home",
        name: "Home",
        componentIds: [
          "c-find-list",
          "c-list",
          "c-find-table",
          "c-table",
          "c-find-gallery",
          "c-gallery",
          "c-find-checklist",
          "c-checklist",
          "c-find-detail",
          "c-detail",
          "c-find-nothing",
        ],
      },
    ],
  } as AppSpec;
  change(spec);
  return spec;
}

describe("the items", () => {
  it("are a valid AppSpec", () => {
    expect(validate(items())).toEqual([]);
  });
});

describe("the items, built", () => {
  const plan = planProject(items(), SIGNED_IN);
  const files = sourceProject(items(), SIGNED_IN);
  const byId = (id: string) => plan.components.find((c) => c.component.id === id)!;
  const code = (id: string): string => text(files, `src/components/${byId(id).file}.ts`);

  it("plans a search box over a list, table, gallery or checklist, and marks it searched", () => {
    for (const [box, target] of [["c-find-list", "c-list"], ["c-find-table", "c-table"], ["c-find-gallery", "c-gallery"], ["c-find-checklist", "c-checklist"]] as const) {
      expect(byId(box)).toMatchObject({ kind: "search", search: { target } });
      expect(byId(target).searched).toBe(true);
    }
    expect(byId("c-find-list").search).toEqual({ target: "c-list", targetName: "list" });
  });

  it("is a placeholder linked to nothing, or to something other than a list, table, gallery or checklist", () => {
    expect(byId("c-find-nothing")).toMatchObject({ kind: "placeholder", note: NOT_BUILT });
    expect(byId("c-find-detail")).toMatchObject({ kind: "placeholder", note: NOT_BUILT });
    expect(byId("c-detail").searched).toBeUndefined();
  });

  it("writes the search box: a labeled text box setting the words for its linked component", () => {
    const box = code("c-find-list");
    expect(box).toContain(`const TARGET = "c-list";`);
    expect(box).toContain("box.type = 'search';");
    expect(box).toContain(`box.setAttribute('aria-label', "Search list");`);
    expect(box).toContain("box.addEventListener('input', () => setSearch(TARGET, box.value));");
  });

  it("narrows each linked component by the words, and says “No matches.” when none match", () => {
    for (const id of ["c-list", "c-table", "c-gallery", "c-checklist"]) {
      const shown = code(id);
      expect(shown).toContain(`const SEARCH_TARGET = ${JSON.stringify(id)};`);
      expect(shown).toContain("const rows = all.filter(({ key, record }) => matchesSearch(TYPES[key], record, words));");
      expect(shown).toContain(".replaceChildren(noMatchesNote());");
      expect(shown).toContain("ctx.onLeave(subscribeSearch(draw));");
    }
    expect(code("c-detail")).not.toContain("searchWords");
    expect(text(files, "src/ui.ts")).toContain("note.textContent = 'No matches.';");
  });

  it("keeps a record only when its text fields together hold every word, case ignored", () => {
    const ui = text(files, "src/ui.ts");
    const split = /searches\.set\(target, (.*)\);/.exec(ui)![1]!;
    const words = new Function("text", `return ${split};`) as (t: string) => string[];
    expect(words("  Red   APPLES ")).toEqual(["red", "apples"]);
    expect(words("")).toEqual([]);

    const source = /export function matchesSearch[\s\S]*?\n}\n/.exec(ui)![0]!.replace("export ", "");
    const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
    const matches = new Function(`${js}; return matchesSearch;`)() as (info: unknown, record: unknown, words: string[]) => boolean;
    const info = { fields: [{ name: "name", kind: "text" }, { name: "notes", kind: "text" }, { name: "count", kind: "number" }] };
    const record = { value: { name: "Red apples", notes: "from the Market", count: 12 } };
    expect(matches(info, record, [])).toBe(true);
    expect(matches(info, record, ["apples", "market"])).toBe(true);
    expect(matches(info, record, ["red", "pears"])).toBe(false);
    expect(matches(info, record, ["12"])).toBe(false);
  });

  it("leaves the code of a component no search box narrows as it was", () => {
    const plain = sourceProject(items((s) => (s.components = s.components.filter((c) => c.componentType !== "search"))), SIGNED_IN);
    const list = plain.find((f) => f.path.endsWith(`${byId("c-list").file}.ts`))!.content as string;
    expect(list).toContain("const rows = recordsShown(ctx);");
    expect(list).not.toContain("matchesSearch");
  });

  it("passes tsc --noEmit", { timeout: 120_000 }, () => {
    const dir = mkdtempSync(join(tmpdir(), "search-tsc-"));
    try {
      for (const file of files) {
        mkdirSync(dirname(join(dir, file.path)), { recursive: true });
        writeFileSync(join(dir, file.path), file.content);
      }
      symlinkSync(join(__dirname, "../../node_modules"), join(dir, "node_modules"));
      const parsed = ts.getParsedCommandLineOfConfigFile(join(dir, "tsconfig.json"), {}, {
        ...ts.sys,
        onUnRecoverableConfigFileDiagnostic: (d) => {
          throw new Error(ts.flattenDiagnosticMessageText(d.messageText, "\n"));
        },
      })!;
      const program = ts.createProgram(parsed.fileNames, parsed.options);
      const errors = ts.getPreEmitDiagnostics(program).map((d) => {
        const where = d.file ? `${d.file.fileName.slice(dir.length + 1)}(${d.file.getLineAndCharacterOfPosition(d.start ?? 0).line + 1})` : "";
        return `${where}: ${ts.flattenDiagnosticMessageText(d.messageText, " ")}`;
      });
      expect(errors).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
