/**
 * The runs of cards of the two questions that declare a read (`./read-cards.ts`): T13, a
 * set of people, and T16, a read from the network or worked out from other data, with its
 * existing-read and revisit arms. Each run is walked card by card through the headless
 * driver, and the answer it finishes with is accepted by the engine.
 */

import { assert, describe, expect, it } from "vitest";
import { DriverSession } from "../driver/driver";
import type { AskedQuestion } from "../engine/engine";
import type { Card, CardAnswer, ChoiceControl, FormControl } from "./cards";

function accept(driver: DriverSession, cards: CardAnswer[]): void {
  expect(driver.answerCards(cards)).toEqual({ accepted: true });
}

function whole(driver: DriverSession, answer: unknown): void {
  expect(driver.answer(answer)).toEqual({ accepted: true });
}

function cardAfter(q: AskedQuestion | undefined, sofar: CardAnswer[] = []): Card {
  expect(q?.run, `${q?.templateId} has a run`).toBeDefined();
  const step = q!.run!(sofar);
  if (!("card" in step)) assert.fail(`the run finished after ${sofar.length} card answers`);
  return step.card;
}

function choice(card: Card): ChoiceControl {
  const control = card.controls.find((c) => c.kind === "choice");
  if (control?.kind !== "choice") assert.fail(`card ${card.step} has no choice list`);
  return control;
}

function form(card: Card): FormControl {
  const control = card.controls.find((c) => c.kind === "form");
  if (control?.kind !== "form") assert.fail(`card ${card.step} has no form`);
  return control;
}

function labels(card: Card): string[] {
  return choice(card).sections.flatMap((s) => s.options.map((o) => o.label));
}

/** The steps a run shows for these card answers, then its finished answer. */
function walk(q: AskedQuestion, cards: CardAnswer[]): { steps: string[]; done: unknown } {
  const steps: string[] = [];
  for (let i = 0; i <= cards.length; i++) {
    const step = q.run!(cards.slice(0, i));
    if ("done" in step) {
      expect(i, "every card answer used").toBe(cards.length);
      return { steps, done: step.done };
    }
    // No card shows the template's own draft words or a placeholder.
    expect(step.card.prompt).not.toBe(q.prompt);
    expect(step.card.prompt).not.toMatch(/<[^>]+>/);
    steps.push(step.card.step);
  }
  assert.fail(`the run asks for another card after ${cards.length} answers`);
}

/** A read requirement with one type, Grocery item (name, added), at its whose-records card. */
function groceryRead(text = "See what others nearby are adding"): DriverSession {
  const driver = DriverSession.start();
  accept(driver, [{ fit: "core" }]);
  accept(driver, [{ name: "Grocery list", description: "", archetype: "do-led" }]);
  accept(driver, [{ text }]);
  accept(driver, [{ saved: "yes" }, { who: "app" }]);
  accept(driver, [{ mode: "one" }]);
  accept(driver, [{ description: "what others nearby are adding" }]);
  accept(driver, [{ pick: { choice: "new" } }]);
  for (const a of [
    { several: true },
    { id: "dt-item", name: "Grocery item" },
    { fieldName: "name", required: true, fieldType: "text" },
    { kind: "manual" },
    { fieldName: "added", required: true, fieldType: "date" },
    { done: true },
  ]) {
    whole(driver, a);
  }
  return driver;
}

/**
 * A board of requests, its read's attach loop making Request (title, kind, and links
 * mergedFrom and mergedInto to other requests, beside the createdAt every new type has), Support (pointing at a request) and the
 * reader's one Settings (defaultKind), then whose records: everyone on the network.
 */
function board(): DriverSession {
  const driver = DriverSession.start();
  accept(driver, [{ fit: "core" }]);
  accept(driver, [{ name: "Demand board", description: "", archetype: "do-led" }]);
  accept(driver, [{ text: "See the open requests on the board" }]);
  accept(driver, [{ saved: "yes" }, { who: "app" }]);
  accept(driver, [{ mode: "one" }]);
  accept(driver, [{ description: "the open requests on the board" }]);
  const answers = [
    [{ pick: { choice: "new" } }],
    { several: true },
    { id: "dt-request", name: "Request" },
    { fieldName: "title", required: true, fieldType: "text" },
    { kind: "manual" },
    { fieldName: "kind", required: true, fieldType: "enum" },
    { values: ["performer", "app"] },
    { fieldName: "mergedFrom", required: false, fieldType: "list-of-reference", refTarget: "dt-request" },
    { fieldName: "mergedInto", required: false, fieldType: "reference", refTarget: "dt-request" },
    { done: true },
    [{ pick: { choice: "new" } }],
    { several: true },
    { id: "dt-support", name: "Support" },
    { fieldName: "request", required: true, fieldType: "reference", refTarget: "dt-request" },
    { kind: "manual" },
    { done: true },
    [{ pick: { choice: "new" } }],
    { several: false },
    { id: "dt-settings", name: "Settings" },
    { fieldName: "defaultKind", required: false, fieldType: "enum" },
    { kind: "manual" },
    { values: ["performer", "app"] },
    { done: true },
    [{ pick: { choice: "nothing-else" } }, { from: "network" }],
  ];
  for (const a of answers) {
    if (Array.isArray(a)) accept(driver, a as CardAnswer[]);
    else whole(driver, a);
  }
  return driver;
}

