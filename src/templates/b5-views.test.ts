/**
 * Task b5: pages, the navigation menu and the finished state.
 *
 * - T20's run (`notes/experiment-log.md` entries 4 and 32, in appspec-design): one card at the first
 *   component, the page's name pre-filled; every later component joins that page silently;
 *   a menu goes at the top of every page it shows on.
 * - T10's run: the proposed menu as a pre-filled list to keep, change or decline; its choices
 *   carry values; silent when there are fewer than two pages to link.
 * - The engine's gate items (entry 5), reported without arming the gate.
 * - A whole small app, driven card by card where a run exists, reaches the finished state.
 */

import { assert, describe, expect, it } from "vitest";
import { DriverSession } from "../driver/driver";
import { Engine, type AskedQuestion } from "../engine/engine";
import type { Card, CardAnswer, ItemsControl } from "./cards";
import { finishedCard } from "./finished";

type Entry = CardAnswer[] | { answer: unknown };

function cardAfter(q: AskedQuestion | undefined, sofar: CardAnswer[] = []): Card {
  expect(q?.run, `${q?.templateId} has a run`).toBeDefined();
  const step = q!.run!(sofar);
  if (!("card" in step)) assert.fail(`the run finished after ${sofar.length} card answers`);
  return step.card;
}

function drive(driver: DriverSession, entries: readonly Entry[]): void {
  entries.forEach((entry, i) => {
    const q = driver.question();
    const result = Array.isArray(entry) ? driver.answerCards(entry) : driver.answer(entry.answer);
    expect(result, `entry ${i + 1} (${q?.templateId} ${q?.target ?? ""}) is accepted`).toEqual({ accepted: true });
  });
}

/**
 * A grocery list, from the opening questions to its two components, each realized: an
 * add-item form and a list. Questions with a run are answered card by card; the rest
 * (T7, T8, T9, T17, T15, T12, T11, which have no run in this branch) whole.
 */
function groceryUpTo(listOpens: boolean): Entry[] {
  return [
    [{ fit: "core" }],
    [{ name: "Grocery list", description: "", archetype: "do-led" }],
    [{ text: "Add items to my grocery list" }],
    [{ saved: "yes" }, { who: "user" }],
    [{ mode: "one" }],
    [{ description: "add an item to my list" }],
    [{ pick: { choice: "new" } }],
    { answer: { several: true } },
    { answer: { id: "dt-item", name: "Grocery item" } },
    { answer: { fieldName: "name", required: true, fieldType: "text" } },
    { answer: { kind: "manual" } },
    { answer: { done: true } },
    [{ pick: { choice: "nothing-else" } }],
    [{ text: "See what is on my list" }],
    [{ saved: "yes" }, { who: "app" }],
    [{ mode: "one" }],
    [{ description: "what is on my list" }],
    [{ pick: { choice: "existing", dataTypeId: "dt-item" } }],
    [{ pick: { choice: "nothing-else" } }, { from: "self" }],
    [{ done: true }],
    { answer: { groups: [{ componentId: "c-add", name: "Add-item form", requirementIds: ["r1"] }] } },
    { answer: { realization: "componentType", componentType: "form" } },
    { answer: { groups: [{ componentId: "c-list", name: "Item list", requirementIds: ["r2"] }] } },
    { answer: { realization: "componentType", componentType: "list" } },
    { answer: listOpens ? { species: "drill-down", open: true, detailViewId: "v-item", detailViewName: "One item" } : { species: "drill-down", open: false } },
  ];
}

function atFirstPage(listOpens = false): DriverSession {
  const driver = DriverSession.start();
  drive(driver, groceryUpTo(listOpens));
  expect(driver.question()?.templateId).toBe("T20");
  return driver;
}

/** The grocery list with two pages, placed whole, so the menu is offered. */
function atMenu(): DriverSession {
  const driver = atFirstPage();
  drive(driver, [
    {
      answer: {
        decision: "split",
        views: [
          { id: "v-list", name: "My list", componentIds: ["c-list"] },
          { id: "v-add", name: "Add an item", componentIds: ["c-add"] },
        ],
      },
    },
  ]);
  expect(driver.question()?.templateId).toBe("T10");
  return driver;
}

const KEEP_MENU: CardAnswer[] = [{ items: [{ id: "v-list", label: "My list" }, { id: "v-add", label: "Add an item" }] }];

/** The menu kept and placed, then a third answer whose component gets a page of its own: the menu is offered again. */
function atMenuAgain(): DriverSession {
  const driver = atMenu();
  drive(driver, [KEEP_MENU, []]);
  expect(driver.event({ event: "new-line-of-thought" })).toEqual({ accepted: true });
  drive(driver, [
    [{ text: "Show a short welcome note" }],
    [{ saved: "no" }, { who: "app" }],
    [{ mode: "one" }],
    [{ description: "a short welcome note" }],
    [{ done: true }],
    { answer: { groups: [{ componentId: "c-note", name: "Welcome note", requirementIds: ["r3"] }] } },
    { answer: { realization: "contentNodes", contentNodes: [{ type: "paragraph", text: "Welcome" }] } },
    { answer: { decision: "split", views: [{ id: "v-welcome", name: "Welcome", componentIds: ["c-note"] }] } },
  ]);
  expect(driver.question()?.templateId).toBe("T10");
  return driver;
}

