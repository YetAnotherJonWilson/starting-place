/**
 * The runs task d-leftovers adds: T15's late-arrival card (a requirement that could join a
 * component already formed, or be connected to one: wizard-flow T15 *Join* and *Wire*,
 * DQ-53 and DQ-62) and T11's choice of an existing page as the detail page. Each run is
 * walked card by card through the headless driver, and the answer it finishes with is
 * accepted by the engine.
 */

import { assert, describe, expect, it } from "vitest";
import { DriverSession } from "../driver/driver";
import type { Card, CardAnswer, ChoiceControl } from "./cards";

function through(answers: unknown[], driver = DriverSession.start()): DriverSession {
  for (const a of answers) {
    const asked = driver.question()?.templateId;
    expect(driver.answer(a), `${asked} takes ${JSON.stringify(a)}`).toEqual({ accepted: true });
  }
  return driver;
}

function cardAfter(driver: DriverSession, sofar: CardAnswer[] = []): Card {
  const q = driver.question();
  expect(q?.run, `${q?.templateId} has a run`).toBeDefined();
  const step = q!.run!(sofar);
  if (!("card" in step)) assert.fail(`the run finished after ${sofar.length} card answers: ${JSON.stringify(step.done)}`);
  return step.card;
}

function accept(driver: DriverSession, cards: CardAnswer[]): void {
  expect(driver.answerCards(cards)).toEqual({ accepted: true });
}

const choiceOf = (card: Card): ChoiceControl => {
  const c = card.controls.find((x) => x.kind === "choice");
  if (c?.kind !== "choice") assert.fail(`card ${card.step} has no choice`);
  return c;
};
const rows = (c: ChoiceControl) => c.sections.map((s) => ({ header: s.header, labels: s.options.map((o) => o.label) }));

const OPENING = [{ fit: "core" }, { archetype: "do-led", name: "Grocery list" }];
const LIST: CardAnswer[] = [{ realization: { realization: "componentType", componentType: "list" } }, { fit: "fits" }];
const FORM: CardAnswer[] = [{ realization: { realization: "componentType", componentType: "form" } }, { fit: "fits" }];
const OPEN: CardAnswer[] = [{ realization: { realization: "open" } }, { description: "a search box" }, { accept: true }];

/**
 * Answers each question by its template until `stop` says to stop there, or, with
 * `toTheEnd`, until no question is left.
 */
function until(driver: DriverSession, stop: (templateId: string, target?: string) => boolean, answers: Record<string, CardAnswer[]>, toTheEnd = false): void {
  for (let i = 0; i < 40; i++) {
    const q = driver.question();
    if (q === undefined) {
      if (toTheEnd) return;
      assert.fail("no question left before the stop");
    }
    if (stop(q.templateId, q.target)) return;
    const cards = answers[q.templateId];
    if (cards === undefined) assert.fail(`no answer given for ${q.templateId} (${q.target ?? ""})`);
    accept(driver, cards);
  }
  assert.fail("did not reach the stop");
}

/** Answers every question left by its template, then starts a new line of thought (T2). */
function settleThenAddMore(driver: DriverSession, answers: Record<string, CardAnswer[]>): void {
  until(driver, () => false, answers, true);
  expect(driver.event({ event: "new-line-of-thought" })).toEqual({ accepted: true });
}

const SETTLE: Record<string, CardAnswer[]> = {
  T15: [],
  T12: LIST,
  T11: [{ open: false }],
  T20: [{ viewName: "Home" }],
};

/** A list of Grocery items (a1), settled; then, on a new line of thought, ticking items off (a2). */
function listThenTickOff(): DriverSession {
  const driver = through([
    ...OPENING,
    { id: "a1", text: "See my grocery list" },
    { substrate: "data", actor: "app" },
    { mode: "keep-as-one", requirements: [{}] },
    { description: "my grocery list" },
    { choice: "new" },
    { several: true },
    { id: "dt-item", name: "Grocery item" },
    { fieldName: "name", required: true, fieldType: "text" },
    { kind: "manual" },
    { fieldName: "done", required: true, fieldType: "yes-no" },
    { done: true },
    { choice: "nothing-else", readFrom: "self" },
    { done: true },
  ]);
  settleThenAddMore(driver, SETTLE);
  through(
    [
      { id: "a2", text: "Tick items off" },
      { substrate: "data", actor: "user" },
      { mode: "keep-as-one", requirements: [{}] },
      { description: "tick an item off" },
      { choice: "existing", dataTypeId: "dt-item" },
      { choice: "nothing-else" },
      { done: true },
    ],
    driver,
  );
  expect(driver.question()).toMatchObject({ templateId: "T15", target: "r2" });
  return driver;
}

