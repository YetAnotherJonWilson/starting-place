/**
 * The runs of cards of T0 to T6 (`./cards.ts`; `builder/ui-spec.md` § 1 item 15 in
 * appspec-design): each run walked card by card through the headless driver, its cards'
 * words and controls checked against the ruled scenarios, and the answer it finishes with
 * accepted by the engine.
 */

import { assert, describe, expect, it } from "vitest";
import { DriverSession } from "../driver/driver";
import type { AskedQuestion } from "../engine/engine";
import type { Card, CardAnswer, ChoiceControl, RepeatControl } from "./cards";

/** The card a question's run shows after the card answers given. */
function cardAfter(q: AskedQuestion | undefined, sofar: CardAnswer[] = []): Card {
  expect(q?.run, `${q?.templateId} has a run`).toBeDefined();
  const step = q!.run!(sofar);
  if (!("card" in step)) assert.fail(`the run finished after ${sofar.length} card answers`);
  return step.card;
}

function choice(card: Card, index = 0): ChoiceControl {
  const control = card.controls.filter((c) => c.kind === "choice")[index];
  if (control?.kind !== "choice") assert.fail(`card ${card.step} has no choice list`);
  return control;
}

function labels(control: ChoiceControl): string[] {
  return control.sections.flatMap((s) => s.options.map((o) => o.label));
}

function accept(driver: DriverSession, cards: CardAnswer[]): void {
  expect(driver.answerCards(cards)).toEqual({ accepted: true });
}

/** The new type's own questions, which have no cards yet: answered whole. */
const TYPE_ANSWERS = [
  { several: true },
  { id: "dt-item", name: "Grocery item" },
  { fieldName: "name", required: true, fieldType: "text" },
  { kind: "manual" },
  { done: true },
];

/** A read worded and at its first T6. */
function atReadAttach(): DriverSession {
  const driver = sorted("See what's still left to buy", [{ saved: "yes" }, { who: "app" }]);
  accept(driver, [{ mode: "one" }]);
  accept(driver, [{ description: "what's still left to buy" }]);
  return driver;
}

/** A session through the opening two questions, answered card by card. */
function opened(archetype = "do-led"): DriverSession {
  const driver = DriverSession.start();
  accept(driver, [{ fit: "core" }]);
  accept(driver, [{ name: "Grocery list", description: "", archetype }]);
  return driver;
}

/** A session through a first answer and its sorting, with the answer's text. */
function sorted(text: string, sort: CardAnswer[]): DriverSession {
  const driver = opened();
  accept(driver, [{ text }]);
  accept(driver, sort);
  return driver;
}

describe("T0 and T1: the two opening cards, centered (scenario F)", () => {
  it("T0 is one centered card with the four choices; its pick is the answer", () => {
    const driver = DriverSession.start();
    const q = driver.question()!;
    const card = cardAfter(q);
    expect(card).toMatchObject({ title: "Before your first app", prompt: q.prompt, place: { centered: true } });
    expect(labels(choice(card))).toEqual(q.choices!.map((c) => c.label));
    expect(q.run!([{ fit: "a-small-feature" }])).toEqual({ done: { fit: "a-small-feature" } });
    accept(driver, [{ fit: "core" }]);
  });

  it("T1 asks the name, the optional line and the kind; an empty line gives no description", () => {
    const driver = DriverSession.start();
    accept(driver, [{ fit: "core" }]);
    const q = driver.question()!;
    const card = cardAfter(q);
    expect(card.button).toBe("Open the workspace");
    expect(card.controls.map((c) => (c.kind === "line" ? `${c.label}${c.required ? "" : " (may be empty)"}` : c.kind))).toEqual([
      "Name",
      "One line about it (optional) (may be empty)",
      "choice",
    ]);
    expect(choice(card).label).toBe("Kind");
    expect(q.run!([{ name: "Groceries", description: "  ", archetype: "mixed" }])).toEqual({
      done: { archetype: "mixed", name: "Groceries" },
    });
    accept(driver, [{ name: "Groceries", description: "A list I tick off in the shop", archetype: "do-led" }]);
    expect(driver.state().snapshot.doc.app).toEqual({ name: "Groceries", description: "A list I tick off in the shop" });
  });
});

