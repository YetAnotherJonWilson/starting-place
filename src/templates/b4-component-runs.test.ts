/**
 * The runs of the questions that make components (task b4-components): T15 (forming
 * components, silent in the common case), T12 (how a component looks and works: scenario B's
 * wide card, then what the kind needs, then a fit confirm) and T11 (what selecting an item
 * opens, which component a control drives). Each run is walked card by card through the
 * headless driver, and the answer it finishes with is accepted by the engine.
 */

import { assert, describe, expect, it } from "vitest";
import { DriverSession } from "../driver/driver";
import type { Card, CardAnswer, ChoiceControl, RunContext, TilesControl } from "./cards";
import { t11 } from "./t11-parameterizes";
import type { WorkingAppSpec } from "./support";

/** Answers whole answers in order, each one accepted. */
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

const choiceOf = (card: Card, key?: string): ChoiceControl => {
  const c = card.controls.find((x) => x.kind === "choice" && (key === undefined || x.key === key));
  if (c?.kind !== "choice") assert.fail(`card ${card.step} has no choice ${key ?? ""}`);
  return c;
};
const labels = (c: ChoiceControl): string[] => c.sections.flatMap((s) => s.options.map((o) => o.label));
const tilesOf = (card: Card): TilesControl => {
  const c = card.controls.find((x) => x.kind === "tiles");
  if (c?.kind !== "tiles") assert.fail(`card ${card.step} has no tiles`);
  return c;
};

const OPENING = [{ fit: "core" }, { archetype: "do-led", name: "Grocery list" }];
/** A new type with the fields given, answered whole (T7, T8, T9, T17, T9 … done). */
const newType = (id: string, name: string, fields: unknown[]) => [
  { choice: "new" },
  { several: true },
  { id, name },
  fields[0],
  { kind: "manual" },
  ...fields.slice(1),
  { done: true },
];

/** A read and a write on Grocery item (name, done), the read entered first, intake closed: at T15 for the read. */
function groceryAtGrouping(fields: unknown[] = [
  { fieldName: "name", required: true, fieldType: "text" },
  { fieldName: "done", required: true, fieldType: "yes-no" },
]): DriverSession {
  return through([
    ...OPENING,
    { id: "a1", text: "See my list and tick things off" },
    { substrate: "data", actor: "app" },
    { mode: "keep-as-one", requirements: [{}] },
    { description: "my grocery list" },
    ...newType("dt-item", "Grocery item", fields),
    { choice: "nothing-else", readFrom: "self" },
    { id: "a2", text: "Add items to my grocery list" },
    { substrate: "data", actor: "user" },
    { mode: "keep-as-one", requirements: [{}] },
    { description: "add an item to my list" },
    { choice: "existing", dataTypeId: "dt-item" },
    { choice: "nothing-else" },
    { done: true },
  ]);
}

const LIST = { realization: { realization: "componentType", componentType: "list" } };
const kind = (componentType: string): CardAnswer => ({ realization: { realization: "componentType", componentType } });

