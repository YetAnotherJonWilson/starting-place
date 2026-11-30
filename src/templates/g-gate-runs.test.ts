/**
 * T19's run (task g-incomplete): the generation gate's card for each kind of item, walked
 * through the real engine from the finished grocery list (`e2e/states/g-finished`), changed
 * through the engine's door to leave one item incomplete, with generation asked for. Each
 * card's words are checked, and the answer it finishes with is accepted by the engine and
 * does what its row says.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { assert, describe, expect, it } from "vitest";
import { handIn, incomplete, remove } from "../engine/door";
import { Engine, type EngineSnapshot } from "../engine/engine";
import type { Card, ChoiceControl } from "./cards";
import type { WorkingAppSpec } from "./support";

const FINISHED = JSON.parse(
  readFileSync(join(import.meta.dirname, "..", "..", "e2e", "states", "g-finished.state.json"), "utf8"),
) as EngineSnapshot;

const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** The finished app, changed by `change`, with generation asked for. */
function gateAfter(change: (engine: Engine) => void): Engine {
  const engine = Engine.load(copy(FINISHED));
  change(engine);
  engine.requestGeneration();
  return engine;
}

/** Hands in the document as `edit` leaves it. */
const edited =
  (edit: (doc: WorkingAppSpec) => void) =>
  (engine: Engine): void => {
    const doc = copy(engine.doc);
    edit(doc);
    handIn(engine, doc);
  };

function gateCard(engine: Engine): Card {
  const q = engine.nextQuestion();
  expect(q?.templateId).toBe("T19");
  const step = q!.run!([]);
  if (!("card" in step)) assert.fail("T19's run finished before its card");
  return step.card;
}

const choiceOf = (card: Card): ChoiceControl => {
  const c = card.controls[0];
  if (c?.kind !== "choice") assert.fail("the gate card has no choice");
  return c;
};
const labels = (card: Card): string[] => choiceOf(card).sections.flatMap((s) => s.options.map((o) => o.label));

/** Picks the row labeled `label` and hands the run's answer to the engine. */
function pick(engine: Engine, label: string): void {
  const card = gateCard(engine);
  const row = choiceOf(card).sections.flatMap((s) => s.options).find((o) => o.label === label);
  if (row === undefined) assert.fail(`no row “${label}” among ${labels(card).join(", ")}`);
  const step = engine.nextQuestion()!.run!([{ choice: row.value }]);
  if (!("done" in step)) assert.fail("the run did not finish after its one card");
  engine.answer(step.done);
}