describe("T2: the sentence box, and the re-offer's way out", () => {
  it("the first asking is a box named by the question, beside Answers, with no way out", () => {
    const driver = opened();
    const q = driver.question()!;
    const card = cardAfter(q);
    expect(card.place).toEqual({ beside: "answers" });
    expect(card.controls).toEqual([{ kind: "box", key: "text", label: q.prompt }]);
    accept(driver, [{ text: "Tick things off as I go round the shop" }]);
  });

  it("the re-offer adds “That's everything”, whose value ends intake", () => {
    const driver = sorted("Make it look nice", [{ saved: "none" }]);
    const q = driver.question()!;
    expect(q.templateId).toBe("T2");
    const card = cardAfter(q);
    expect(card.controls[1]).toEqual({ kind: "way-out", label: "That's everything", value: { done: true } });
    accept(driver, [{ done: true }]);
    expect(driver.question()).toBeUndefined();
  });
});

describe("T3: two cards about the answer (scenario H)", () => {
  const text = "Tick things off as I go round the shop";

  it("card 1 quotes the answer, counts 1 of 2, and lists the two ways out under “Or”", () => {
    const driver = opened();
    accept(driver, [{ text }]);
    const q = driver.question()!;
    const card = cardAfter(q);
    expect(card).toMatchObject({ title: "About this answer", counter: "1 of 2", quote: { lead: "your answer:", text } });
    expect(card.place).toEqual({ beside: "answers", item: q.target });
    const [main, or] = choice(card).sections;
    expect(main!.options.map((o) => o.label)).toEqual(["Yes, it involves saved information", "No, nothing is saved"]);
    expect(or!.header).toBe("Or");
    expect(or!.options.every((o) => o.wayOut === true)).toBe(true);
  });

  it("card 2's second lines follow card 1's answer", () => {
    const driver = opened();
    accept(driver, [{ text }]);
    const q = driver.question()!;
    const lines = (saved: string) => choice(cardAfter(q, [{ saved }])).sections[0]!.options.map((o) => o.secondLine);
    expect(cardAfter(q, [{ saved: "yes" }]).counter).toBe("2 of 2");
    expect(lines("yes")).toEqual(["Like adding an item or booking a time.", "Like a list of items or a profile."]);
    expect(lines("no")).toEqual(["Like starting a timer or switching a setting.", "Like a heading or instructions."]);
  });

  it("each way through gives an answer the engine takes", () => {
    const ways: [CardAnswer[], unknown][] = [
      [[{ saved: "yes" }, { who: "user" }], { substrate: "data", actor: "user" }],
      [[{ saved: "yes" }, { who: "app" }], { substrate: "data", actor: "app" }],
      [[{ saved: "no" }, { who: "user" }], { substrate: "non-data", actor: "user" }],
      [[{ saved: "no" }, { who: "app" }], { substrate: "non-data", actor: "app" }],
      [[{ saved: "both" }], { fanOut: ["read", "do-ui"] }],
      [[{ saved: "none" }], { answerZero: true }],
    ];
    for (const [cards, payload] of ways) {
      const driver = opened();
      accept(driver, [{ text }]);
      const q = driver.question()!;
      let step = q.run!([]);
      for (let i = 0; i <= cards.length && "card" in step; i++) step = q.run!(cards.slice(0, i + 1));
      expect(step).toEqual({ done: payload });
      accept(driver, cards);
    }
  });
});