describe("T15: forming components", () => {
  it("is silent in the common case: one component per requirement, named from its words", () => {
    const driver = groceryAtGrouping();
    const q = driver.question()!;
    expect(q.templateId).toBe("T15");
    expect(q.run!([])).toEqual({ done: { groups: [{ name: "My grocery list", requirementIds: ["r1"] }] } });
    accept(driver, []);
    expect(driver.state().snapshot.doc.components.map((c) => c.name)).toEqual(["My grocery list"]);
  });

  it("adds a number when the name is taken", () => {
    const driver = through([
      ...OPENING,
      { id: "a1", text: "Add an item" },
      { substrate: "data", actor: "user" },
      { mode: "keep-as-one", requirements: [{}] },
      { description: "add an item" },
      ...newType("dt-item", "Item", [{ fieldName: "name", required: true, fieldType: "text" }]),
      { choice: "nothing-else" },
      { id: "a2", text: "Add an item again" },
      { substrate: "data", actor: "user" },
      { mode: "keep-as-one", requirements: [{}] },
      { description: "add an item" },
      { choice: "existing", dataTypeId: "dt-item" },
      { choice: "nothing-else" },
      { done: true },
    ]);
    accept(driver, [{ share: "each" }]);
    while (driver.question()?.templateId !== "T15") accept(driver, [kind("form"), { fit: "fits" }]);
    accept(driver, []);
    expect(driver.state().snapshot.doc.components.map((c) => c.name).sort()).toEqual(["Add an item", "Add an item 2"]);
  });

  /** An answer that is both a read and a control on the screen, at T15. */
  function recipeAtGrouping(fields: unknown[] = [{ fieldName: "title", required: true, fieldType: "text" }]): DriverSession {
    return through([
      ...OPENING,
      { id: "a1", text: "Pick a saved recipe and start its timer" },
      { fanOut: ["read", "do-ui"] },
      { mode: "keep-as-one", requirements: [{}, {}] },
      { description: "a saved recipe" },
      { description: "start its timer" },
      ...newType("dt-recipe", "Recipe", fields),
      { choice: "nothing-else", readFrom: "self" },
      { done: true },
    ]);
  }

  it("asks one component or two for a person's input and the read it feeds", () => {
    const driver = recipeAtGrouping();
    const card = cardAfter(driver);
    expect(card).toMatchObject({
      step: "one-or-two",
      prompt: "Is “start its timer” part of “a saved recipe”, or a piece of its own?",
      place: { beside: "components" },
    });
    expect(choiceOf(card).sections[0]!.options.map((o) => o.value)).toEqual(["one", "two"]);
    accept(driver, [{ shape: "one" }]);
    const [c] = driver.state().snapshot.doc.components;
    expect(c).toMatchObject({ name: "A saved recipe", bindings: { requirementIds: ["r1", "r2"] } });
  });

  it("two linked components: the control's T11 lists the component it can drive", () => {
    const driver = recipeAtGrouping();
    accept(driver, [{ shape: "two" }]);
    expect(driver.state().snapshot.doc.components.map((c) => c.name)).toEqual(["A saved recipe", "Start its timer"]);
    // Each component's look first, then the control's connection.
    while (driver.question()?.templateId === "T12") {
      const target = driver.question()!.target;
      accept(driver, target === "c1" ? [LIST, { fit: "fits" }] : [{ realization: { realization: "open" } }, { description: "a start button" }, { accept: true }]);
      if (driver.question()?.templateId === "T11" && driver.question()!.target === "c1") accept(driver, [{ open: false }]);
    }
    const q = driver.question()!;
    expect(q).toMatchObject({ templateId: "T11", target: "c2" });
    const card = cardAfter(driver);
    expect(card).toMatchObject({ step: "drives", prompt: "When someone sets “Start its timer”, which component does it change?" });
    expect(labels(choiceOf(card))).toEqual(["A saved recipe"]);
    accept(driver, [{ readComponentId: "c1" }]);
    expect(driver.state().snapshot.doc.components.find((c) => c.id === "c2")?.parameterizes).toBe("c1");
  });

  it("a search box is offered for the control and greyed for the data piece; T11 links it to the list", () => {
    const driver = recipeAtGrouping();
    accept(driver, [{ shape: "two" }]);
    expect(driver.question()).toMatchObject({ templateId: "T12", target: "c1" });
    const searchTile = () => tilesOf(cardAfter(driver)).tiles.find((t) => t.label === "Search box");
    expect(searchTile()).toMatchObject({ disabled: true, secondLine: "for a piece that shows no data", value: null });
    accept(driver, [LIST, { fit: "fits" }]);
    if (driver.question()?.templateId === "T11" && driver.question()!.target === "c1") accept(driver, [{ open: false }]);
    expect(driver.question()).toMatchObject({ templateId: "T12", target: "c2" });
    const tile = searchTile();
    expect(tile).toMatchObject({ secondLine: "type words to narrow a list", value: { realization: "componentType", componentType: "search" } });
    expect(tile?.disabled).not.toBe(true);
    // No settings card: the fit confirm comes next.
    expect(cardAfter(driver, [kind("search")])).toMatchObject({ step: "confirm", prompt: "“Start its timer” will be a search box: type words to narrow a list." });
    accept(driver, [kind("search"), { fit: "fits" }]);
    expect(driver.question()).toMatchObject({ templateId: "T11", target: "c2" });
    expect(labels(choiceOf(cardAfter(driver)))).toEqual(["A saved recipe"]);
    accept(driver, [{ readComponentId: "c1" }]);
    expect(driver.state().snapshot.doc.components.find((c) => c.id === "c2")).toMatchObject({ componentType: "search", parameterizes: "c1" });
  });

  it("the filter tile is greyed for the data piece, and with no choice field", () => {
    const driver = recipeAtGrouping();
    accept(driver, [{ shape: "two" }]);
    const filterTile = () => tilesOf(cardAfter(driver)).tiles.find((t) => t.label === "Filter");
    expect(filterTile()).toMatchObject({ disabled: true, secondLine: "for a piece that shows no data", value: null });
    accept(driver, [LIST, { fit: "fits" }]);
    if (driver.question()?.templateId === "T11" && driver.question()!.target === "c1") accept(driver, [{ open: false }]);
    expect(filterTile()).toMatchObject({ disabled: true, secondLine: "needs a choice field", value: null });
  });

  it("the calendar tile is greyed for a piece with no date field", () => {
    const driver = recipeAtGrouping();
    accept(driver, [{ shape: "two" }]);
    accept(driver, [LIST, { fit: "fits" }]);
    if (driver.question()?.templateId === "T11" && driver.question()!.target === "c1") accept(driver, [{ open: false }]);
    expect(driver.question()).toMatchObject({ templateId: "T12", target: "c2" });
    expect(tilesOf(cardAfter(driver)).tiles.find((t) => t.label === "Calendar")).toMatchObject({ disabled: true, secondLine: "needs a date field", value: null });
  });

  it("a filter asks which choice it filters by; T11 links it to the list, which gets the same input", () => {
    const driver = recipeAtGrouping([
      { fieldName: "title", required: true, fieldType: "text" },
      { fieldName: "course", required: true, fieldType: "enum" },
      { values: ["starter", "main", "dessert"] },
      { fieldName: "effort", required: false, fieldType: "enum" },
      { values: ["quick", "slow"] },
    ]);
    accept(driver, [{ shape: "two" }]);
    accept(driver, [LIST, { fit: "fits" }]);
    if (driver.question()?.templateId === "T11" && driver.question()!.target === "c1") accept(driver, [{ open: false }]);
    expect(driver.question()).toMatchObject({ templateId: "T12", target: "c2" });
    const tile = tilesOf(cardAfter(driver)).tiles.find((t) => t.label === "Filter");
    expect(tile).toMatchObject({ secondLine: "pick a value to narrow a list", value: { realization: "componentType", componentType: "filter" } });
    const fields = cardAfter(driver, [kind("filter")]);
    expect(fields).toMatchObject({ step: "filter", prompt: "Which choice does “Start its timer” filter by?" });
    expect(labels(choiceOf(fields, "filterField"))).toEqual(["Recipe · course", "Recipe · effort"]);
    const course = { filterField: { dataTypeId: "dt-recipe", field: "course" } };
    expect(cardAfter(driver, [kind("filter"), course])).toMatchObject({ step: "confirm", prompt: "“Start its timer” will be a filter: pick a value to narrow a list." });
    accept(driver, [kind("filter"), course, { fit: "fits" }]);
    const input = { name: "course", type: { field: { dataTypeId: "dt-recipe", field: "course" } } };
    expect(driver.state().snapshot.doc.components.find((c) => c.id === "c2")).toMatchObject({ componentType: "filter", inputs: [input] });
    expect(driver.question()).toMatchObject({ templateId: "T11", target: "c2" });
    expect(labels(choiceOf(cardAfter(driver)))).toEqual(["A saved recipe"]);
    // The list has no input yet: the link adds one, with no card of its own.
    accept(driver, [{ readComponentId: "c1" }]);
    const doc = driver.state().snapshot.doc;
    expect(doc.components.find((c) => c.id === "c2")?.parameterizes).toEqual({ target: "c1", input: "course" });
    expect(doc.components.find((c) => c.id === "c1")?.inputs).toEqual([input]);
  });

  it("T11 offers a filter the lists that show its choice field's type", () => {
    const read = (id: string) => ({ id, type: "read", answerIds: ["a1"], description: id });
    const shows = (id: string, componentType: string, requirementId: string, dataTypeId: string) => ({
      id,
      name: `the ${componentType} of ${dataTypeId}`,
      componentType,
      bindings: { requirementIds: [requirementId], dataTypeIds: [dataTypeId] },
    });
    const doc = {
      requirements: [read("r1"), read("r2"), read("r3"), { id: "r4", type: "do-ui", answerIds: ["a1"], description: "filter" }],
      components: [
        shows("c1", "list", "r1", "dt-item"),
        shows("c2", "table", "r2", "dt-other"),
        shows("c3", "detail", "r3", "dt-item"),
        {
          id: "c4",
          name: "filter",
          componentType: "filter",
          inputs: [{ name: "status", type: { field: { dataTypeId: "dt-item", field: "status" } } }],
          bindings: { requirementIds: ["r4"] },
        },
      ],
    } as unknown as WorkingAppSpec;
    const step = t11.run!({ doc, target: "c4" } as RunContext, []);
    if (!("card" in step)) assert.fail("T11 finished without a card");
    expect(labels(choiceOf(step.card, "readComponentId"))).toEqual(["the list of dt-item"]);
  });

  it("T11 offers a search box only the lists, tables, galleries and checklists", () => {
    const read = (id: string) => ({ id, type: "read", answerIds: ["a1"], description: id });
    const shows = (id: string, componentType: string, requirementId: string) => ({
      id,
      name: `the ${componentType}`,
      componentType,
      bindings: { requirementIds: [requirementId], dataTypeIds: ["dt-item"] },
    });
    const doc = {
      requirements: [read("r1"), read("r2"), read("r3"), read("r4"), read("r5"), { id: "r6", type: "do-ui", answerIds: ["a1"], description: "search" }],
      components: [
        shows("c1", "list", "r1"),
        shows("c2", "detail", "r2"),
        shows("c3", "gallery", "r3"),
        shows("c4", "card", "r4"),
        shows("c5", "checklist", "r5"),
        { id: "c6", name: "search", componentType: "search", bindings: { requirementIds: ["r6"] } },
      ],
    } as unknown as WorkingAppSpec;
    const step = t11.run!({ doc, target: "c6" } as RunContext, []);
    if (!("card" in step)) assert.fail("T11 finished without a card");
    expect(labels(choiceOf(step.card, "readComponentId"))).toEqual(["the list", "the gallery", "the checklist"]);
  });
});

