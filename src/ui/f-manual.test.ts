/**
 * Task F: the layout edits on the document (`./layout/edits.ts`) and the items added by hand
 * (`./adding.ts`), each handed in through the engine's door as the page does.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { handIn, incomplete } from "../engine/door";
import { Engine, type EngineSnapshot } from "../engine/engine";
import { validate } from "../engine/validate";
import { withAnswer, withComponent, withRequirement, withView } from "./adding";
import { moveWithin, place, withColumn, withRow, withoutSlot } from "./layout/edits";

const state = (name: string): EngineSnapshot =>
  JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "e2e", "states", `${name}.state.json`), "utf8")) as EngineSnapshot;

const tablet = { viewId: "v2", size: "tablet" as const, locked: ["tablet" as const] };

describe("layout edits", () => {
  it("a move at one size writes the three trees, changing that size alone", () => {
    const engine = Engine.load(state("f-grocery-done"));
    const doc = moveWithin(engine.doc, tablet, "c1", { container: [], before: 2 });
    const v = doc.views.find((x) => x.id === "v2")!;
    expect(v.layout!.tablet).toEqual([[{ componentId: "c2" }], [{ componentId: "c1" }]]);
    expect(v.layout!.desktop).toEqual([[{ componentId: "c1" }], [{ componentId: "c2" }]]);
    handIn(engine, doc);
    expect(validate(engine.doc)).toEqual([]);
  });

  it("the lock band copies the edit to the sizes it joins", () => {
    const engine = Engine.load(state("f-grocery-done"));
    const doc = withColumn(engine.doc, { ...tablet, locked: ["desktop", "tablet"] }, [], 0, 1);
    const v = doc.views.find((x) => x.id === "v2")!;
    expect(v.layout!.desktop).toEqual(v.layout!.tablet);
    expect(v.layout!.mobile).toEqual([[{ componentId: "c1" }], [{ componentId: "c2" }]]);
  });

  it("a component put on another page leaves the first at every size, and joins the second at every size", () => {
    const engine = Engine.load(state("f-grocery-done"));
    const doc = place(engine.doc, { viewId: "v1", size: "tablet", locked: ["tablet"] }, "c2", { container: [], before: 0 }, "v2");
    expect(doc.views.find((x) => x.id === "v2")!.componentIds).toEqual(["c1"]);
    const v1 = doc.views.find((x) => x.id === "v1")!;
    expect(v1.componentIds).toEqual(["c3", "c2"]);
    expect(v1.layout!.tablet).toEqual([[{ componentId: "c2" }], [{ componentId: "c3" }]]);
    expect(v1.layout!.mobile).toEqual([[{ componentId: "c3" }], [{ componentId: "c2" }]]);
    handIn(engine, doc);
    expect(validate(engine.doc)).toEqual([]);
  });

  it("a slot removed with its component takes the component off the page at every size", () => {
    const engine = Engine.load(state("f-grocery-done"));
    const rows = withRow(engine.doc, tablet, []);
    const doc = withoutSlot(rows, tablet, [[0, 0]]);
    const v = doc.views.find((x) => x.id === "v2")!;
    expect(v.componentIds).toEqual(["c2"]);
    expect(v.layout!.tablet).toEqual([[{ componentId: "c2" }], [{}]]);
    expect(v.layout!.desktop).toEqual([[{ componentId: "c2" }]]);
    handIn(engine, doc);
    expect(incomplete(engine).some((r) => r.case === "not-placed" && r.item.id === "c1")).toBe(true);
  });

  it("the engine keeps a laid-out page's trees whole when a template adds a component to it", () => {
    const engine = Engine.load(state("f-grocery-done"));
    handIn(engine, withRow(engine.doc, tablet, []));
    // Combining two components: the group takes the earlier one's slot.
    const id = engine.combineComponents("c1", "c2", "Both");
    const v = engine.doc.views.find((x) => x.id === "v2")!;
    expect(v.layout!.tablet).toEqual([[{ componentId: id }], [{}]]);
    expect(validate(engine.doc)).toEqual([]);
  });
});

describe("adding by hand", () => {
  it("a requirement comes with a hand-made answer holding its sentence", () => {
    const engine = Engine.load(state("f-named"));
    const doc = withRequirement(engine.save(), "Keep a list of books I have read", "do-data");
    handIn(engine, doc);
    const r = engine.doc.requirements[0]!;
    expect(r.description).toBe("Keep a list of books I have read");
    expect(engine.doc.answers.find((a) => a.id === r.answerIds[0])!.text).toBe("Keep a list of books I have read");
  });

  it("an answer, a component for a requirement with its data, and a page go in", () => {
    const engine = Engine.load(state("f-grocery-done"));
    handIn(engine, withAnswer(engine.save(), "A note"));
    expect(engine.doc.answers.at(-1)!.text).toBe("A note");
    const made = withComponent(engine.save(), "Item count", "r1");
    handIn(engine, made.doc);
    const c = engine.doc.components.find((x) => x.id === made.id)!;
    expect(c.bindings.requirementIds).toEqual(["r1"]);
    expect(c.bindings.dataTypeIds).toEqual(engine.doc.requirements.find((r) => r.id === "r1")!.dataTypeIds);
    const page = withView(engine.save(), "Settings");
    handIn(engine, page.doc);
    expect(engine.doc.views.find((v) => v.id === page.id)!.name).toBe("Settings");
  });
});