describe("T16: a read from the network (scenario A, steps 2 to 6)", () => {
  it("asks who answers, what it returns, its inputs, its sort and its name, beside Data; the engine takes the answer", () => {
    const driver = groceryRead();
    accept(driver, [{ pick: { choice: "nothing-else" } }, { from: "network" }]);
    const q = driver.question()!;
    expect(q.templateId).toBe("T16");
    const who = cardAfter(q);
    expect(who).toMatchObject({ title: "Declaring the read", counter: "Who answers", prompt: "Who answers this read?", place: { beside: "data" } });
    expect(labels(who)).toEqual(["This app’s own service", "An outside service", "An existing read"]);
    // With no read declared yet, the existing read is greyed.
    expect(choice(who).sections[0]!.options[2]).toMatchObject({ secondLine: "none declared yet", disabled: true });
    const returns = cardAfter(q, [{ who: "declared" }]);
    expect(returns).toMatchObject({ counter: "What it returns", prompt: "What does it return?" });
    expect(labels(returns)).toEqual(["A list of Grocery item", "One Grocery item"]);
    const sort = cardAfter(q, [{ who: "declared" }, { returns: { dataTypeId: "dt-item", list: true } }, { inputs: [] }]);
    expect(sort).toMatchObject({ counter: "Sort", prompt: "How should the rows be sorted?" });
    expect(form(sort).fields.map((f) => f.label)).toEqual(["Sort by", "Which way"]);

    const cards: CardAnswer[] = [
      { who: "declared" },
      { returns: { dataTypeId: "dt-item", list: true } },
      { inputs: [] },
      { sort: { field: "added", direction: "desc" } },
      { name: "Items nearby", description: "what others nearby are adding" },
    ];
    const { steps, done } = walk(q, cards);
    expect(steps).toEqual(["who", "returns", "inputs", "sort", "name"]);
    expect(done).toEqual({
      name: "Items nearby",
      description: "what others nearby are adding",
      returns: { dataTypeId: "dt-item", list: true },
      orderBy: { field: "added", direction: "desc" },
      answeredBy: { contract: "declared" },
    });
    accept(driver, cards);
    const doc = driver.state().snapshot.doc;
    expect(doc.reads).toEqual([
      {
        id: "read1",
        name: "Items nearby",
        description: "what others nearby are adding",
        returns: { dataTypeId: "dt-item", list: true },
        orderBy: { field: "added", direction: "desc" },
        from: "network",
        answeredBy: { contract: "declared" },
      },
    ]);
    expect(doc.requirements[0]!.readIds).toEqual(["read1"]);
  });

  it("an outside service asks its DID and method; “No sort” leaves the sort out", () => {
    const driver = groceryRead();
    accept(driver, [{ pick: { choice: "nothing-else" } }, { from: "network" }]);
    const q = driver.question()!;
    const service = cardAfter(q, [{ who: "external" }]);
    expect(service.controls.map((c) => (c.kind === "line" ? c.label : c.kind))).toEqual(["The service’s DID", "The method"]);
    const cards: CardAnswer[] = [
      { who: "external" },
      { servedBy: "did:web:api.bsky.app", method: "app.bsky.feed.getTimeline" },
      { returns: { dataTypeId: "dt-item", list: true } },
      { inputs: [] },
      { sort: null },
      { name: "", description: "what others nearby are adding" },
    ];
    const { steps, done } = walk(q, cards);
    // An outside service's read takes no scope or follow: the service answers its own way.
    expect(steps).toEqual(["who", "service", "returns", "inputs", "sort", "name"]);
    expect(done).toMatchObject({ answeredBy: { contract: "external", servedBy: "did:web:api.bsky.app", method: "app.bsky.feed.getTimeline" } });
    expect(done).not.toHaveProperty("orderBy");
    expect(done).not.toHaveProperty("name");
    accept(driver, cards);
  });

  it("several kinds as one list, an input that starts from a saved setting, the counts, the scope and the follow", () => {
    const driver = board();
    const q = driver.question()!;
    expect(q.templateId).toBe("T16");
    const inputs = cardAfter(q, [{ who: "declared" }, { returns: { dataTypeId: "dt-request", list: true } }]);
    const fields = form(inputs).fields;
    expect(fields.map((f) => f.label)).toEqual(["Name", "What it is", "Its values, separated by commas", "Where its value starts"]);
    const starts = fields[3]!;
    if (starts.kind !== "select") assert.fail("starts is a select");
    // A saved setting is offered only for the inputs it fits.
    const saved = starts.options.find((o) => o.value === "saved|dt-settings|defaultKind");
    expect(saved?.label).toBe("this person’s Settings.defaultKind");
    expect(saved?.shownWhen?.values).toContain("field|dt-request|kind");
    expect(saved?.shownWhen?.values).not.toContain("record|dt-request");

    const cards: CardAnswer[] = [
      { who: "declared" },
      { returns: { dataTypeId: "dt-request", list: true } },
      {
        inputs: [
          { name: "kind", type: "field|dt-request|kind", starts: "saved|dt-settings|defaultKind" },
          { name: "request", type: "record|dt-request", starts: "none" },
        ],
      },
      { sort: { field: "createdAt", direction: "desc" } },
      { facet: { dataTypeId: "dt-support", count: true, authors: true } },
      { scope: null },
      { follow: { field: "request|mergedFrom", transitive: "yes", reciprocal: "mergedInto", dedupe: "author" } },
      { name: "Board", description: "the open requests on the board" },
    ];
    const { steps, done } = walk(q, cards);
    expect(steps).toEqual(["who", "returns", "inputs", "sort", "counts", "scope", "follow", "name"]);
    expect(done).toMatchObject({
      inputs: [
        { name: "kind", type: { field: { dataTypeId: "dt-request", field: "kind" } }, startsFrom: { dataTypeId: "dt-settings", field: "defaultKind" } },
        { name: "request", type: { dataTypeId: "dt-request" } },
      ],
      rowFacet: { dataTypeId: "dt-support", count: true, authors: true },
      orderBy: { field: "createdAt", direction: "desc" },
      inputFollows: { input: "request", field: "mergedFrom", transitive: true, reciprocal: "mergedInto", dedupeBy: "author" },
    });
    accept(driver, cards);
  });

  it("several kinds as one list is a list of kinds, two at least", () => {
    const driver = board();
    const q = driver.question()!;
    const returns = cardAfter(q, [{ who: "declared" }]);
    expect(choice(returns).sections[1]).toMatchObject({ header: "Or", options: [{ label: "Several kinds, as one list", value: "several" }] });
    const kinds = cardAfter(q, [{ who: "declared" }, { returns: "several" }]);
    expect(kinds).toMatchObject({ step: "kinds", prompt: "Which kinds does the list mix?" });
    const cards: CardAnswer[] = [
      { who: "declared" },
      { returns: "several" },
      { kinds: [{ entry: "kind", type: "dt-request" }, { entry: "kind", type: "dt-support" }] },
      { inputs: [] },
      { sort: null },
      { name: "Everything", description: "requests and supports together" },
    ];
    // Both kinds have createdAt, so the sort card comes; nothing points at both, and no other collection can narrow them: no counts or scope card.
    const { steps, done } = walk(q, cards);
    expect(steps).toEqual(["who", "returns", "kinds", "inputs", "sort", "name"]);
    expect(done).toMatchObject({ returns: { dataTypeIds: ["dt-request", "dt-support"], list: true } });
    accept(driver, cards);
  });

  it("an existing read is picked from the reads already declared; only the tie is written", () => {
    const driver = groceryRead();
    accept(driver, [{ pick: { choice: "nothing-else" } }, { from: "network" }]);
    accept(driver, [{ who: "declared" }, { returns: { dataTypeId: "dt-item", list: true } }, { inputs: [] }, { sort: null }, { name: "Items nearby", description: "x" }]);
    // A second read of the same type, reached by a new line of thought.
    expect(driver.event({ event: "new-line-of-thought" })).toMatchObject({ accepted: true });
    let q = driver.question();
    expect(q?.templateId).toBe("T2");
    accept(driver, [{ text: "See what my neighbors added" }]);
    accept(driver, [{ saved: "yes" }, { who: "app" }]);
    accept(driver, [{ mode: "one" }]);
    accept(driver, [{ description: "what my neighbors added" }]);
    accept(driver, [{ pick: { choice: "existing", dataTypeId: "dt-item" } }]);
    accept(driver, [{ pick: { choice: "nothing-else" } }, { from: "network" }]);
    q = driver.question()!;
    expect(q.templateId).toBe("T16");
    expect(choice(cardAfter(q)).sections[0]!.options[2]).toMatchObject({ label: "An existing read", value: "existing", wayOut: true });
    const which = cardAfter(q, [{ who: "existing" }]);
    expect(which).toMatchObject({ prompt: "Which read does “what my neighbors added” use?", button: "Done" });
    expect(choice(which).sections[0]).toEqual({
      header: "Already in this app",
      options: [{ label: "Items nearby", secondLine: "list of Grocery item · from the network", value: "read1" }],
    });
    const { done } = walk(q, [{ who: "existing" }, { readId: "read1" }]);
    expect(done).toEqual({ arm: "existing", readId: "read1" });
    accept(driver, [{ who: "existing" }, { readId: "read1" }]);
    expect(driver.state().snapshot.doc.reads).toHaveLength(1);
  });
});