describe("T12: how a component looks and works", () => {
  function atRealization(fields?: unknown[]): DriverSession {
    const driver = groceryAtGrouping(fields);
    accept(driver, []);
    expect(driver.question()?.templateId).toBe("T12");
    return driver;
  }

  it("opens on scenario B's wide card: the fifteen built-in kinds as tiles, then the way out", () => {
    const driver = atRealization();
    const card = cardAfter(driver);
    expect(card).toMatchObject({
      step: "realization",
      title: "Realizing “My grocery list”",
      prompt: "How should “My grocery list” be shown?",
      wide: true,
      place: { beside: "components", item: "c1" },
    });
    const tiles = tilesOf(card);
    expect(tiles.tiles.map((t) => t.label)).toEqual(["List", "Detail", "Form", "Table", "Card", "Image", "Gallery", "Menu", "Text", "Checklist", "Search box", "Filter", "Calendar", "Forward / back", "Direct"]);
    // A component with saved information is not offered text.
    expect(tiles.tiles.find((t) => t.label === "Text")).toMatchObject({ secondLine: "for a piece that shows no data", disabled: true, value: null });
    expect(tiles.after.flatMap((s) => s.options.map((o) => o.label))).toEqual(["An Inlay component", "Something not covered yet"]);
  });

  it("a list, then the fit confirm; “Change it” goes back to the kinds", () => {
    const driver = atRealization();
    const confirm = cardAfter(driver, [LIST]);
    expect(confirm).toMatchObject({ step: "confirm", prompt: "“My grocery list” will be a list: rows of one type.", button: "Done" });
    expect(cardAfter(driver, [LIST, { fit: "change" }]).step).toBe("realization");
    accept(driver, [LIST, { fit: "change" }, kind("table"), { fit: "fits" }]);
    expect(driver.state().snapshot.doc.components[0]).toMatchObject({ componentType: "table" });
  });

  it("a checklist asks which field is each row's text and which the checkbox sets", () => {
    const driver = atRealization();
    const card = cardAfter(driver, [kind("checklist")]);
    expect(card.step).toBe("checklist");
    expect(labels(choiceOf(card, "labelField"))).toEqual(["name"]);
    expect(labels(choiceOf(card, "checkedField"))).toEqual(["done"]);
    accept(driver, [kind("checklist"), { labelField: "name", checkedField: "done" }, { fit: "fits" }]);
    expect(driver.state().snapshot.doc.components[0]?.componentConfig).toEqual({ labelField: "name", checkedField: "done" });
  });

  it("a checklist on a list of choices asks which value is ticked and which is not", () => {
    const driver = atRealization([
      { fieldName: "name", required: true, fieldType: "text" },
      { fieldName: "status", required: true, fieldType: "enum" },
      { values: ["to buy", "bought"] },
    ]);
    const roles = { labelField: "name", checkedField: "status" };
    expect(labels(choiceOf(cardAfter(driver, [kind("checklist"), roles]), "checkedValue"))).toEqual(["to buy", "bought"]);
    expect(labels(choiceOf(cardAfter(driver, [kind("checklist"), roles, { checkedValue: "bought" }]), "uncheckedValue"))).toEqual(["to buy"]);
    accept(driver, [kind("checklist"), roles, { checkedValue: "bought" }, { uncheckedValue: "to buy" }, { fit: "fits" }]);
    expect(driver.state().snapshot.doc.components[0]?.componentConfig).toEqual({ ...roles, checkedValue: "bought", uncheckedValue: "to buy" });
  });

  it("the checklist tile is greyed when no field can be ticked", () => {
    const driver = atRealization([{ fieldName: "name", required: true, fieldType: "text" }]);
    const checklist = tilesOf(cardAfter(driver)).tiles.find((t) => t.label === "Checklist");
    expect(checklist).toMatchObject({ disabled: true, secondLine: "needs a text field and a yes-or-no field" });
  });

  it("the image and gallery tiles are greyed when no field can hold a picture", () => {
    const tiles = tilesOf(cardAfter(atRealization())).tiles;
    for (const label of ["Image", "Gallery"]) {
      expect(tiles.find((t) => t.label === label)).toMatchObject({ disabled: true, secondLine: "needs a picture field" });
    }
  });

  const PHOTO = { fieldName: "photo", required: false, fieldType: "file-media" };
  const UPLOAD = { storage: "upload" };

  it("an image with one picture field asks only for a caption, “No caption” first", () => {
    const driver = atRealization([{ fieldName: "name", required: true, fieldType: "text" }, PHOTO, UPLOAD]);
    expect(tilesOf(cardAfter(driver)).tiles.find((t) => t.label === "Image")).toMatchObject({ secondLine: "one record’s picture, large" });
    const card = cardAfter(driver, [kind("image")]);
    expect(card).toMatchObject({ step: "picture", prompt: "Does “My grocery list” show a caption?" });
    expect(card.controls.map((c) => ("key" in c ? c.key : undefined))).toEqual(["captionField"]);
    expect(labels(choiceOf(card, "captionField"))).toEqual(["No caption", "name"]);
    accept(driver, [kind("image"), { captionField: "name" }, { fit: "fits" }]);
    expect(driver.state().snapshot.doc.components[0]).toMatchObject({ componentType: "image", componentConfig: { imageField: "photo", captionField: "name" } });
  });

  it("a gallery with two picture fields asks which is the picture; no caption leaves it out", () => {
    const driver = atRealization([
      { fieldName: "name", required: true, fieldType: "text" },
      PHOTO,
      UPLOAD,
      { fieldName: "receipt", required: false, fieldType: "file-media" },
      UPLOAD,
    ]);
    const card = cardAfter(driver, [kind("gallery")]);
    expect(card.prompt).toBe("Which picture does “My grocery list” show?");
    expect(labels(choiceOf(card, "imageField"))).toEqual(["photo", "receipt"]);
    accept(driver, [kind("gallery"), { imageField: "receipt", captionField: "" }, { fit: "fits" }]);
    expect(driver.state().snapshot.doc.components[0]?.componentConfig).toEqual({ imageField: "receipt" });
  });

  it("an image with one picture field and no text field asks nothing more", () => {
    const driver = atRealization([PHOTO, UPLOAD]);
    expect(cardAfter(driver, [kind("image")]).step).toBe("confirm");
    accept(driver, [kind("image"), { fit: "fits" }]);
    expect(driver.state().snapshot.doc.components[0]?.componentConfig).toEqual({ imageField: "photo" });
  });

  it("a calendar on a type with only its created date and one text field asks nothing more", () => {
    const driver = atRealization();
    expect(tilesOf(cardAfter(driver)).tiles.find((t) => t.label === "Calendar")).toMatchObject({ secondLine: "records on a month grid" });
    expect(cardAfter(driver, [kind("calendar")])).toMatchObject({ step: "confirm", prompt: "“My grocery list” will be a calendar: records on a month grid." });
    accept(driver, [kind("calendar"), { fit: "fits" }]);
    expect(driver.state().snapshot.doc.components[0]).toMatchObject({ componentType: "calendar", componentConfig: { dateField: "createdAt" } });
    expect(driver.state().snapshot.doc.components[0]?.componentConfig).toEqual({ dateField: "createdAt" });
  });

  it("a calendar with two dates and two text fields asks which date and which text labels each entry", () => {
    const driver = atRealization([
      { fieldName: "name", required: true, fieldType: "text" },
      { fieldName: "note", required: false, fieldType: "text" },
      { fieldName: "due", required: true, fieldType: "date" },
    ]);
    const card = cardAfter(driver, [kind("calendar")]);
    expect(card).toMatchObject({ step: "calendar", prompt: "Which date puts each Grocery item on the calendar?" });
    expect(labels(choiceOf(card, "dateField"))).toEqual(["due", "createdAt"]);
    expect(choiceOf(card, "dateField").sections[0]!.options.map((o) => o.secondLine)).toEqual(["date", "the date it was created"]);
    expect(labels(choiceOf(card, "labelField"))).toEqual(["name", "note"]);
    accept(driver, [kind("calendar"), { dateField: "due", labelField: "note" }, { fit: "fits" }]);
    expect(driver.state().snapshot.doc.components[0]?.componentConfig).toEqual({ dateField: "due", labelField: "note" });
  });

  it("a calendar with one date and two text fields asks only which text labels each entry", () => {
    const driver = atRealization([
      { fieldName: "name", required: true, fieldType: "text" },
      { fieldName: "note", required: false, fieldType: "text" },
    ]);
    const card = cardAfter(driver, [kind("calendar")]);
    expect(card.prompt).toBe("Which field labels each entry on “My grocery list”?");
    expect(card.controls.map((c) => ("key" in c ? c.key : undefined))).toEqual(["labelField"]);
  });

  it("something not covered yet: a description, then accepting it as it is", () => {
    const driver = atRealization();
    const open = { realization: { realization: "open" } };
    expect(cardAfter(driver, [open])).toMatchObject({ step: "describe", prompt: "Describe “My grocery list” in your words." });
    expect(choiceOf(cardAfter(driver, [open, { description: "a shelf of items" }]), "accept").sections[0]!.options.map((o) => o.value)).toEqual([true, false]);
    accept(driver, [open, { description: "a shelf of items" }, { accept: true }]);
    expect(driver.state().snapshot.doc.components[0]).toMatchObject({ componentType: "open", openDescription: "a shelf of items", acceptedAsTerminal: true });
  });

  it("a list over two types asks which shared field merges them", () => {
    const driver = through([
      ...OPENING,
      { id: "a1", text: "Add things" },
      { substrate: "data", actor: "user" },
      { mode: "keep-as-one", requirements: [{}] },
      { description: "add a thing" },
      ...newType("dt-a", "Note", [{ fieldName: "title", required: true, fieldType: "text" }, { fieldName: "when", required: true, fieldType: "date" }]),
      { choice: "new" },
      { several: true },
      { id: "dt-b", name: "Photo" },
      { fieldName: "title", required: true, fieldType: "text" },
      { kind: "manual" },
      { fieldName: "when", required: true, fieldType: "date" },
      { done: true },
      { choice: "nothing-else" },
      { id: "a2", text: "See everything I added" },
      { substrate: "data", actor: "app" },
      { mode: "keep-as-one", requirements: [{}] },
      { description: "everything I added" },
      { choice: "existing", dataTypeId: "dt-a" },
      { choice: "existing", dataTypeId: "dt-b" },
      { choice: "nothing-else", readFrom: "self" },
      { done: true },
    ]);
    // Form the components; the read's is the one formed from r2.
    const readComponent = () => driver.state().snapshot.doc.components.find((c) => c.bindings.requirementIds?.includes("r2"))?.id;
    for (let q = driver.question(); !(q?.templateId === "T12" && q.target === readComponent()); q = driver.question()) {
      if (q?.templateId === "T15") accept(driver, q.target === "r1" ? [{ share: "each" }] : []);
      else if (q?.templateId === "T12") accept(driver, [kind("form"), { fit: "fits" }]);
      else assert.fail(`unexpected ${q?.templateId}`);
    }
    const merge = cardAfter(driver, [LIST]);
    expect(merge).toMatchObject({ step: "merge", prompt: "“Everything I added” shows Note and Photo in one list. Which field do they share for it?" });
    expect(labels(choiceOf(merge))).toEqual(["createdAt", "title", "when"]);
    accept(driver, [LIST, { renderBy: "when" }, { fit: "fits" }]);
    const c = driver.state().snapshot.doc.components.find((x) => x.name === "Everything I added");
    expect(c?.bindings.union).toEqual({ memberTypeIds: ["dt-a", "dt-b"], renderBy: "when" });
  });

  it("text, for a piece with no saved information: blocks in order", () => {
    const driver = through([
      ...OPENING,
      { id: "a1", text: "Explain how ticking off works" },
      { substrate: "non-data", actor: "app" },
      { mode: "keep-as-one", requirements: [{}] },
      { description: "how ticking off works" },
      { done: true },
    ]);
    accept(driver, []);
    expect(driver.question()?.templateId).toBe("T12");
    const content = { realization: { realization: "contentNodes" } };
    const tiles = tilesOf(cardAfter(driver));
    expect(tiles.tiles.find((t) => t.label === "Text")).toMatchObject({ secondLine: "headings, paragraphs, pictures and media", value: content.realization });
    expect(tiles.tiles.find((t) => t.label === "Text")?.disabled).toBeFalsy();
    expect(tiles.after.flatMap((s) => s.options.map((o) => o.label))).toEqual(["An Inlay component", "Something not covered yet"]);
    const blocks = {
      blocks: [
        { entry: "block", text: "Ticking off", type: "heading" },
        { entry: "block", text: "Tap a row to tick it.", type: "paragraph" },
        { entry: "block", text: "https://example.com/tick.mp4", type: "video" },
      ],
    };
    expect(cardAfter(driver, [content])).toMatchObject({ step: "content" });
    expect(cardAfter(driver, [content, blocks]).prompt).toBe("“How ticking off works” will be text: 3 blocks.");
    accept(driver, [content, blocks, { fit: "fits" }]);
    expect(driver.state().snapshot.doc.components[0]?.contentNodes).toEqual([
      { type: "heading", text: "Ticking off" },
      { type: "paragraph", text: "Tap a row to tick it." },
      { type: "external-media", src: "https://example.com/tick.mp4", mediaKind: "video" },
    ]);
  });
});

