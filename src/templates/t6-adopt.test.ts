/**
 * T6's "Something already out on the network" (`./t6-adopt-cards.ts`; scenario C of
 * `mockups/ui-09-question-cards.html`, in appspec-design): the search card, the preview with
 * its proposed name, and the answer the engine takes.
 */

import { assert, describe, expect, it } from "vitest";
import { DriverSession } from "../driver/driver";
import type { Card, CardAnswer, CardValue, FoundType, TableControl } from "./cards";

function accept(driver: DriverSession, cards: CardAnswer[]): void {
  expect(driver.answerCards(cards)).toEqual({ accepted: true });
}

/** A read worded and at its first T6. */
function atAttach(): DriverSession {
  const driver = DriverSession.start();
  accept(driver, [{ fit: "core" }]);
  accept(driver, [{ name: "Recipe box", description: "", archetype: "do-led" }]);
  accept(driver, [{ text: "See my saved recipes" }]);
  accept(driver, [{ saved: "yes" }, { who: "app" }]);
  accept(driver, [{ mode: "one" }]);
  accept(driver, [{ description: "my saved recipes" }]);
  expect(driver.question()?.templateId).toBe("T6");
  return driver;
}

/** What the search card gives for at.functions.recipe, as the UI builds it from the recorded responses. */
const FOUND: FoundType = {
  nsid: "at.functions.recipe",
  description: "A recipe — invented on the spot to prove AT Search can index a lexicon it has never seen.",
  cardinality: "collection",
  fields: [
    { name: "createdAt", required: false, type: "date" },
    { name: "sourceUrl", required: false, type: "text" },
    { name: "steps", required: true, type: "text" },
    { name: "title", required: true, type: "text" },
    { name: "ingredients", required: false, lexiconType: "array of string" },
  ],
};
const PICK: CardAnswer = { pick: { choice: "already-on-network" } };
const FOUND_ANSWER: CardAnswer = { found: FOUND as unknown as CardValue };

function cardAfter(driver: DriverSession, sofar: CardAnswer[]): Card {
  const step = driver.question()!.run!(sofar);
  if (!("card" in step)) assert.fail(`the run finished after ${sofar.length} card answers`);
  return step.card;
}

describe("T6: adopting a type already out on the network (scenario C)", () => {
  it("the first card offers it last, with its second line", () => {
    const card = cardAfter(atAttach(), []);
    const rows = card.controls[0]!.kind === "choice" ? card.controls[0]!.sections.flatMap((s) => s.options) : [];
    expect(rows.at(-1)).toEqual({
      label: "Something already out on the network",
      secondLine: "find a published kind and use it",
      value: { choice: "already-on-network" },
    });
  });

  it("picking it opens the wide search card beside Data, whose results the UI fetches", () => {
    const card = cardAfter(atAttach(), [PICK]);
    expect(card).toMatchObject({
      step: "find-published",
      title: "Attaching saved information",
      counter: "Find it · 2 of 3",
      prompt: "Find the published type.",
      place: { beside: "data" },
      wide: true,
      button: "Next",
    });
    expect(card.controls).toHaveLength(1);
    expect(card.controls[0]).toMatchObject({ kind: "search", key: "found", source: "published-types" });
  });

  it("the chosen type's fields show with the proposed name, then the answer carries the name and address", () => {
    const driver = atAttach();
    const card = cardAfter(driver, [PICK, FOUND_ANSWER]);
    expect(card).toMatchObject({
      step: "adopt-published",
      counter: "Adopt it · 3 of 3",
      prompt: "at.functions.recipe — a recipe — invented on the spot to prove AT Search can index a lexicon it has never seen.",
      button: "Adopt this type",
      place: { beside: "data" },
      wide: true,
    });
    const table = card.controls[0] as TableControl;
    expect(table.heading).toEqual({ text: "at.functions.recipe", line: "many records per person" });
    expect(table.rows).toEqual([
      ["createdAt", "date", "optional"],
      ["sourceUrl", "text", "optional"],
      ["steps", "text", "required"],
      ["title", "text", "required"],
      ["ingredients", "not usable here (array of string)", "optional"],
    ]);
    expect(card.controls[1]).toEqual({ kind: "line", key: "name", label: "Its name in this app", required: true, prefill: "recipe" });

    const cards = [PICK, FOUND_ANSWER, { name: "recipe" }];
    // The definition as fetched rides along for T12's field pick: the fields a wizard kind holds.
    const published = {
      cardinality: "collection",
      fields: [
        { name: "createdAt", type: "date", required: false },
        { name: "sourceUrl", type: "text", required: false },
        { name: "steps", type: "text", required: true },
        { name: "title", type: "text", required: true },
      ],
    };
    expect(driver.question()!.run!(cards)).toEqual({ done: { choice: "already-on-network", name: "recipe", nsid: "at.functions.recipe", published } });
    accept(driver, cards);
    const doc = driver.state().snapshot.doc;
    const adopted = doc.dataTypes!.find((t) => t.lexicon?.nsid === "at.functions.recipe");
    expect(adopted).toMatchObject({ name: "recipe", source: "existing-lexicon", fields: [] });
    expect(doc.requirements[0]!.dataTypeIds).toEqual([adopted!.id]);
    expect(driver.state().snapshot.session.publishedTypes).toEqual([[adopted!.id, published]]);
    // The attach loop asks again.
    expect(driver.question()?.templateId).toBe("T6");
  });

  it("when a type already has the last segment's name, the proposal is the last two segments as words", () => {
    const driver = atAttach();
    accept(driver, [PICK, FOUND_ANSWER, { name: "recipe" }]);
    const other: FoundType = { ...FOUND, nsid: "com.chive.recipe", fields: [] };
    const card = cardAfter(driver, [PICK, { found: other as unknown as CardValue }]);
    expect(card.controls[1]).toMatchObject({ kind: "line", prefill: "chive recipe" });
    expect(card.explanation).toMatch(/shows a chive recipe you pick/);
  });

  it("the same published type adopted again is refused, naming the type that has it", () => {
    const driver = atAttach();
    accept(driver, [PICK, FOUND_ANSWER, { name: "recipe" }]);
    const result = driver.answerCards([PICK, FOUND_ANSWER, { name: "another recipe" }]);
    expect(JSON.stringify(result)).toContain("This app already uses that data type, as “recipe”.");
  });
});
