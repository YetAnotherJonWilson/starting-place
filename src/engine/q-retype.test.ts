/**
 * A deleted data type's question comes back (`notes/experiment-log.md` entry 36, in
 * appspec-design-deploy; `builder/ui-spec.md` § 3 item 3, *Deletion*): deleting the grocery
 * list's one data type leaves both requirements and all three components without data. T6
 * asks again of each requirement, in the order they were entered; its answer re-points the
 * components, whose questions come back after it, and all of it before the generation gate.
 */

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { Engine, type EngineSnapshot } from "./engine";
import { handIn, incomplete, pendingQuestionFor, remove } from "./door";
import { walkRun } from "./walk-run";
import type { CardAnswer } from "../templates";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const done = (): Engine =>
  Engine.load(JSON.parse(readFileSync(resolve(root, "e2e/states/q-grocery-done.state.json"), "utf8")) as EngineSnapshot);

const asked = (e: Engine): string | undefined => {
  const q = e.nextQuestion();
  return q === undefined ? undefined : `${q.templateId}:${q.target ?? ""}`;
};

/** Answers the question asked, card by card, as the browser does. */
function cards(e: Engine, ...answers: CardAnswer[]): void {
  e.answer(walkRun(e.nextQuestion()!.run!, answers));
}

const component = (e: Engine, id: string) => e.doc.components.find((c) => c.id === id)!;
const cases = (e: Engine): string[] => incomplete(e).map((r) => `${r.case}:${r.item.id ?? ""}`);

