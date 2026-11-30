/**
 * The order card (`notes/experiment-log.md` entry 32, in appspec-design): once every part is
 * made and placed, before the menu question and the finished card, each page holding two or
 * more parts is asked the order they sit in, as a list to move up and down. Asked again for a
 * page that gains a part; Skip keeps the order.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { assert, describe, expect, it } from "vitest";
import { handIn, openDocument } from "../engine/door";
import { Engine, type EngineSnapshot } from "../engine/engine";
import { Worklist } from "../engine/worklist";
import type { Card, ItemsControl } from "./cards";
import type { WorkingAppSpec } from "./support";

const STATE = JSON.parse(
  readFileSync(join(import.meta.dirname, "..", "..", "e2e", "states", "p-order-at-order.state.json"), "utf8"),
) as EngineSnapshot;

const atOrder = (): Engine => Engine.load(JSON.parse(JSON.stringify(STATE)) as EngineSnapshot);
const home = (e: Engine) => e.doc.views.find((v) => v.name === "Home")!;

function orderCard(e: Engine): Card {
  const q = e.nextQuestion();
  expect(q).toMatchObject({ templateId: "T20", note: "order" });
  const step = q!.run!([]);
  if (!("card" in step)) assert.fail("the order question finished with no card");
  return step.card;
}

/** Walks the order card with the parts given in `ids`' order and hands the answer in. */
function answerOrder(e: Engine, ids?: string[]): void {
  const step = e.nextQuestion()!.run!([ids === undefined ? {} : { items: ids.map((id) => ({ id })) }]);
  if (!("done" in step)) assert.fail("the order card asks for another card");
  e.answer(step.done);
}

describe("the order card", () => {
  it("asks the order of the page's parts, a list to move up and down with no renaming", () => {
    const e = atOrder();
    const card = orderCard(e);
    expect(card).toMatchObject({
      step: "order",
      title: "Pages",
      counter: "Order",
      prompt: "Here's the order the parts sit in on Home. Move any up or down.",
      explanation: "You can also drag them around on the map later.",
      button: "Next",
      place: { beside: "views" },
    });
    expect(card.controls).toEqual([
      {
        kind: "items",
        key: "items",
        label: "The parts, in order",
        items: [
          { id: "c-add", name: "Add-item form", up: "Move “Add-item form” up", down: "Move “Add-item form” down" },
          { id: "c-list", name: "Item list", up: "Move “Item list” up", down: "Move “Item list” down" },
        ],
      },
    ]);
  });

  it("writes the page's order, and nothing more is asked", () => {
    const e = atOrder();
    answerOrder(e, ["c-list", "c-add"]);
    expect(home(e).componentIds).toEqual(["c-list", "c-add"]);
    expect(e.nextQuestion()).toBeUndefined();
    expect(e.holes()).toEqual([]);
  });

  it("kept as it is, or skipped, leaves the document as it was", () => {
    for (const end of [(e: Engine) => answerOrder(e), (e: Engine) => (e.nextQuestion(), e.skip())]) {
      const e = atOrder();
      const before = JSON.stringify(e.doc);
      end(e);
      expect(JSON.stringify(e.doc)).toBe(before);
      expect(e.nextQuestion()).toBeUndefined();
    }
  });

  it("refuses an order that leaves out a part or names another page", () => {
    const e = atOrder();
    const q = e.nextQuestion()!;
    const viewId = home(e).id;
    expect(() => e.answer({ decision: "order", viewId, componentIds: ["c-list"] })).toThrow(
      "The order must hold every component on the page Home, each once.",
    );
    expect(() => e.answer({ decision: "order", viewId: "v-other", componentIds: ["c-list", "c-add"] })).toThrow();
    expect(e.nextQuestion()).toEqual(q);
  });

  it("is asked again, with the whole list, when the page gains a part", () => {
    const e = atOrder();
    answerOrder(e, ["c-list", "c-add"]);
    const doc = JSON.parse(JSON.stringify(e.doc)) as WorkingAppSpec;
    doc.components.push({ id: "c-note", name: "Welcome note", bindings: {}, contentNodes: [{ type: "paragraph", text: "Welcome" }], origin: "first-party" });
    handIn(e, doc);
    // The new part joins Home silently (T20's placement), then Home's order is asked again.
    const place = e.nextQuestion()!;
    expect(place).toMatchObject({ templateId: "T20", target: "c-note" });
    const joined = place.run!([]);
    if (!("done" in joined)) assert.fail("the placement asked a card");
    e.answer(joined.done);
    const card = orderCard(e);
    expect((card.controls[0] as ItemsControl).items.map((i) => i.id)).toEqual(["c-list", "c-add", "c-note"]);
    e.skip();
    expect(home(e).componentIds).toEqual(["c-list", "c-add", "c-note"]);
    expect(e.nextQuestion()).toBeUndefined();
  });

  it("a page laid out by hand keeps its rows and columns; its parts fill them in the new order", () => {
    const e = atOrder();
    const view = home(e);
    view.layout = {
      desktop: [[{ componentId: "c-add", width: 2 }, { componentId: "c-list" }]],
      tablet: [[{ componentId: "c-add" }], [{ componentId: "c-list" }]],
      mobile: [[{ componentId: "c-add" }], [{ componentId: "c-list" }]],
    };
    answerOrder(e, ["c-list", "c-add"]);
    expect(home(e).componentIds).toEqual(["c-list", "c-add"]);
    expect(home(e).layout).toEqual({
      desktop: [[{ componentId: "c-list", width: 2 }, { componentId: "c-add" }]],
      tablet: [[{ componentId: "c-list" }], [{ componentId: "c-add" }]],
      mobile: [[{ componentId: "c-list" }], [{ componentId: "c-add" }]],
    });
  });

  it("a page changed on the map, or a document opened, is not asked its order", () => {
    const e = atOrder();
    const doc = JSON.parse(JSON.stringify(e.doc)) as WorkingAppSpec;
    doc.views[0]!.componentIds.reverse();
    handIn(e, doc);
    expect(e.nextQuestion()).toBeUndefined();
    expect(openDocument(JSON.parse(JSON.stringify(e.doc))).nextQuestion()).toBeUndefined();
  });
});

describe("when the order card is asked", () => {
  it("waits for every other question but the menu's, and the menu's waits for it", () => {
    const wl = new Worklist();
    wl.enqueue({ templateId: "T10" });
    wl.enqueue({ templateId: "T20", target: "v1.order:c1,c2", note: "order" });
    wl.enqueue({ templateId: "T15", target: "r3", answerId: "a3" });
    wl.enqueue({ templateId: "T2" });
    expect(wl.next()?.templateId).toBe("T2");
    expect(wl.next()?.templateId).toBe("T15");
    expect(wl.next()?.target).toBe("v1.order:c1,c2");
    expect(wl.next()?.templateId).toBe("T10");
  });
});