describe("T3.5: one requirement or several, and the pieces card (scenario I)", () => {
  const text = "Add things to my list, and clear the ticked ones at the end";

  it("One keeps the answer whole: one requirement, worded next by T4", () => {
    const driver = sorted(text, [{ saved: "yes" }, { who: "user" }]);
    const q = driver.question()!;
    const card = cardAfter(q);
    expect(card).toMatchObject({ title: "From this answer", counter: "Requirements", prompt: "Is this one requirement, or several?" });
    expect(labels(choice(card))).toEqual(["One requirement", "Several requirements"]);
    accept(driver, [{ mode: "one" }]);
    const doc = driver.state().snapshot.doc;
    expect(doc.requirements.map((r) => [r.type, r.description])).toEqual([["do-data", text]]);
    expect(driver.question()?.templateId).toBe("T4");
  });

  it("after Both, One reads “Keep it as the two” and makes the read and the screen action", () => {
    const driver = sorted(text, [{ saved: "both" }]);
    const q = driver.question()!;
    expect(labels(choice(cardAfter(q)))[0]).toBe("Keep it as the two");
    accept(driver, [{ mode: "one" }]);
    expect(driver.state().snapshot.doc.requirements.map((r) => r.type)).toEqual(["read", "do-ui"]);
  });

  it("the pieces card: the box pre-filled with the sentence, the kind set to the answer's sort, “No more pieces” waiting on two pieces", () => {
    const driver = sorted(text, [{ saved: "yes" }, { who: "user" }]);
    const card = cardAfter(driver.question()!, [{ mode: "several" }]);
    expect(card).toMatchObject({ counter: "Pieces", prompt: "Name each piece of your answer.", quote: { text } });
    const repeat = card.controls[0] as RepeatControl;
    expect(repeat.kind).toBe("repeat");
    expect(repeat.done).toEqual({ label: "No more pieces", hint: "two pieces at least, one of them new", min: 2, minOf: { row: "new", min: 1 } });
    // No requirement exists yet, so there is nothing to pick.
    expect(repeat.rows.map((r) => r.header)).toEqual(["Add a piece"]);
    const [box, kind] = repeat.rows[0]!.fields;
    expect(box).toMatchObject({ kind: "box", prefill: text });
    expect(kind).toMatchObject({
      kind: "select",
      options: [
        { value: "do-data", label: "the person does it" },
        { value: "read", label: "the app shows it" },
      ],
      start: { first: "do-data", later: "do-data" },
    });
  });

  it("after Both, a piece's kind reads as saved information or on the screen, the first on the read", () => {
    const driver = sorted(text, [{ saved: "both" }]);
    const repeat = cardAfter(driver.question()!, [{ mode: "several" }]).controls[0] as RepeatControl;
    expect(repeat.rows[0]!.fields[1]).toMatchObject({
      options: [
        { value: "read", label: "it shows saved information" },
        { value: "do-ui", label: "the person uses it on the screen" },
      ],
      start: { first: "read", later: "do-ui" },
    });
  });

  it("Several names each piece; the pieces skip T4 and T5", () => {
    const driver = sorted(text, [{ saved: "yes" }, { who: "user" }]);
    accept(driver, [
      { mode: "several" },
      {
        pieces: [
          { entry: "new", description: "add things to my list", type: "do-data" },
          { entry: "new", description: "clear the ticked items", type: "do-data" },
        ],
      },
    ]);
    const doc = driver.state().snapshot.doc;
    expect(doc.requirements.map((r) => r.description)).toEqual(["add things to my list", "clear the ticked items"]);
    const q = driver.question()!;
    expect(`${q.templateId}:${q.target}`).toBe(`T6:${doc.requirements[0]!.id}`);
  });

  it("a piece already in Requirements is picked from them and links the answer to it", () => {
    const driver = atReadAttach();
    accept(driver, [{ pick: { choice: "new" } }]);
    for (const answer of TYPE_ANSWERS) expect(driver.answer(answer)).toEqual({ accepted: true });
    accept(driver, [{ pick: { choice: "nothing-else" } }, { from: "self" }]);
    accept(driver, [{ text }]);
    accept(driver, [{ saved: "yes" }, { who: "user" }]);
    const repeat = cardAfter(driver.question()!, [{ mode: "several" }]).controls[0] as RepeatControl;
    const made = driver.state().snapshot.doc.requirements[0]!;
    expect(repeat.rows[1]).toMatchObject({
      id: "existing",
      header: "Or it is already in Requirements",
      itemNote: "already in Requirements",
      fields: [{ kind: "select", key: "requirementId", placeholder: "pick a requirement…", options: [{ value: made.id, label: made.description }] }],
    });
    accept(driver, [
      { mode: "several" },
      { pieces: [{ entry: "new", description: "clear the ticked items", type: "do-data" }, { entry: "existing", requirementId: made.id }] },
    ]);
    const doc = driver.state().snapshot.doc;
    expect(doc.requirements.find((r) => r.id === made.id)!.answerIds).toEqual([doc.answers[0]!.id, doc.answers[1]!.id]);
  });

  it("the engine refuses a break-down with fewer than two pieces, or with none new, and writes nothing", () => {
    const driver = sorted(text, [{ saved: "yes" }, { who: "user" }]);
    const before = driver.state().snapshot.doc;
    for (const answer of [
      { mode: "break-down", requirements: [{ type: "do-data", description: "add things" }] },
      { mode: "break-down", requirements: [] },
    ]) {
      const result = driver.answer(answer);
      expect(result).toEqual({
        accepted: false,
        problems: [{ where: "answer", path: ["requirements"], sentence: "A broken-down answer needs two pieces at least, one of them new." }],
      });
      expect(driver.state().snapshot.doc).toEqual(before);
    }
  });
});