describe("T15: a requirement that could join a component already formed", () => {
  it("asks where a change to the records a list shows goes: its own component, or part of the list", () => {
    const driver = listThenTickOff();
    const card = cardAfter(driver);
    expect(card).toMatchObject({
      step: "where-it-goes",
      title: "Forming components",
      counter: "Where it goes",
      prompt: "Where does “tick an item off” belong?",
      explanation: "Joining a component you already have makes it do more, so you choose how it looks again.",
      place: { beside: "components" },
    });
    expect(rows(choiceOf(card))).toEqual([
      { header: undefined, labels: ["A component of its own"] },
      { header: "Or make it part of a component you have", labels: ["Part of “My grocery list”"] },
    ]);
  });

  it("joining binds the requirement to the list and asks the list's look again", () => {
    const driver = listThenTickOff();
    accept(driver, [{ where: { place: "join", componentId: "c1" } }]);
    const doc = driver.state().snapshot.doc;
    expect(doc.components).toHaveLength(1);
    expect(doc.components[0]).toMatchObject({ id: "c1", bindings: { requirementIds: ["r1", "r2"] } });
    expect(doc.components[0]!.componentType).toBeUndefined();
    expect(driver.question()).toMatchObject({ templateId: "T12", target: "c1" });
  });

  it("its own component is the plain formation", () => {
    const driver = listThenTickOff();
    accept(driver, [{ where: { place: "own" } }]);
    expect(driver.state().snapshot.doc.components.map((c) => c.name)).toEqual(["My grocery list", "Tick an item off"]);
  });

  it("when both answers come before any component is formed, asks the shared question instead, once", () => {
    const driver = through([
      ...OPENING,
      { id: "a1", text: "Add items to my grocery list" },
      { substrate: "data", actor: "user" },
      { mode: "keep-as-one", requirements: [{}] },
      { description: "add an item to my list" },
      { choice: "new" },
      { several: true },
      { id: "dt-item", name: "Grocery item" },
      { fieldName: "name", required: true, fieldType: "text" },
      { kind: "manual" },
      { done: true },
      { choice: "nothing-else" },
      { id: "a2", text: "See my list" },
      { substrate: "data", actor: "app" },
      { mode: "keep-as-one", requirements: [{}] },
      { description: "my list" },
      { choice: "existing", dataTypeId: "dt-item" },
      { choice: "nothing-else", readFrom: "self" },
      { done: true },
    ]);
    let asked = 0;
    for (let i = 0; i < 40 && driver.question() !== undefined; i++) {
      const q = driver.question()!;
      if (q.templateId === "T15") {
        asked += 1;
        const step = q.run!([]);
        expect("card" in step ? step.card.step : "silent").toBe(asked === 1 ? "share" : "silent");
        accept(driver, asked === 1 ? [{ share: "each" }] : []);
      } else if (q.templateId === "T12") accept(driver, q.target === "c1" ? LIST : FORM);
      else if (q.templateId === "T11") accept(driver, [{ open: false }]);
      else break;
    }
    expect(asked).toBe(2);
  });
});

describe("T15: the late half of an input and the read it drives", () => {
  /** A search box first (a1), its component formed; then the list it narrows (a2). */
  function controlThenList(): DriverSession {
    const driver = through([
      ...OPENING,
      { id: "a1", text: "Type to search" },
      { substrate: "non-data", actor: "user" },
      { mode: "keep-as-one", requirements: [{}] },
      { description: "type a search" },
    ]);
    expect(driver.answer({ done: true })).toEqual({ accepted: true });
    settleThenAddMore(driver, { ...SETTLE, T12: OPEN });
    through(
      [
        { id: "a2", text: "See my grocery list" },
        { substrate: "data", actor: "app" },
        { mode: "keep-as-one", requirements: [{}] },
        { description: "my grocery list" },
        { choice: "new" },
        { several: true },
        { id: "dt-item", name: "Grocery item" },
        { fieldName: "name", required: true, fieldType: "text" },
        { kind: "manual" },
        { done: true },
        { choice: "nothing-else", readFrom: "self" },
        { done: true },
      ],
      driver,
    );
    expect(driver.question()).toMatchObject({ templateId: "T15", target: "r2" });
    return driver;
  }

  it("offers its own component, its own connected to the control, or part of the control", () => {
    const driver = controlThenList();
    const card = cardAfter(driver);
    expect(card.prompt).toBe("Where does “my grocery list” belong?");
    expect(card.explanation).toBe(
      "Joining a component you already have makes it do more, so you choose how it looks again. Joining an input to what it drives makes one combined piece with no ready-made look; you would describe it yourself. Keeping the two separate and connecting them keeps both ready-made.",
    );
    expect(rows(choiceOf(card))).toEqual([
      { header: undefined, labels: ["A component of its own"] },
      { header: "Or keep it separate and connect it", labels: ["Its own component, set by “Type a search”"] },
      { header: "Or make it part of a component you have", labels: ["Part of “Type a search”"] },
    ]);
  });

  it("connecting forms the list and asks the control which component it changes", () => {
    const driver = controlThenList();
    accept(driver, [{ where: { place: "wire", inputComponentId: "c1" } }]);
    until(driver, (t, target) => t === "T11" && target === "c1", { T12: LIST, T11: [{ open: false }] });
    expect(driver.question()).toMatchObject({ templateId: "T11", target: "c1" });
    accept(driver, [{ readComponentId: "c2" }]);
    expect(driver.state().snapshot.doc.components.find((c) => c.id === "c1")?.parameterizes).toBe("c2");
  });

  it("a control arriving after the list: connecting makes the control's component the input", () => {
    const driver = through([
      ...OPENING,
      { id: "a1", text: "See my grocery list" },
      { substrate: "data", actor: "app" },
      { mode: "keep-as-one", requirements: [{}] },
      { description: "my grocery list" },
      { choice: "new" },
      { several: true },
      { id: "dt-item", name: "Grocery item" },
      { fieldName: "name", required: true, fieldType: "text" },
      { kind: "manual" },
      { done: true },
      { choice: "nothing-else", readFrom: "self" },
      { done: true },
    ]);
    settleThenAddMore(driver, SETTLE);
    through(
      [
        { id: "a2", text: "Type to search" },
        { substrate: "non-data", actor: "user" },
        { mode: "keep-as-one", requirements: [{}] },
        { description: "type a search" },
        { done: true },
      ],
      driver,
    );
    expect(driver.question()).toMatchObject({ templateId: "T15", target: "r2" });
    const card = cardAfter(driver);
    expect(rows(choiceOf(card))[1]).toEqual({ header: "Or keep it separate and connect it", labels: ["Its own component, changing another"] });
    accept(driver, [{ where: { place: "wire" } }]);
    expect(driver.state().snapshot.doc.components.map((c) => c.id)).toEqual(["c1", "c2"]);
    until(driver, (t, target) => t === "T11" && target === "c2", { T12: OPEN });
    expect(cardAfter(driver)).toMatchObject({ step: "drives" });
    accept(driver, [{ readComponentId: "c1" }]);
    expect(driver.state().snapshot.doc.components.find((c) => c.id === "c2")?.parameterizes).toBe("c1");
  });
});

