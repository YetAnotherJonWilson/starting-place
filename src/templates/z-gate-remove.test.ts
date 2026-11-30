/**
 * T19's "Remove it" goes through the engine's own deletion (`deleteItem`, the door's
 * `remove`): the document it leaves, and the questions it forgets, are the same as a
 * deletion from the map's ×, apart from T19's own mark for the item.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { assert, describe, expect, it } from "vitest";
import { handIn, remove, type ItemRef } from "../engine/door";
import { Engine, type EngineSnapshot } from "../engine/engine";
import type { ChoiceControl } from "./cards";
import type { WorkingAppSpec } from "./support";

const FINISHED = JSON.parse(
  readFileSync(join(import.meta.dirname, "..", "..", "e2e", "states", "g-finished.state.json"), "utf8"),
) as EngineSnapshot;
const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

function pickRemove(engine: Engine): void {
  const q = engine.nextQuestion();
  expect(q?.templateId).toBe("T19");
  const step = q!.run!([]);
  if (!("card" in step)) assert.fail("no gate card");
  const choice = step.card.controls[0] as ChoiceControl;
  const row = choice.sections.flatMap((s) => s.options).find((o) => o.label === "Remove it");
  if (row === undefined) assert.fail("no “Remove it” row");
  const done = q!.run!([{ choice: row.value }]);
  if (!("done" in done)) assert.fail("the run did not finish");
  engine.answer(done.done);
}

/** The asked ledger without T19's marks (the gate marks the item it asked about). */
const askedBesidesGate = (e: Engine): string[] => [...e.session.asked].filter((k) => !k.startsWith("T19:")).sort();

/** The same start twice: one removes the item through T19, the other through the door. */
function both(setup: (e: Engine) => void, item: ItemRef): { gate: Engine; door: Engine } {
  const gate = Engine.load(copy(FINISHED));
  setup(gate);
  gate.requestGeneration();
  const door = Engine.load(gate.save());
  pickRemove(gate);
  remove(door, item);
  return { gate, door };
}

describe("T19's “Remove it” is the engine's deletion", () => {
  it("a requirement nothing builds: same document; its answer's classification is forgotten, so the answer is asked about again", () => {
    const { gate, door } = both((e) => void remove(e, { kind: "component", id: "c-add" }), { kind: "requirement", id: "r1" });
    expect(gate.doc).toEqual(door.doc);
    expect(askedBesidesGate(gate)).toEqual(askedBesidesGate(door));
    expect(gate.doc.requirements.map((r) => r.id)).toEqual(["r2"]);
    expect(gate.doc.answers.map((a) => a.id)).toEqual(["a1", "a2"]);
    expect(gate.session.asked.has("T3:a1")).toBe(false);
    expect(askedBesidesGate(gate).some((k) => k.endsWith(":r1"))).toBe(false);
    expect(gate.nextQuestion()).toMatchObject({ templateId: "T3", target: "a1" });
  });

  it("a component on no page: same document, and its questions go with it", () => {
    const setup = (e: Engine): void => {
      const doc = copy(e.doc) as WorkingAppSpec;
      doc.views[0]!.componentIds = ["c-add"];
      handIn(e, doc);
      expect(e.nextQuestion()?.templateId).toBe("T20");
      e.skip();
    };
    const { gate, door } = both(setup, { kind: "component", id: "c-list" });
    expect(gate.doc).toEqual(door.doc);
    expect(askedBesidesGate(gate)).toEqual(askedBesidesGate(door));
    expect(gate.doc.components.map((c) => c.id)).toEqual(["c-add"]);
    expect([...gate.session.asked].some((k) => k.endsWith(":c-list") && !k.startsWith("T19:"))).toBe(false);
  });
});