describe("T4 and T5: wording a requirement kept as one (scenarios D and J)", () => {
  it("T4 quotes the answer above a box pre-filled with it, beside the requirement", () => {
    const text = "I want to keep a grocery list I can add things to and tick off";
    const driver = sorted(text, [{ saved: "yes" }, { who: "user" }]);
    accept(driver, [{ mode: "one" }]);
    const q = driver.question()!;
    const card = cardAfter(q);
    expect(card).toMatchObject({
      prompt: "Trim this down to the action and what it acts on.",
      quote: { lead: "from your answer:", text },
      controls: [{ kind: "box", key: "description", prefill: text }],
      place: { beside: "requirements", item: q.target },
    });
    accept(driver, [{ description: "add things to a grocery list" }]);
    expect(driver.state().snapshot.doc.requirements[0]!.description).toBe("add things to a grocery list");
  });

  it("T5's explanation differs for saved information and for nothing saved", () => {
    const why = (sort: CardAnswer[]): string | undefined => {
      const driver = sorted("Explain how ticking off works", sort);
      accept(driver, [{ mode: "one" }]);
      const card = cardAfter(driver.question()!);
      expect(card.prompt).toBe("What does the app show? Keep just those words.");
      accept(driver, [{ description: "how ticking off works" }]);
      return card.explanation;
    };
    expect(why([{ saved: "yes" }, { who: "app" }])).toMatch(/The next question picks the saved information it shows\.$/);
    expect(why([{ saved: "no" }, { who: "app" }])).toMatch(/those are written when it is placed on a screen\.$/);
  });
});

