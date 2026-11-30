/**
 * Asking again a question already asked (`notes/experiment-log.md` entry 38, in
 * appspec-design-deploy). A skipped question does not come back by itself; when the person
 * asks for it ("go to it", "Continue in dialog workflow", Resume) it is asked again, as long
 * as the document still calls for it. From `s-shared-done`: the shared checklist's data type
 * deleted, "add an item" given a new type, and the checklist's look skipped.
 */

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { Engine, type EngineSnapshot } from "./engine";
import { askedQuestionFor, incomplete, remove } from "./door";
import { walkRun } from "./walk-run";
import type { CardAnswer } from "../templates";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const done = (): Engine =>
  Engine.load(JSON.parse(readFileSync(resolve(root, "e2e/states/s-shared-done.state.json"), "utf8")) as EngineSnapshot);
const asked = (e: Engine): string | undefined => {
  const q = e.nextQuestion();
  return q === undefined ? undefined : `${q.templateId}:${q.target ?? ""}`;
};
function cards(e: Engine, ...answers: CardAnswer[]): void {
  e.answer(walkRun(e.nextQuestion()!.run!, answers));
}

/** The look skipped, "check an item" given the same type: nothing left to ask. */
function lookSkipped(): Engine {
  const e = done();
  remove(e, { kind: "dataType", id: "dt-item" });
  cards(e, { pick: { choice: "new" } });
  cards(e, { several: true });
  cards(e, { name: "item" });
  cards(e, { fieldName: "name" }, { fieldType: "text" }, { required: true });
  cards(e, { kind: "manual" });
  cards(e, { fieldName: "checked" }, { fieldType: "yes-no" }, { required: true });
  cards(e, { done: true });
  cards(e, { pick: { choice: "nothing-else" } });
  expect(asked(e)).toBe("T12:c1");
  e.skip();
  const made = e.doc.dataTypes!.find((t) => t.name === "item")!;
  expect(asked(e)).toBe("T6:r2");
  cards(e, { pick: { choice: "existing", dataTypeId: made.id } });
  cards(e, { pick: { choice: "nothing-else" } });
  return e;
}

describe("asking again a question already asked", () => {
  it("does not come back by itself, and comes back when asked for", () => {
    const e = lookSkipped();
    expect(asked(e)).toBeUndefined();
    const record = incomplete(e).find((r) => r.case === "no-realization")!;
    expect(record.item).toEqual({ kind: "component", id: "c1" });
    expect(askedQuestionFor(e, record.item, record.case)).toEqual({ templateId: "T12", target: "c1" });
    expect(e.reask("T12", "c1")).toBe(true);
    expect(asked(e)).toBe("T12:c1");
    cards(
      e,
      { realization: { realization: "componentType", componentType: "checklist" } },
      { labelField: "name", checkedField: "checked" },
      { fit: "fits" },
    );
    expect(incomplete(e).some((r) => r.case === "no-realization")).toBe(false);
    expect(askedQuestionFor(e, record.item, record.case)).toBeUndefined();
  });

  it("refuses, changing nothing, a question never asked or no longer called for", () => {
    const e = lookSkipped();
    const before = JSON.stringify(e.save());
    expect(e.reask("T12", "c-none")).toBe(false);
    expect(e.reask("T6", "r1")).toBe(false);
    expect(JSON.stringify(e.save())).toBe(before);
  });

  it("the gate's question for a gate record: the component taken off its page, its placing and the gate skipped", () => {
    const e = lookSkipped();
    e.reask("T12", "c1");
    cards(
      e,
      { realization: { realization: "componentType", componentType: "checklist" } },
      { labelField: "name", checkedField: "checked" },
      { fit: "fits" },
    );
    const doc = JSON.parse(JSON.stringify(e.doc)) as typeof e.doc;
    for (const v of doc.views) v.componentIds = v.componentIds.filter((id) => id !== "c1");
    e.replaceDocument(doc, () => false);
    expect(asked(e)).toBe("T20:c1");
    e.skip();
    e.requestGeneration();
    expect(asked(e)).toBe("T19:c1");
    e.skip();
    expect(asked(e)).not.toBe("T19:c1");
    const record = incomplete(e).find((r) => r.case === "not-placed")!;
    expect(askedQuestionFor(e, record.item, record.case)).toEqual({ templateId: "T19", target: "c1" });
    expect(e.reask("T19", "c1")).toBe(true);
    expect(asked(e)).toBe("T19:c1");
  });
});