describe("T19's card, the generation gate", () => {
  it("is not asked for the finished app", () => {
    const engine = gateAfter(() => {});
    expect(engine.nextQuestion()).toBeUndefined();
    expect(incomplete(engine)).toEqual([]);
  });

  describe("a requirement nothing builds", () => {
    const at = () => gateAfter((e) => void remove(e, { kind: "component", id: "c-add" }));

    it("quotes the requirement beside it, with the list's sentence, and build, covered, remove", () => {
      const card = gateCard(at());
      expect(card).toMatchObject({
        step: "gate",
        title: "Before generating",
        counter: "1 left",
        prompt: "Nothing in the app is built for this requirement yet. What should happen?",
        quote: { lead: "the requirement:", text: "add an item to my list" },
        button: "Next",
        place: { beside: "requirements", item: "r1" },
      });
      expect(labels(card)).toEqual(["Build it", "It’s already covered", "Remove it"]);
    });

    it("“It’s already covered” marks it met by the app as a whole, and the app is finished", () => {
      const engine = at();
      pick(engine, "It’s already covered");
      expect(engine.doc.requirements.find((r) => r.id === "r1")?.realization).toBe("implicit");
      expect(engine.nextQuestion()).toBeUndefined();
      expect(incomplete(engine)).toEqual([]);
    });

    it("“Build it” asks how it is built", () => {
      const engine = at();
      pick(engine, "Build it");
      expect(engine.nextQuestion()?.templateId).toBe("T15");
    });

    it("“Remove it” removes the requirement and keeps its answer", () => {
      const engine = at();
      pick(engine, "Remove it");
      expect(engine.doc.requirements.map((r) => r.id)).toEqual(["r2"]);
      expect(engine.doc.answers).toHaveLength(2);
    });
  });

  describe("a component left dangling by a deleted data type", () => {
    // Its requirements' data questions come back first (experiment-log entry 36); skipped,
    // the components stay without data and the gate asks about them.
    const at = () => {
      const engine = gateAfter((e) => void remove(e, { kind: "dataType", id: "dt-item" }));
      while (engine.nextQuestion()?.templateId === "T6") engine.skip();
      return engine;
    };

    it("quotes the component beside its tile, with fix by hand and remove", () => {
      const card = gateCard(at());
      expect(card).toMatchObject({
        prompt: "Its data type was deleted. What should happen?",
        quote: { lead: "the component:", text: "Add-item form" },
        place: { beside: "components", item: "c-add" },
        counter: "2 left",
      });
      expect(labels(card)).toEqual(["Fix it by hand", "Remove it"]);
    });

    it("“Fix it by hand” writes nothing and asks again until it is fixed", () => {
      const engine = at();
      const before = copy(engine.doc);
      pick(engine, "Fix it by hand");
      expect(engine.doc).toEqual(before);
      expect(engine.nextQuestion()?.templateId).toBe("T19");
      expect(engine.pending.some((p) => p.templateId === "T19" && p.target === "c-add") || engine.outstanding?.target === "c-add").toBe(true);
    });

    it("“Remove it” removes the component", () => {
      const engine = at();
      pick(engine, "Remove it");
      expect(engine.doc.components.map((c) => c.id)).toEqual(["c-list"]);
    });
  });

  describe("a data type nothing uses", () => {
    const at = () =>
      gateAfter(edited((doc) => void doc.dataTypes!.push({ id: "dt-note", name: "Note", cardinality: "collection", source: "new", fields: [{ name: "text", type: "text", required: true }] } as never)));

    it("quotes the data type beside its card", () => {
      const card = gateCard(at());
      expect(card).toMatchObject({
        prompt: "Nothing uses this data type now. What should happen?",
        quote: { lead: "the data type:", text: "Note" },
        place: { beside: "data", item: "dt-note" },
      });
      expect(labels(card)).toEqual(["Fix it by hand", "Remove it"]);
    });

    it("“Remove it” removes it, and the app is finished", () => {
      const engine = at();
      pick(engine, "Remove it");
      expect((engine.doc.dataTypes ?? []).map((t) => t.id)).toEqual(["dt-item"]);
      expect(engine.nextQuestion()).toBeUndefined();
    });
  });

  describe("an answer not yet a requirement", () => {
    const at = () =>
      gateAfter((e) => {
        edited((doc) => void doc.answers.push({ id: "a9", text: "Maybe share it with my partner" }))(e);
        expect(e.nextQuestion()?.templateId).toBe("T3");
        e.skip();
      });

    it("quotes the answer beside it, with decide, note and remove", () => {
      const card = gateCard(at());
      expect(card).toMatchObject({
        prompt: "This answer is not yet a requirement. What should happen?",
        quote: { lead: "your answer:", text: "Maybe share it with my partner" },
        place: { beside: "answers", item: "a9" },
      });
      expect(labels(card)).toEqual(["Decide now", "Leave it as a note", "Remove it"]);
    });

    it("“Leave it as a note” keeps it, and the app is finished", () => {
      const engine = at();
      pick(engine, "Leave it as a note");
      expect(engine.doc.answers.map((a) => a.id)).toContain("a9");
      expect(engine.nextQuestion()).toBeUndefined();
    });

    it("“Decide now” asks the answer's questions again", () => {
      const engine = at();
      pick(engine, "Decide now");
      expect(engine.nextQuestion()).toMatchObject({ templateId: "T3", target: "a9" });
    });
  });

  describe("a component on no page", () => {
    it("offers place and remove, and “Remove it” removes it", () => {
      const engine = gateAfter((e) => {
        edited((doc) => void (doc.views[0]!.componentIds = ["c-add"]))(e);
        // The views question comes back for it first; skipped, the gate asks.
        expect(e.nextQuestion()?.templateId).toBe("T20");
        e.skip();
      });
      const card = gateCard(engine);
      expect(card).toMatchObject({
        prompt: "This component is not on any page yet. What should happen?",
        quote: { lead: "the component:", text: "Item list" },
        place: { beside: "components", item: "c-list" },
      });
      expect(labels(card)).toEqual(["Place it on a page", "Remove it"]);
      pick(engine, "Remove it");
      expect(engine.doc.components.map((c) => c.id)).toEqual(["c-add"]);
    });
  });
});