describe("T16: a read worked out from other data", () => {
  it("asks what it returns, its inputs, what it is worked out from and its name; never who answers", () => {
    const driver = groceryRead("Suggest items I might want");
    accept(driver, [{ pick: { choice: "nothing-else" } }, { from: "derived" }]);
    const q = driver.question()!;
    expect(q.templateId).toBe("T16");
    expect(cardAfter(q).step).toBe("returns");
    const corpus = cardAfter(q, [{ returns: { dataTypeId: "dt-item", list: true } }, { inputs: [] }]);
    expect(corpus).toMatchObject({ counter: "Worked out from", prompt: "What is it worked out from?" });
    const cards: CardAnswer[] = [
      { returns: { dataTypeId: "dt-item", list: true } },
      { inputs: [] },
      { corpus: [{ entry: "corpus", type: "dt-item", from: "self" }, { entry: "corpus", type: "dt-item", from: "network" }] },
      { name: "Suggestions", description: "items I might want" },
    ];
    const { steps, done } = walk(q, cards);
    expect(steps).toEqual(["returns", "inputs", "corpus", "name"]);
    expect(done).toEqual({
      name: "Suggestions",
      description: "items I might want",
      returns: { dataTypeId: "dt-item", list: true },
      derived: true,
      derivesFrom: [
        { dataTypeId: "dt-item", from: "self" },
        { dataTypeId: "dt-item", from: "network" },
      ],
      answeredBy: { contract: "declared" },
    });
    accept(driver, cards);
    expect(driver.state().snapshot.doc.reads![0]).toMatchObject({ derived: true });
  });
});

