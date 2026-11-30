/**
 * Task b5: a view's optional `layout` (`notes/experiment-log.md` entry 1, in appspec-design):
 * three whole trees, each holding exactly the view's `componentIds`, each once. The dialog
 * never writes it; the validator checks it wherever it is.
 */

import { describe, expect, it } from "vitest";
import type { ViewLayout } from "../types/appspec";
import type { WorkingAppSpec } from "../templates";
import { validate } from "./validate";

function doc(layout: unknown): WorkingAppSpec {
  return {
    appspec: "0",
    app: { name: "Grocery list" },
    archetype: "do-led",
    answers: [{ id: "a1", text: "Keep a grocery list" }],
    requirements: [],
    components: [
      { id: "c-add", name: "Add-item form", componentType: "form", origin: "first-party", bindings: {} },
      { id: "c-list", name: "Item list", componentType: "list", origin: "first-party", bindings: {} },
    ],
    views: [{ id: "v1", name: "My list", componentIds: ["c-add", "c-list"], ...(layout !== undefined ? { layout } : {}) }],
  } as unknown as WorkingAppSpec;
}

const stack = [[{ componentId: "c-add" }], [{ componentId: "c-list" }]];
const side = [[{ componentId: "c-add", width: 1 }, { componentId: "c-list", width: 2 }]];
const nested = [[{ rows: [[{ componentId: "c-add" }], [{}]] }, { componentId: "c-list" }]];

const sentences = (layout: unknown): string[] => validate(doc(layout)).map((p) => p.sentence);
const paths = (layout: unknown): unknown[] => validate(doc(layout)).map((p) => p.path);

describe("a view's layout", () => {
  it("absent, or three trees each holding the view's components once, passes", () => {
    expect(validate(doc(undefined))).toEqual([]);
    const layout: ViewLayout = { desktop: side, tablet: nested, mobile: stack };
    expect(validate(doc(layout))).toEqual([]);
  });

  it("a tree that is missing is refused", () => {
    expect(paths({ desktop: stack, tablet: stack })).toEqual([["views", 0, "layout", "mobile"]]);
    expect(sentences({ desktop: stack, tablet: stack })).toEqual(["The view “My list” has no mobile layout."]);
  });

  it("a tree that leaves out one of the view's components is refused", () => {
    const short = [[{ componentId: "c-add" }]];
    expect(sentences({ desktop: stack, tablet: short, mobile: stack })).toEqual([
      "The view “My list”: its tablet layout leaves out “c-list”, one of the view's components.",
    ]);
  });

  it("a tree that holds a component twice, or one not on the view, is refused at the column", () => {
    const twice = [[{ componentId: "c-add" }], [{ componentId: "c-list" }, { componentId: "c-add" }]];
    expect(paths({ desktop: twice, tablet: stack, mobile: stack })).toEqual([["views", 0, "layout", "desktop", 1, 1, "componentId"]]);
    const other = [...stack, [{ componentId: "c-other" }]];
    expect(sentences({ desktop: stack, tablet: stack, mobile: other })).toEqual([
      "The view “My list”: its mobile layout holds “c-other”, which is not one of the view's components.",
    ]);
  });

  it("a component deep in nested rows counts, and an empty column is allowed", () => {
    const deep = [[{ rows: [[{ rows: [[{ componentId: "c-list" }]] }], [{}]] }], [{ componentId: "c-add" }]];
    expect(validate(doc({ desktop: deep, tablet: deep, mobile: deep }))).toEqual([]);
  });

  it("a column holding a component and rows, or a width that is not above 0, is refused", () => {
    const both = [[{ componentId: "c-add", rows: [[{ componentId: "c-list" }]] }]];
    expect(sentences({ desktop: both, tablet: stack, mobile: stack })).toContain(
      "The view “My list”: a column of its desktop layout holds both a component and rows; it may hold one.",
    );
    const zero = [[{ componentId: "c-add", width: 0 }, { componentId: "c-list" }]];
    expect(paths({ desktop: stack, tablet: zero, mobile: stack })).toEqual([["views", 0, "layout", "tablet", 0, 0, "width"]]);
  });

  it("a layout that is not three trees is refused", () => {
    expect(paths("stack")).toEqual([["views", 0, "layout"]]);
    expect(paths({ desktop: "rows", tablet: stack, mobile: stack })).toEqual([["views", 0, "layout", "desktop"]]);
  });
});