describe("deleting the app's one data type", () => {
  it("asks for r1's data, then r2's; a new type re-points the components, whose questions follow", () => {
    const e = done();
    remove(e, { kind: "dataType", id: "dt1" });
    expect(asked(e)).toBe("T6:r1");
    expect(e.pending.map((p) => `${p.templateId}:${p.target}`)).toEqual(["T6:r2"]);

    // r1: something new, modeled through to its last field.
    cards(e, { pick: { choice: "new" } });
    expect(asked(e)).toBe("T7:r1");
    cards(e, { several: true });
    cards(e, { name: "Shopping item" });
    const made = e.doc.dataTypes!.find((t) => t.name === "Shopping item")!;
    expect(e.doc.requirements[0]!.dataTypeIds).toEqual([made.id]);
    // The form is re-pointed, its realization cleared so it is asked again; the page keeps it.
    expect(component(e, "c1").bindings.dataTypeIds).toEqual([made.id]);
    expect(component(e, "c1").componentType).toBeUndefined();
    expect(e.doc.views.find((v) => v.id === "v2")!.componentIds).toEqual(["c1", "c2"]);
    expect(cases(e)).not.toContain("type-gone:c1");

    expect(asked(e)).toBe(`T9:${made.id}`);
    cards(e, { fieldName: "title" }, { fieldType: "text" }, { required: true });
    expect(asked(e)).toBe(`T17:${made.id}`);
    cards(e, { kind: "manual" });
    cards(e, { done: true });
    // r1's "anything else?", then the form's realization, before r2 is asked.
    expect(asked(e)).toBe("T6:r1");
    cards(e, { pick: { choice: "nothing-else" } });
    expect(asked(e)).toBe("T12:c1");
    cards(e, { realization: { realization: "componentType", componentType: "form" } }, { fit: "fits" });

    // r2: the type just made is offered, as one already in the app.
    expect(asked(e)).toBe("T6:r2");
    const offered = e.nextQuestion()!.run!([]);
    expect(JSON.stringify(offered)).toContain("Shopping item");
    cards(e, { pick: { choice: "existing", dataTypeId: made.id } });
    expect(component(e, "c2").bindings.dataTypeIds).toEqual([made.id]);
    expect(component(e, "c3").bindings.dataTypeIds).toEqual([made.id]);
    // The list keeps its detail page.
    expect(component(e, "c2").parameterizes).toBe("v1");
    expect(asked(e)).toBe("T6:r2");
    cards(e, { pick: { choice: "nothing-else" } }, { from: "self" });
    expect(asked(e)).toBe("T12:c2");
    cards(e, { realization: { realization: "componentType", componentType: "list" } }, { fit: "fits" });
    expect(asked(e)).toBe("T12:c3");
    cards(e, { realization: { realization: "componentType", componentType: "detail" } }, { fit: "fits" });

    expect(asked(e)).toBeUndefined();
    expect(incomplete(e)).toEqual([]);
    expect(() => e.emit()).not.toThrow();
  });

  it("re-points the component to a type already in the app, picked at the card", () => {
    const e = done();
    const doc = JSON.parse(JSON.stringify(e.doc)) as typeof e.doc;
    doc.dataTypes!.push({ id: "dt9", name: "Pantry item", cardinality: "collection", source: "new", fields: [{ name: "label", type: "text", required: true }] });
    handIn(e, doc);
    remove(e, { kind: "dataType", id: "dt1" });
    expect(asked(e)).toBe("T6:r1");
    cards(e, { pick: { choice: "existing", dataTypeId: "dt9" } });
    expect(e.doc.requirements[0]!.dataTypeIds).toEqual(["dt9"]);
    expect(component(e, "c1").bindings).toEqual({ requirementIds: ["r1"], dataTypeIds: ["dt9"] });
    expect(cases(e)).not.toContain("type-gone:c1");
    expect(asked(e)).toBe("T6:r1");
    cards(e, { pick: { choice: "nothing-else" } });
    expect(asked(e)).toBe("T12:c1");
  });

  it("a second type attached in the same loop joins the re-pointed component", () => {
    const e = done();
    const doc = JSON.parse(JSON.stringify(e.doc)) as typeof e.doc;
    doc.dataTypes!.push(
      { id: "dt8", name: "Shop", cardinality: "collection", source: "new", fields: [{ name: "label", type: "text", required: true }] },
      { id: "dt9", name: "Pantry item", cardinality: "collection", source: "new", fields: [{ name: "label", type: "text", required: true }] },
    );
    handIn(e, doc);
    remove(e, { kind: "dataType", id: "dt1" });
    cards(e, { pick: { choice: "existing", dataTypeId: "dt9" } });
    cards(e, { pick: { choice: "existing", dataTypeId: "dt8" } });
    expect(component(e, "c1").bindings.dataTypeIds).toEqual(["dt9", "dt8"]);
  });

  it("comes before the generation gate, even with generation asked for before the deletion", () => {
    const e = done();
    e.requestGeneration();
    remove(e, { kind: "dataType", id: "dt1" });
    expect(asked(e)).toBe("T6:r1");
    // Skipped, the requirements stay without data, and only then does the gate ask.
    e.skip();
    expect(asked(e)).toBe("T6:r2");
    e.skip();
    expect(asked(e)?.startsWith("T19:")).toBe(true);
  });

  it("asks nothing again in the finished app until something is deleted", () => {
    const e = done();
    expect(asked(e)).toBeUndefined();
    expect(incomplete(e)).toEqual([]);
  });
});

describe("the question pending for a record's item", () => {
  it("is the requirement's data question, and a component's requirement's; askFirst asks it now", () => {
    const e = done();
    remove(e, { kind: "dataType", id: "dt1" });
    expect(pendingQuestionFor(e, { kind: "requirement", id: "r1" })).toMatchObject({ templateId: "T6", target: "r1" });
    expect(pendingQuestionFor(e, { kind: "component", id: "c3" })).toMatchObject({ templateId: "T6", target: "r2" });
    expect(pendingQuestionFor(e, { kind: "view", id: "v2" })).toBeUndefined();
    expect(e.askFirst("T6", "r2")).toBe(true);
    expect(asked(e)).toBe("T6:r2");
    expect(e.pending.map((p) => `${p.templateId}:${p.target}`)).toEqual(["T6:r1"]);
    // Nothing pending is not taken.
    expect(e.askFirst("T12", "c1")).toBe(false);
    expect(asked(e)).toBe("T6:r2");
  });

  it("leaves the gate's own questions out", () => {
    const e = done();
    remove(e, { kind: "dataType", id: "dt1" });
    e.requestGeneration();
    while (asked(e)?.startsWith("T6:")) e.skip();
    expect(asked(e)?.startsWith("T19:")).toBe(true);
    expect(pendingQuestionFor(e, { kind: "component", id: "c1" })).toBeUndefined();
  });
});