/**
 * Opens the revisit door on the board's read, then answers what the engine asks before it,
 * whole: intake ends, the read's component (a list) is formed, and it opens nothing.
 */
function revisit(driver: DriverSession): AskedQuestion {
  expect(driver.event({ event: "revisit-read", readId: "read1" })).toMatchObject({ accepted: true });
  whole(driver, { done: true });
  whole(driver, { groups: [{ componentId: "c-board", name: "board", requirementIds: ["r1"] }] });
  whole(driver, { realization: "componentType", componentType: "list" });
  whole(driver, { species: "drill-down", open: false });
  const q = driver.question()!;
  expect(q).toMatchObject({ templateId: "T16", target: "read1" });
  return q;
}

describe("T16: the revisit door", () => {
  it("asks what to change, that change, and whether the description still holds; the fill sets the follow", () => {
    const driver = board();
    accept(driver, [
      { who: "declared" },
      { returns: { dataTypeId: "dt-request", list: true } },
      { inputs: [{ name: "request", type: "record|dt-request", starts: "none" }, { name: "kind", type: "field|dt-request|kind", starts: "none" }] },
      { sort: null },
      { facet: null },
      { scope: null },
      { follow: null },
      { name: "Board", description: "the open requests" },
    ]);
    const q = revisit(driver);
    const change = cardAfter(q);
    expect(change).toMatchObject({ title: "Revisiting the read", prompt: "What should change on “Board”?" });
    expect(labels(change)).toEqual(["Add an input", "Set where an input starts", "Follow the given record’s links", "Reword its description"]);
    const cards: CardAnswer[] = [
      { change: "follow" },
      { follow: { field: "request|mergedFrom", transitive: "no", reciprocal: "none", dedupe: "none" } },
      { description: "the open requests, and those merged into them" },
    ];
    const { steps, done } = walk(q, cards);
    expect(steps).toEqual(["change", "follow", "description"]);
    expect(done).toEqual({
      arm: "fill",
      inputFollows: { input: "request", field: "mergedFrom", transitive: false },
      description: "the open requests, and those merged into them",
    });
    accept(driver, cards);
    expect(driver.state().snapshot.doc.reads![0]).toMatchObject({ inputFollows: { field: "mergedFrom" } });
  });

  it("sets where an input starts, from the saved setting its type fits", () => {
    const driver = board();
    accept(driver, [
      { who: "declared" },
      { returns: { dataTypeId: "dt-request", list: true } },
      { inputs: [{ name: "kind", type: "field|dt-request|kind", starts: "none" }] },
      { sort: null },
      { facet: null },
      { scope: null },
      { name: "Board", description: "the open requests" },
    ]);
    const q = revisit(driver);
    const cards: CardAnswer[] = [{ change: "starts" }, { starts: { input: "kind", starts: "saved|dt-settings|defaultKind" } }, { description: "the open requests" }];
    expect(walk(q, cards).done).toEqual({ arm: "fill", starts: [{ input: "kind", startsFrom: { dataTypeId: "dt-settings", field: "defaultKind" } }] });
    accept(driver, cards);
    expect(driver.state().snapshot.doc.reads![0]!.inputs![0]).toMatchObject({ startsFrom: { dataTypeId: "dt-settings", field: "defaultKind" } });
  });
});

