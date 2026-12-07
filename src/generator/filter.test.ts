/**
 * The filter (ruled 2026-12-06): a row of buttons, "All" and each value of a choice field,
 * that narrows the list, table, gallery or checklist it is linked to by filling that
 * component's input of the same type; linked any other way, it stays a placeholder.
 */

import { describe, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import ts from "typescript";
import type { AppSpec, Component, ComponentType, TypedInput } from "../types/appspec";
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

const STATUS: TypedInput = { name: "status", type: { field: { dataTypeId: "dt-item", field: "status" } } };

const shows = (id: string, componentType: ComponentType, extra: Partial<Component> = {}): Component => ({
  id,
  name: `${componentType} — of every item`,
  componentType,
  origin: "first-party",
  bindings: { requirementIds: ["r1"], dataTypeIds: ["dt-item"] },
  inputs: [STATUS],
  ...extra,
});

const filter = (id: string, requirementId: string, target?: string): Component => ({
  id,
  name: id,
  componentType: "filter",
  origin: "first-party",
  bindings: { requirementIds: [requirementId] },
  inputs: [STATUS],
  ...(target !== undefined ? { parameterizes: { target, input: "status" } } : {}),
});

/** A box of items: a filter over each kind it narrows, one over a detail, and one linked to nothing; a search box beside the list's. */
function items(change: (spec: AppSpec) => void = () => {}): AppSpec {
  const control = (id: string) => ({ id, type: "do-ui", answerIds: ["a1"], description: `filter ${id}` });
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
      control("r8"),
    ],
    dataTypes: [
      {
        id: "dt-item",
        name: "Item",
        cardinality: "collection",
        source: "new",
        fields: [
          { name: "name", type: "text", required: true },
          { name: "status", type: "enum", required: true, values: ["to do", "doing", "done"] },
          { name: "done", type: "yes-no", required: true },
          { name: "picture", type: "blob", required: false, accept: ["image/*"] },
          { name: "createdAt", type: "created", required: true },
        ],
      },
    ],
    components: [
      filter("c-pick-list", "r2", "c-list"),
      filter("c-pick-table", "r3", "c-table"),
      filter("c-pick-gallery", "r4", "c-gallery"),
      filter("c-pick-checklist", "r5", "c-checklist"),
      filter("c-pick-detail", "r6", "c-detail"),
      filter("c-pick-nothing", "r7"),
      { id: "c-find-list", name: "c-find-list", componentType: "search", origin: "first-party", bindings: { requirementIds: ["r8"] }, parameterizes: "c-list" },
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
          "c-pick-list",
          "c-find-list",
          "c-list",
          "c-pick-table",
          "c-table",
          "c-pick-gallery",
          "c-gallery",
          "c-pick-checklist",
          "c-checklist",
          "c-pick-detail",
          "c-detail",
          "c-pick-nothing",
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

  it("plans a filter over a list, table, gallery or checklist, and marks it filtered by the field", () => {
    for (const [box, target] of [["c-pick-list", "c-list"], ["c-pick-table", "c-table"], ["c-pick-gallery", "c-gallery"], ["c-pick-checklist", "c-checklist"]] as const) {
      expect(byId(box)).toMatchObject({ kind: "filter", filter: { target } });
      expect(byId(target).filtered).toEqual({ field: "status" });
    }
    expect(byId("c-pick-list").filter).toEqual({ target: "c-list", targetName: "list", field: "status", values: ["to do", "doing", "done"] });
  });

  it("is a placeholder linked to nothing, or to something other than a list, table, gallery or checklist", () => {
    expect(byId("c-pick-nothing")).toMatchObject({ kind: "placeholder", note: NOT_BUILT });
    expect(byId("c-pick-detail")).toMatchObject({ kind: "placeholder", note: NOT_BUILT });
    expect(byId("c-detail").filtered).toBeUndefined();
  });

  it("is a placeholder when its field is not a choice field of a type the component shows", () => {
    const other = planProject(
      items((s) => {
        s.dataTypes!.push({ id: "dt-other", name: "Other", cardinality: "collection", source: "new", fields: [{ name: "status", type: "enum", required: true, values: ["a"] }] });
        const moved: TypedInput = { name: "status", type: { field: { dataTypeId: "dt-other", field: "status" } } };
        for (const c of s.components) if (c.id === "c-pick-list" || c.id === "c-list") c.inputs = [moved];
      }),
      SIGNED_IN,
    );
    expect(other.components.find((c) => c.component.id === "c-pick-list")).toMatchObject({ kind: "placeholder" });
    expect(other.components.find((c) => c.component.id === "c-list")?.filtered).toBeUndefined();
  });

  it("writes the filter: a labeled group of buttons, All first, setting the value for its linked component", () => {
    const box = code("c-pick-list");
    expect(box).toContain(`const TARGET = "c-list";`);
    expect(box).toContain(`"to do",`);
    expect(box).toContain("group.setAttribute('role', 'group');");
    expect(box).toContain(`group.setAttribute('aria-label', "Filter list by status");`);
    expect(box).toContain("for (const value of [null, ...VALUES]) {");
    expect(box).toContain("button.textContent = value ?? 'All';");
    expect(box).toContain("button.setAttribute('aria-pressed', String(on));");
    expect(box).toContain("pick(null, buttons[0]!);");
    expect(box).toContain("ctx.onLeave(() => setFilter(TARGET, null));");
  });

  it("narrows each linked component by the value, and says “No matches.” when none match", () => {
    for (const id of ["c-table", "c-gallery", "c-checklist"]) {
      const shown = code(id);
      expect(shown).toContain(`const FILTER_TARGET = ${JSON.stringify(id)};`);
      expect(shown).toContain(`const FILTER_FIELD = "status";`);
      expect(shown).toContain("const rows = all.filter(({ record }) => matchesFilter(record, FILTER_FIELD, value));");
      expect(shown).toContain(".replaceChildren(noMatchesNote());");
      expect(shown).toContain("ctx.onLeave(subscribeFilter(draw));");
      expect(shown).not.toContain("searchWords");
    }
    expect(code("c-gallery")).toContain("value !== null ? noMatchesNote() : emptyNote()");
  });

  it("narrows a list by both its search box and its filter", () => {
    const list = code("c-list");
    expect(list).toContain("const rows = all.filter(({ key, record }) => matchesSearch(TYPES[key], record, words) && matchesFilter(record, FILTER_FIELD, value));");
    expect(list).toContain("ctx.onLeave(subscribeSearch(draw));");
    expect(list).toContain("ctx.onLeave(subscribeFilter(draw));");
  });

  it("keeps a record only when its field holds the value picked, or every record on All", () => {
    const ui = text(files, "src/ui.ts");
    const source = /export function matchesFilter[\s\S]*?\n}\n/.exec(ui)![0]!.replace("export ", "");
    const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
    const matches = new Function(`${js}; return matchesFilter;`)() as (record: unknown, field: string, value: string | null) => boolean;
    const record = { value: { name: "Paint", status: "doing" } };
    expect(matches(record, "status", null)).toBe(true);
    expect(matches(record, "status", "doing")).toBe(true);
    expect(matches(record, "status", "done")).toBe(false);
  });

  it("passes tsc --noEmit", { timeout: 120_000 }, () => {
    const dir = mkdtempSync(join(tmpdir(), "filter-tsc-"));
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
