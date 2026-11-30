/**
 * T15's shared question (the user's ruling, `notes/experiment-log.md` entry 28 in
 * appspec-design): when components are formed and two or more of the requirements use the
 * same data type, one card asks whether they share one component or get one each.
 */

import { assert, describe, expect, it } from "vitest";
import { DriverSession } from "../driver/driver";
import type { Card, CardAnswer, ChoiceControl, TilesControl } from "./cards";

function through(answers: unknown[], driver = DriverSession.start()): DriverSession {
  for (const a of answers) {
    const asked = driver.question()?.templateId;
    expect(driver.answer(a), `${asked} takes ${JSON.stringify(a)}`).toEqual({ accepted: true });
  }
  return driver;
}

function cardAfter(driver: DriverSession, sofar: CardAnswer[] = []): Card {
  const step = driver.question()!.run!(sofar);
  if (!("card" in step)) assert.fail(`the run finished: ${JSON.stringify(step.done)}`);
  return step.card;
}

const accept = (driver: DriverSession, cards: CardAnswer[]): void => {
  expect(driver.answerCards(cards)).toEqual({ accepted: true });
};
const choiceOf = (card: Card): ChoiceControl => {
  const c = card.controls.find((x) => x.kind === "choice");
  if (c?.kind !== "choice") assert.fail(`card ${card.step} has no choice`);
  return c;
};
const tilesOf = (card: Card): TilesControl => {
  const c = card.controls.find((x) => x.kind === "tiles");
  if (c?.kind !== "tiles") assert.fail(`card ${card.step} has no tiles`);
  return c;
};
const kind = (componentType: string): CardAnswer => ({ realization: { realization: "componentType", componentType } });

const OPENING = [{ fit: "core" }, { archetype: "do-led", name: "Checklist" }];

/** A write on a data type: a new one for the first answer, the same one after. */
function write(id: string, text: string, description: string, type: { id: string; name: string; isNew: boolean }): unknown[] {
  return [
    { id, text },
    { substrate: "data", actor: "user" },
    { mode: "keep-as-one", requirements: [{}] },
    { description },
    ...(type.isNew
      ? [
          { choice: "new" },
          { several: true },
          { id: type.id, name: type.name },
          { fieldName: "name", required: true, fieldType: "text" },
          { kind: "manual" },
          { fieldName: "done", required: true, fieldType: "yes-no" },
          { done: true },
        ]
      : [{ choice: "existing", dataTypeId: type.id }]),
    { choice: "nothing-else" },
  ];
}

const ITEM = { id: "dt-item", name: "Item", isNew: true };
const SAME_ITEM = { ...ITEM, isNew: false };

/** The user's case: "add an item" and "check an item", both on Item, intake closed. */
function addAndCheck(): DriverSession {
  return through([
    ...OPENING,
    ...write("a1", "Add an item", "add an item", ITEM),
    ...write("a2", "Check an item", "check an item", SAME_ITEM),
    { done: true },
  ]);
}

const pendingT15 = (driver: DriverSession): (string | undefined)[] =>
  driver.state().snapshot.worklist.items.filter((i) => i.templateId === "T15").map((i) => i.target);