describe("T13: which set of people", () => {
  function atSet(): DriverSession {
    const driver = groceryRead("See what my family is adding");
    accept(driver, [{ pick: { choice: "nothing-else" } }, { from: "set" }]);
    expect(driver.question()?.templateId).toBe("T13");
    return driver;
  }

  it("offers the three forms beside Data, then what it returns and its inputs; decided at setup ends there", () => {
    const driver = atSet();
    const q = driver.question()!;
    const which = cardAfter(q);
    expect(which).toMatchObject({ title: "Declaring the read", counter: "Which people", prompt: "Which people’s records does “what others nearby are adding” show?", place: { beside: "data" } });
    expect(labels(which)).toEqual(["People you name now", "Decided when the app is set up", "People the app keeps a list of"]);
    const cards: CardAnswer[] = [{ set: "configured" }, { returns: { dataTypeId: "dt-item", list: true } }, { inputs: [] }];
    const { steps, done } = walk(q, cards);
    expect(steps).toEqual(["which-people", "returns", "inputs"]);
    expect(done).toEqual({ readId: "read1", returns: { dataTypeId: "dt-item", list: true }, set: "configured" });
    accept(driver, cards);
    expect(driver.state().snapshot.doc.reads).toEqual([{ id: "read1", returns: { dataTypeId: "dt-item", list: true }, from: { set: "configured" } }]);
  });

  it("people named now are listed by their DIDs", () => {
    const driver = atSet();
    const q = driver.question()!;
    const cards: CardAnswer[] = [
      { set: "named" },
      { returns: { dataTypeId: "dt-item", list: true } },
      { inputs: [] },
      { people: [{ did: "did:plc:aaa" }, { did: "did:plc:bbb" }] },
    ];
    const { steps, done } = walk(q, cards);
    expect(steps).toEqual(["which-people", "returns", "inputs", "people"]);
    expect(done).toMatchObject({ set: ["did:plc:aaa", "did:plc:bbb"] });
    accept(driver, cards);
  });

  it("a list the app keeps needs a record input, and names the field that lists the people", () => {
    const driver = atSet();
    const q = driver.question()!;
    const inputs = cardAfter(q, [{ set: "kept" }, { returns: { dataTypeId: "dt-item", list: true } }]);
    expect(form(inputs).many!.done).toMatchObject({ min: 1, minOf: { key: "type", values: ["record|dt-item"], min: 1 } });
    const cards: CardAnswer[] = [
      { set: "kept" },
      { returns: { dataTypeId: "dt-item", list: true } },
      { inputs: [{ name: "list", type: "record|dt-item", starts: "none" }] },
      { members: { of: "input", field: "name" } },
    ];
    const members = cardAfter(q, cards.slice(0, 3));
    expect(members).toMatchObject({ prompt: "Which field of the Grocery item lists the people?" });
    expect(labels(members)).toEqual(["createdAt", "name", "added"]);
    const { done } = walk(q, cards);
    expect(done).toMatchObject({ inputs: [{ name: "list", type: { dataTypeId: "dt-item" } }], set: { of: "input", field: "name" } });
    accept(driver, cards);
  });
});