describe("T11: what selecting an item in a list opens", () => {
  function atDrillDown(): DriverSession {
    const driver = groceryAtGrouping();
    accept(driver, []);
    accept(driver, [LIST, { fit: "fits" }]);
    expect(driver.question()).toMatchObject({ templateId: "T11", target: "c1" });
    return driver;
  }

  it("opens a page for the item, named on a second card", () => {
    const driver = atDrillDown();
    const card = cardAfter(driver);
    expect(card).toMatchObject({ step: "selects", prompt: "When someone selects an item in “My grocery list”, what happens?" });
    expect(choiceOf(card).sections[0]!.options.map((o) => o.value)).toEqual([true, false]);
    const naming = cardAfter(driver, [{ open: true }]);
    expect(naming.controls[0]).toMatchObject({ kind: "line", key: "detailViewName", prefill: "Grocery item details" });
    accept(driver, [{ open: true }, { detailViewName: "Item details" }]);
    const doc = driver.state().snapshot.doc;
    const view = doc.views.find((v) => v.name === "Item details");
    expect(doc.components[0]?.parameterizes).toBe(view?.id);
    // The page holds a detail of the selected item, made without a question of its own.
    const detail = doc.components.find((c) => c.id === view?.componentIds[0]);
    expect(view?.componentIds).toHaveLength(1);
    expect(detail).toMatchObject({ name: "Item details", componentType: "detail", origin: "first-party", bindings: doc.components[0]!.bindings });
    expect(driver.question()?.templateId).not.toBe("T12");
  });

  it("nothing: the list only shows them", () => {
    const driver = atDrillDown();
    accept(driver, [{ open: false }]);
    expect(driver.state().snapshot.doc.components[0]?.parameterizes).toBeUndefined();
  });
});