describe("T6: attaching saved information (scenario K) and whose records (scenario A, step 1)", () => {
  it("with no data type yet, the card offers “Something new” and the network search with no header, and not skip", () => {
    const driver = atReadAttach();
    const q = driver.question()!;
    const card = cardAfter(q);
    expect(card).toMatchObject({
      title: "Attaching saved information",
      counter: "Saved information",
      prompt: "What saved information does “what's still left to buy” involve?",
      place: { beside: "requirements", item: q.target },
    });
    expect(choice(card).sections).toEqual([
      {
        options: [
          { label: "Something new", secondLine: "you describe it, field by field", value: { choice: "new" } },
          {
            label: "Something already out on the network",
            secondLine: "find a published kind and use it",
            value: { choice: "already-on-network" },
          },
        ],
      },
    ]);
    expect(q.choices!.map((c) => c.label)).not.toContain("skip for now");
  });

  /** A read with Grocery item already attached, through the engine's own answers past T7. */
  function reoffered(): DriverSession {
    const driver = atReadAttach();
    accept(driver, [{ pick: { choice: "new" } }]);
    for (const answer of TYPE_ANSWERS) expect(driver.answer(answer)).toEqual({ accepted: true });
    return driver;
  }

  it("asked again: “Nothing else” leads, naming what is attached, and the attached type is greyed", () => {
    const driver = reoffered();
    const q = driver.question()!;
    expect(q.templateId).toBe("T6");
    const card = cardAfter(q);
    expect(card.prompt).toBe("Does “what's still left to buy” involve any other saved information?");
    const sections = choice(card).sections;
    expect(sections[0]).toEqual({
      options: [{ label: "Nothing else", secondLine: "just Grocery item", value: { choice: "nothing-else" }, wayOut: true }],
    });
    expect(sections[1]).toEqual({
      header: "Already in this app",
      options: [{ label: "Grocery item", secondLine: "already attached", value: null, disabled: true }],
    });
    expect(sections[2]!.header).toBe("Or");
    // The engine does not offer the attached type either.
    expect(q.choices!.map((c) => c.value)).not.toContainEqual({ choice: "existing", dataTypeId: "dt-item" });
  });

  it("“Nothing else” on a read asks whose records it shows; the answer carries it", () => {
    const driver = reoffered();
    const q = driver.question()!;
    const card = cardAfter(q, [{ pick: { choice: "nothing-else" } }]);
    expect(card).toMatchObject({ counter: "Whose records", prompt: "Whose records does “what's still left to buy” show?" });
    expect(labels(choice(card))).toEqual([
      "Just this person’s own",
      "A set of people you can list",
      "Everyone on the network",
      "Something worked out from other data",
    ]);
    expect(q.run!([{ pick: { choice: "nothing-else" } }, { from: "self" }])).toEqual({
      done: { choice: "nothing-else", readFrom: "self" },
    });
    accept(driver, [{ pick: { choice: "nothing-else" } }, { from: "self" }]);
  });

  it("“Nothing else” on something the person does ends the question on the first card", () => {
    const driver = sorted("Add things to my list", [{ saved: "yes" }, { who: "user" }]);
    accept(driver, [{ mode: "one" }]);
    accept(driver, [{ description: "add things to my list" }]);
    accept(driver, [{ pick: { choice: "new" } }]);
    for (const answer of TYPE_ANSWERS) expect(driver.answer(answer)).toEqual({ accepted: true });
    const q = driver.question()!;
    expect(q.run!([{ pick: { choice: "nothing-else" } }])).toEqual({ done: { choice: "nothing-else" } });
    accept(driver, [{ pick: { choice: "nothing-else" } }]);
  });

  it("an existing type not yet attached is offered with its kind and field count", () => {
    const driver = reoffered();
    accept(driver, [{ pick: { choice: "nothing-else" } }, { from: "self" }]);
    // The next answer's read meets Grocery item, not attached to it.
    accept(driver, [{ text: "See the items I bought last week" }]);
    accept(driver, [{ saved: "yes" }, { who: "app" }]);
    accept(driver, [{ mode: "one" }]);
    accept(driver, [{ description: "the items I bought last week" }]);
    const card = cardAfter(driver.question()!);
    expect(choice(card).sections[0]).toEqual({
      header: "Already in this app",
      options: [{ label: "Grocery item", secondLine: "record · 2 fields", value: { choice: "existing", dataTypeId: "dt-item" } }],
    });
    accept(driver, [{ pick: { choice: "existing", dataTypeId: "dt-item" } }]);
  });
});
