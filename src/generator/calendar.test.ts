/**
 * The calendar (ruled 2026-12-07, build-log entry 68): the records of one data type on a
 * month grid, each on the day of a date field; a search box and a filter can narrow it; over
 * several types it stays a placeholder.
 */

import { describe, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import ts from "typescript";
import type { AppSpec, Component, TypedInput } from "../types/appspec";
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

const KIND: TypedInput = { name: "kind", type: { field: { dataTypeId: "dt-event", field: "kind" } } };

const calendar = (id: string, requirementId: string, extra: Partial<Component> = {}): Component => ({
  id,
  name: `${id} — my events`,
  componentType: "calendar",
  origin: "first-party",
  bindings: { requirementIds: [requirementId], dataTypeIds: ["dt-event"] },
  ...extra,
});

/** Events: a calendar by their day, labeled by a note; one with no setting; one narrowed by a search box and a filter; one merging events and trips. */
function events(change: (spec: AppSpec) => void = () => {}): AppSpec {
  const control = (id: string) => ({ id, type: "do-ui", answerIds: ["a1"], description: `narrow ${id}` });
  const spec: AppSpec = {
    appspec: "0",
    app: { name: "Events" },
    archetype: "do-led",
    answers: [{ id: "a1", text: "See my events by day" }],
    requirements: [
      { id: "r1", type: "read", answerIds: ["a1"], description: "see my events by day", dataTypeIds: ["dt-event"] },
      control("r2"),
      control("r3"),
      { id: "r4", type: "read", answerIds: ["a1"], description: "see my events", dataTypeIds: ["dt-event"] },
      { id: "r5", type: "read", answerIds: ["a1"], description: "find my events", dataTypeIds: ["dt-event"] },
      { id: "r6", type: "read", answerIds: ["a1"], description: "see my events and trips", dataTypeIds: ["dt-event", "dt-trip"] },
    ],
    dataTypes: [
      {
        id: "dt-event",
        name: "Event",
        cardinality: "collection",
        source: "new",
        fields: [
          { name: "title", type: "text", required: true },
          { name: "note", type: "text", required: false },
          { name: "kind", type: "enum", required: true, values: ["work", "home"] },
          { name: "day", type: "date", required: true },
          { name: "createdAt", type: "created", required: true },
        ],
      },
      {
        id: "dt-trip",
        name: "Trip",
        cardinality: "collection",
        source: "new",
        fields: [
          { name: "title", type: "text", required: true },
          { name: "createdAt", type: "created", required: true },
        ],
      },
    ],
    components: [
      calendar("c-by-day", "r1", { componentConfig: { dateField: "day", labelField: "note" } }),
      calendar("c-plain", "r4"),
      calendar("c-narrowed", "r5", { componentConfig: { dateField: "day" }, inputs: [KIND] }),
      { id: "c-find", name: "c-find", componentType: "search", origin: "first-party", bindings: { requirementIds: ["r2"] }, parameterizes: "c-narrowed" },
      { id: "c-pick", name: "c-pick", componentType: "filter", origin: "first-party", bindings: { requirementIds: ["r3"] }, inputs: [KIND], parameterizes: { target: "c-narrowed", input: "kind" } },
      calendar("c-two", "r6", {
        bindings: { requirementIds: ["r6"], dataTypeIds: ["dt-event", "dt-trip"], union: { memberTypeIds: ["dt-event", "dt-trip"], renderBy: "createdAt" } },
        componentConfig: { dateField: "createdAt" },
      }),
    ],
    views: [{ id: "v-home", name: "Home", componentIds: ["c-by-day", "c-plain", "c-find", "c-pick", "c-narrowed", "c-two"] }],
  } as AppSpec;
  change(spec);
  return spec;
}

describe("the events", () => {
  it("are a valid AppSpec", () => {
    expect(validate(events())).toEqual([]);
  });

  it("refuse a calendar setting with no date field, a date field that is not a date, or a label that is not text", () => {
    const paths = (change: (c: Component) => void): string[] =>
      validate(events((s) => change(s.components[0]!))).map((p) => p.path.join("."));
    expect(paths((c) => (c.componentConfig = { labelField: "note" }))).toContain("components.0.componentConfig.dateField");
    expect(paths((c) => (c.componentConfig = { dateField: "title" }))).toEqual(["components.0.componentConfig.dateField"]);
    expect(paths((c) => (c.componentConfig = { dateField: "day", labelField: "kind" }))).toEqual(["components.0.componentConfig.labelField"]);
  });
});

describe("the events, built", () => {
  const plan = planProject(events(), SIGNED_IN);
  const files = sourceProject(events(), SIGNED_IN);
  const byId = (id: string) => plan.components.find((c) => c.component.id === id)!;
  const code = (id: string): string => text(files, `src/components/${byId(id).file}.ts`);

  it("plans a calendar with its date and label fields, or the type's first date field", () => {
    expect(byId("c-by-day")).toMatchObject({ kind: "calendar", calendar: { dateField: "day", labelField: "note" } });
    expect(byId("c-plain").calendar).toEqual({ dateField: "day" });
  });

  it("is a placeholder merging two types", () => {
    expect(byId("c-two")).toMatchObject({ kind: "placeholder", note: NOT_BUILT });
  });

  it("writes the month grid: Previous, Next and Today, each day's entries, the first few then “+ N more”", () => {
    const cal = code("c-by-day");
    expect(cal).toContain(`const DATE_FIELD = "day";`);
    expect(cal).toContain(`const LABEL_FIELD: string | null = "note";`);
    expect(cal).toContain("navButton('Previous', () => go(year, month - 1))");
    expect(cal).toContain("navButton('Next', () => go(year, month + 1))");
    expect(cal).toContain("navButton('Today', () => go(today.getFullYear(), today.getMonth()))");
    expect(cal).toContain("note.textContent = 'Nothing this month.';");
    expect(cal).toContain("more.textContent = `+ ${entries.length - shown.length} more`;");
    expect(cal).toContain("cell.setAttribute('aria-current', 'date');");
    expect(cal).not.toContain("noMatchesNote");
    expect(code("c-plain")).toContain("const LABEL_FIELD: string | null = null;");
  });

  it("is narrowed by its search box and its filter, saying “No matches.” when the month has records but none match", () => {
    expect(byId("c-find")).toMatchObject({ kind: "search", search: { target: "c-narrowed" } });
    expect(byId("c-pick")).toMatchObject({ kind: "filter", filter: { target: "c-narrowed", field: "kind" } });
    const cal = code("c-narrowed");
    expect(cal).toContain("const rows = inMonth.filter(({ key, record }) => matchesSearch(TYPES[key], record, words) && matchesFilter(record, FILTER_FIELD, value));");
    expect(cal).toContain("inMonth.length > 0 ? noMatchesNote() : nothingNote()");
    expect(cal).toContain("ctx.onLeave(subscribeSearch(draw));");
    expect(cal).toContain("ctx.onLeave(subscribeFilter(draw));");
  });

  it("styles the grid as a list of the days with records on a narrow screen", () => {
    const css = files.map((f) => String(f.content)).find((c) => c.includes(".record-calendar-grid"))!;
    expect(css).toMatch(/@media \(max-width: 639px\) \{\s*\.record-calendar-weekdays,\s*\.record-calendar-pad,\s*\.record-calendar-day:not\(\.has-entries\),/);
  });

  it("passes tsc --noEmit", { timeout: 120_000 }, () => {
    const dir = mkdtempSync(join(tmpdir(), "calendar-tsc-"));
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
