/**
 * A merged list's `renderBy` (rule 73) is a slot that names a field, so a gone one is
 * accepted in a working document like every other (experiment log entry 24), reported in the
 * incomplete list with its sentence and fix line, and refused at emission.
 */

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { WorkingAppSpec } from "../templates";
import { handIn, incomplete, openDocument, previewHandIn } from "./door";
import { danglingProblems, goneFields } from "./incomplete";
import { stripAnnotations } from "./replay";
import { validate } from "./validate";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const calendar = (): WorkingAppSpec =>
  stripAnnotations(JSON.parse(readFileSync(resolve(root, "fixtures", "08-interests-calendar.appspec.json"), "utf8"))) as WorkingAppSpec;
const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** The calendar with the `date` field taken off the note type. */
function noteWithoutDate(d: WorkingAppSpec): WorkingAppSpec {
  const next = copy(d);
  const note = next.dataTypes!.find((t) => t.id === "dt-note")!;
  note.fields = note.fields.filter((f) => f.name !== "date");
  return next;
}

describe("a merged list merged by a gone field", () => {
  it("is accepted by the working document's check and named as gone", () => {
    const d = noteWithoutDate(calendar());
    expect(validate(d)).toEqual([]);
    const i = d.components.findIndex((c) => c.id === "c-calendar");
    expect(goneFields(d).filter((g) => g.how === "merged").map((g) => [g.id, g.field, g.path.join(".")])).toEqual([
      ["c-calendar", "date", `components.${i}.bindings.union.renderBy`],
    ]);
    expect(danglingProblems(d).length).toBeGreaterThan(0);
  });

  it("a field there on each member but of a different type is still refused", () => {
    const d = calendar();
    const note = d.dataTypes!.find((t) => t.id === "dt-note")!;
    note.fields = note.fields.map((f) => (f.name === "date" ? { ...f, type: "text" as const } : f));
    expect(validate(d).map((r) => r.path.slice(-1)[0])).toContain("renderBy");
  });

  it("the data type's form names it at Save, and the incomplete list carries it", () => {
    const engine = openDocument(calendar());
    const removed = noteWithoutDate(engine.doc);
    const name = engine.doc.components.find((c) => c.id === "c-calendar")!.name;
    expect(previewHandIn(engine, removed).incomplete.map((r) => `“${r.name}” ${r.soon}.`)).toContain(
      `“${name}” merges its data types by “date”, which you removed.`,
    );
    handIn(engine, removed);
    expect(incomplete(engine).filter((r) => r.case === "field-gone").map((r) => [r.item.id, r.sentence, r.fix])).toEqual([
      ["c-calendar", "It merges its data types by “date”, a field that is gone.", "Choose another field to merge them by."],
    ]);
  });
});