function engineOf(driver: DriverSession): Engine {
  return Engine.load(driver.state().snapshot);
}

describe("T20: one page holding everything, asked once", () => {
  it("the first component's card asks the page's name, pre-filled, beside the views", () => {
    const q = atFirstPage().question()!;
    const card = cardAfter(q);
    expect(card).toMatchObject({
      step: "the-page",
      title: "Pages",
      counter: "The page",
      prompt: "Your app starts with one page. Every part goes on it for now; you can add more pages later, on the map.",
      explanation: "What should this first page be called?",
      button: "Next",
      place: { beside: "views" },
    });
    expect(card.controls).toEqual([{ kind: "line", key: "viewName", label: "Page name", required: true, prefill: "Home" }]);
    expect(q.run!([{ viewName: "  My list " }])).toEqual({ done: { decision: "keep-default", viewName: "My list" } });
  });

  it("the answer makes one page holding every component, and nothing more is asked of placement", () => {
    const driver = atFirstPage();
    drive(driver, [[{ viewName: "My list" }]]);
    const doc = driver.state().snapshot.doc;
    expect(doc.views).toEqual([{ id: expect.any(String), name: "My list", componentIds: ["c-add", "c-list"] }]);
    // What is asked next is the page's order, not placement (experiment-log entry 32).
    expect(driver.question()).toMatchObject({ templateId: "T20", note: "order" });
  });

  it("a later component joins the first page silently: the run finishes with no card", () => {
    const driver = atFirstPage();
    // The first page placed whole with the form only, so the list is still to place.
    drive(driver, [{ answer: { decision: "split", views: [{ id: "v-list", name: "My list", componentIds: ["c-add"] }] } }]);
    const q = driver.question()!;
    expect(q).toMatchObject({ templateId: "T20", target: "c-list" });
    expect(q.run!([])).toEqual({ done: { decision: "keep-default", viewId: "v-list", viewName: "My list" } });
    drive(driver, [[]]);
    expect(driver.state().snapshot.doc.views).toEqual([{ id: "v-list", name: "My list", componentIds: ["c-add", "c-list"] }]);
  });

  it("with a detail page and no other page yet, the card is still asked, and the menu is not", () => {
    const driver = atFirstPage(true);
    expect(cardAfter(driver.question()).step).toBe("the-page");
    drive(driver, [[{ viewName: "My list" }], [{}]]); // the page, then its order kept
    const q = driver.question();
    expect(q?.templateId).toBe("T10");
    // One page to link: no menu is needed, and the run declines it without a card.
    expect(q!.run!([])).toEqual({ done: { decision: "decline" } });
    drive(driver, [[]]);
    expect(driver.state().snapshot.doc.components.some((c) => c.componentType === "menu")).toBe(false);
  });
});