describe("T11: an existing page as the page a list's item opens", () => {
  /** Two lists of Grocery items; the first one's item already opens a page for it. */
  function twoLists(): DriverSession {
    const driver = through([
      ...OPENING,
      { id: "a1", text: "See my grocery list" },
      { substrate: "data", actor: "app" },
      { mode: "keep-as-one", requirements: [{}] },
      { description: "my grocery list" },
      { choice: "new" },
      { several: true },
      { id: "dt-item", name: "Grocery item" },
      { fieldName: "name", required: true, fieldType: "text" },
      { kind: "manual" },
      { done: true },
      { choice: "nothing-else", readFrom: "self" },
      { id: "a2", text: "See what I bought last week" },
      { substrate: "data", actor: "app" },
      { mode: "keep-as-one", requirements: [{}] },
      { description: "what I bought last week" },
      { choice: "existing", dataTypeId: "dt-item" },
      { choice: "nothing-else", readFrom: "self" },
      { done: true },
    ]);
    accept(driver, [{ share: "each" }]);
    until(driver, (t) => t === "T11", { T12: LIST });
    accept(driver, [{ open: true }, { detailViewName: "Grocery item details" }]);
    until(driver, (t) => t === "T11", { T12: LIST, T15: [], T20: [{ viewName: "Home" }] });
    return driver;
  }

  it("lists the page that already shows one of the list's items, under its own header", () => {
    const driver = twoLists();
    const card = cardAfter(driver);
    expect(card.step).toBe("selects");
    expect(rows(choiceOf(card))).toEqual([
      { header: undefined, labels: ["Open a page for the item", "Nothing"] },
      { header: "Or open a page you already have", labels: ["Grocery item details"] },
    ]);
    expect(choiceOf(card).sections[1]!.options[0]).toMatchObject({ secondLine: "already shows one Grocery item in full" });
  });

  it("picking it links the list to that page, with no page-name card and no new page", () => {
    const driver = twoLists();
    const target = driver.question()!.target!;
    const before = driver.state().snapshot.doc.views.length;
    const pageId = driver.state().snapshot.doc.views.find((v) => v.name === "Grocery item details")!.id;
    expect(driver.question()!.run!([{ open: pageId }])).toEqual({ done: { species: "drill-down", open: true, detailViewId: pageId } });
    accept(driver, [{ open: pageId }]);
    const doc = driver.state().snapshot.doc;
    expect(doc.views).toHaveLength(before);
    expect(doc.components.find((c) => c.id === target)?.parameterizes).toBe(pageId);
  });

  it("offers no existing page when none shows the list's type", () => {
    const driver = through([
      ...OPENING,
      { id: "a1", text: "See my grocery list" },
      { substrate: "data", actor: "app" },
      { mode: "keep-as-one", requirements: [{}] },
      { description: "my grocery list" },
      { choice: "new" },
      { several: true },
      { id: "dt-item", name: "Grocery item" },
      { fieldName: "name", required: true, fieldType: "text" },
      { kind: "manual" },
      { done: true },
      { choice: "nothing-else", readFrom: "self" },
      { done: true },
    ]);
    accept(driver, []);
    until(driver, (t) => t === "T11", { T12: LIST });
    expect(rows(choiceOf(cardAfter(driver)))).toEqual([{ header: undefined, labels: ["Open a page for the item", "Nothing"] }]);
  });
});