describe("T15: requirements on the same data type", () => {
  it("asks once whether they share one component, one each first", () => {
    const driver = addAndCheck();
    expect(driver.question()).toMatchObject({ templateId: "T15", target: "r1" });
    const card = cardAfter(driver);
    expect(card).toMatchObject({
      step: "share",
      title: "Forming components",
      counter: "One or two",
      prompt: "Should “add an item” and “check an item” share one component?",
      explanation: "Both use Item, so they can be one piece or two.",
      place: { beside: "components" },
    });
    expect(choiceOf(card).sections[0]!.options).toEqual([
      { label: "One each", secondLine: "each gets its own piece; they can sit on the same page", value: "each" },
      { label: "One component for both", secondLine: "they show as one piece, and you choose its look once", value: "one" },
    ]);
  });

  it("one component binds both, named from the type; the other's question goes, and T12 asks once", () => {
    const driver = addAndCheck();
    accept(driver, [{ share: "one" }]);
    const doc = driver.state().snapshot.doc;
    expect(doc.components).toHaveLength(1);
    expect(doc.components[0]).toMatchObject({ name: "Item", bindings: { requirementIds: ["r1", "r2"], dataTypeIds: ["dt-item"] } });
    expect(pendingT15(driver)).toEqual([]);
    expect(driver.question()).toMatchObject({ templateId: "T12", target: doc.components[0]!.id });
  });

  it("the shared component can be a checklist that both adds and ticks items", () => {
    const driver = addAndCheck();
    accept(driver, [{ share: "one" }]);
    const tiles = tilesOf(cardAfter(driver)).tiles;
    expect(tiles.find((t) => t.label === "Checklist")).toMatchObject({ secondLine: "rows you tick off" });
    expect(tiles.find((t) => t.label === "Checklist")?.disabled).toBeUndefined();
    accept(driver, [kind("checklist"), { labelField: "name", checkedField: "done" }, { fit: "fits" }]);
    const [c] = driver.state().snapshot.doc.components;
    expect(c).toMatchObject({
      componentType: "checklist",
      componentConfig: { labelField: "name", checkedField: "done" },
      bindings: { requirementIds: ["r1", "r2"] },
    });
  });

  it("one each forms the first alone, as before; the second's question runs silent", () => {
    const driver = addAndCheck();
    accept(driver, [{ share: "each" }]);
    expect(driver.state().snapshot.doc.components.map((c) => [c.name, c.bindings.requirementIds])).toEqual([["Add an item", ["r1"]]]);
    accept(driver, [kind("form"), { fit: "fits" }]);
    expect(driver.question()).toMatchObject({ templateId: "T15", target: "r2" });
    expect(driver.question()!.run!([])).toHaveProperty("done");
    accept(driver, []);
    expect(driver.state().snapshot.doc.components.map((c) => [c.name, c.bindings.requirementIds])).toEqual([
      ["Add an item", ["r1"]],
      ["Check an item", ["r2"]],
    ]);
  });

  it("three on one type: one card names all three", () => {
    const driver = through([
      ...OPENING,
      ...write("a1", "Add an item", "add an item", ITEM),
      ...write("a2", "Check an item", "check an item", SAME_ITEM),
      ...write("a3", "Rename an item", "rename an item", SAME_ITEM),
      { done: true },
    ]);
    const card = cardAfter(driver);
    expect(card).toMatchObject({
      counter: "One or three",
      prompt: "Should “add an item”, “check an item” and “rename an item” share one component?",
      explanation: "All three use Item, so they can be one piece or three.",
    });
    expect(choiceOf(card).sections[0]!.options.map((o) => o.label)).toEqual(["One each", "One component for all three"]);
    accept(driver, [{ share: "one" }]);
    expect(driver.state().snapshot.doc.components.map((c) => c.bindings.requirementIds)).toEqual([["r1", "r2", "r3"]]);
    expect(pendingT15(driver)).toEqual([]);
  });

  it("three on one type, one each: the other two are formed silently", () => {
    const driver = through([
      ...OPENING,
      ...write("a1", "Add an item", "add an item", ITEM),
      ...write("a2", "Check an item", "check an item", SAME_ITEM),
      ...write("a3", "Rename an item", "rename an item", SAME_ITEM),
      { done: true },
    ]);
    accept(driver, [{ share: "each" }]);
    for (let i = 0; i < 10 && driver.question()?.templateId !== undefined && driver.question()?.templateId !== "T20"; i++) {
      const q = driver.question()!;
      if (q.templateId === "T15") {
        expect(q.run!([])).toHaveProperty("done");
        accept(driver, []);
      } else accept(driver, [kind("form"), { fit: "fits" }]);
    }
    expect(driver.state().snapshot.doc.components.map((c) => c.bindings.requirementIds)).toEqual([["r1"], ["r2"], ["r3"]]);
  });

  it("asks nothing when the requirements use different data types", () => {
    const driver = through([
      ...OPENING,
      ...write("a1", "Add an item", "add an item", ITEM),
      ...write("a2", "Add a note", "add a note", { id: "dt-note", name: "Note", isNew: true }),
      { done: true },
    ]);
    expect(driver.question()).toMatchObject({ templateId: "T15", target: "r1" });
    expect(driver.question()!.run!([])).toHaveProperty("done");
  });

  it("a person's input and the read it feeds keep their own card, though a write shares the type", () => {
    const driver = through([
      ...OPENING,
      { id: "a1", text: "Pick a saved recipe and start its timer" },
      { fanOut: ["read", "do-ui"] },
      { mode: "keep-as-one", requirements: [{}, {}] },
      { description: "a saved recipe" },
      { description: "start its timer" },
      { choice: "new" },
      { several: true },
      { id: "dt-recipe", name: "Recipe" },
      { fieldName: "title", required: true, fieldType: "text" },
      { kind: "manual" },
      { done: true },
      { choice: "nothing-else", readFrom: "self" },
      ...write("a2", "Add a recipe", "add a recipe", { id: "dt-recipe", name: "Recipe", isNew: false }),
      { done: true },
    ]);
    expect(cardAfter(driver)).toMatchObject({ step: "one-or-two", prompt: "Is “start its timer” part of “a saved recipe”, or a piece of its own?" });
  });
});