describe("T10: the proposed menu, kept, changed or declined", () => {
  it("its choices carry values, and an answer that is none of them is refused", () => {
    const driver = atMenu();
    expect(driver.question()!.choices).toEqual([
      { value: { decision: "keep-default" }, label: "Keep this menu" },
      { value: { decision: "customize" }, label: "Change the menu" },
      { value: { decision: "decline" }, label: "No menu", secondLine: "The pages are not linked from a menu." },
    ]);
    const refused = driver.answer({ decision: "remove" });
    expect(refused.accepted).toBe(false);
  });

  it("the card shows the menu as a pre-filled list, with “No menu” as its way out", () => {
    const card = cardAfter(atMenu().question());
    expect(card).toMatchObject({
      step: "menu",
      title: "Pages",
      counter: "Menu",
      prompt: "Here is a menu linking your pages. Keep it as it is, or change it.",
      place: { beside: "views" },
    });
    const items = card.controls[0] as ItemsControl;
    expect(items).toEqual({
      kind: "items",
      key: "items",
      label: "The menu, in order",
      items: [
        { id: "v-list", name: "My list", label: "My list", up: "Move “My list” up", down: "Move “My list” down" },
        { id: "v-add", name: "Add an item", label: "Add an item", up: "Move “Add an item” up", down: "Move “Add an item” down" },
      ],
    });
    expect(card.controls[1]).toEqual({
      kind: "way-out",
      label: "No menu",
      secondLine: "The pages are not linked from a menu.",
      value: { decision: "decline" },
    });
  });

  it("kept as proposed, the menu is made and goes at the top of both pages", () => {
    const driver = atMenu();
    const q = driver.question()!;
    const kept = [{ items: [{ id: "v-list", label: "My list" }, { id: "v-add", label: "Add an item" }] }];
    expect(q.run!(kept)).toEqual({ done: { decision: "keep-default", name: "Menu" } });
    drive(driver, [kept]);
    // The menu is placed by T20's silent run.
    expect(driver.question()?.templateId).toBe("T20");
    drive(driver, [[]]);
    const doc = driver.state().snapshot.doc;
    const menu = doc.components.find((c) => c.componentType === "menu")!;
    expect(menu.name).toBe("Menu");
    expect(doc.views.map((v) => v.componentIds)).toEqual([[menu.id, "c-list"], [menu.id, "c-add"]]);
    expect(driver.question()).toBeUndefined();
    expect(engineOf(driver).gateItems()).toEqual([]);
  });

  it("moved and renamed, the menu is customized with the new order and label", () => {
    const driver = atMenu();
    const changed = [{ items: [{ id: "v-add", label: "Add" }, { id: "v-list", label: "My list" }] }];
    expect(driver.question()!.run!(changed)).toEqual({
      done: {
        decision: "customize",
        name: "Menu",
        nav: { navControlType: "menu", items: [{ viewId: "v-add", label: "Add" }, { viewId: "v-list" }] },
      },
    });
    drive(driver, [changed]);
  });

  it("declined, no menu is made and nothing is asked about it", () => {
    const driver = atMenu();
    drive(driver, [[{ decision: "decline" }]]);
    expect(driver.state().snapshot.doc.components.some((c) => c.componentType === "menu")).toBe(false);
    expect(driver.question()).toBeUndefined();
  });

  it("offered again after a page is added, the card names the page and adds “Remove the menu”", () => {
    const q = atMenuAgain().question()!;
    const card = cardAfter(q);
    expect(card.prompt).toBe("A page was added: “Welcome”. Here is your menu with it added. Keep it as it is, or change it.");
    expect((card.controls[0] as ItemsControl).items.map((i) => i.name)).toEqual(["My list", "Add an item", "Welcome"]);
    expect(card.controls.slice(1).map((c) => (c.kind === "way-out" ? c.label : c.kind))).toEqual([
      "Leave the menu as it was",
      "Remove the menu",
    ]);
    expect(q.run!([{ decision: "remove" }])).toEqual({ done: { decision: "remove" } });
  });
});

describe("the gate's items, reported without arming the gate", () => {
  it("a requirement with no component and a component on no page are reported; the gate stays unarmed", () => {
    const driver = DriverSession.start();
    const entries = groceryUpTo(false);
    // Up to the list's T15: two requirements, neither built.
    drive(driver, entries.slice(0, 20));
    const engine = engineOf(driver);
    expect(engine.gateItems()).toEqual([
      { where: "document", path: ["requirements", 0], sentence: "Nothing in the app is built for this requirement yet." },
      { where: "document", path: ["requirements", 1], sentence: "Nothing in the app is built for this requirement yet." },
    ]);
    expect(engine.session.generationRequested).toBe(false);
    expect(engine.nextQuestion()?.templateId).toBe("T15");
  });

  it("a component on no page is reported, by its place in the document", () => {
    const engine = engineOf(atFirstPage());
    expect(engine.gateItems()).toEqual([
      { where: "document", path: ["components", 0], sentence: "This component is not on any page yet." },
      { where: "document", path: ["components", 1], sentence: "This component is not on any page yet." },
    ]);
    expect(engine.nextQuestion()?.templateId).toBe("T20");
  });

  it("a page nothing leads to is reported once a menu exists", () => {
    const driver = atMenuAgain();
    // Offered again and declined, the new page is in no menu.
    drive(driver, [[{ decision: "decline" }]]);
    const engine = engineOf(driver);
    const at = engine.doc.views.findIndex((v) => v.id === "v-welcome");
    expect(engine.gateItems()).toEqual([{ where: "document", path: ["views", at], sentence: "Nothing leads to this page yet." }]);
    expect(engine.session.generationRequested).toBe(false);
    expect(engine.nextQuestion()).toBeUndefined();
  });
});

describe("a whole small app reaches the finished state", () => {
  it("the grocery list, through every run there is, ends with no question, no hole and no gate item", () => {
    const driver = DriverSession.start();
    drive(driver, [...groceryUpTo(false), [{ viewName: "My list" }], [{}]]);
    expect(driver.question()).toBeUndefined();
    const engine = engineOf(driver);
    expect(engine.holes()).toEqual([]);
    expect(engine.gateItems()).toEqual([]);
    expect(finishedCard(engine.doc)).toEqual({
      heading: "Grocery list is ready to generate.",
      sentence:
        "Every question is answered and nothing on the map is left incomplete. Generate builds the app and puts it on your dashboard.",
      close: "Close",
      changeSomething: "Change something",
      generate: "Generate",
    });
    expect(driver.finish().outcome).toBe("emitted");
  });
});
