/**
 * Task F: the layout tree's operations (`./layout-tree.ts`), and the engine keeping a view's
 * three trees holding exactly its components when a template adds or removes one.
 */

import { describe, expect, it } from "vitest";
import type { LayoutTree } from "../types/appspec";
import {
  addColumn,
  addRow,
  componentsIn,
  landings,
  moveTo,
  normalize,
  putAt,
  reconcile,
  removeSlot,
  stack,
  takeOut,
  treesOf,
} from "./layout-tree";

const A = { componentId: "A" };
const B = { componentId: "B" };
const C = { componentId: "C" };

describe("the layout tree", () => {
  it("starts as one full-width row per component, at every size", () => {
    expect(stack(["A", "B"])).toEqual([[A], [B]]);
    const trees = treesOf({ componentIds: ["A", "B"] });
    expect(trees.desktop).toEqual(trees.mobile);
    expect(trees.tablet).toEqual([[A], [B]]);
  });

  it("normalizes: empty rows go, a full-width slot's rows move up, a one-cell column collapses", () => {
    expect(normalize([[], [A]])).toEqual([[A]]);
    expect(normalize([[{ rows: [[A], [B]] }]])).toEqual([[A], [B]]);
    expect(normalize([[{ width: 2, rows: [[A]] }, B]])).toEqual([[{ width: 2, componentId: "A" }, B]]);
    expect(normalize([[{ rows: [] }, B]])).toEqual([[{}, B]]);
  });

  it("takes a component out: its row goes, or in a row with columns its slot stays empty", () => {
    expect(takeOut([[A], [B]], "A")).toEqual([[B]]);
    expect(takeOut([[A, B]], "A")).toEqual([[{}, B]]);
    expect(takeOut([[{ rows: [[A], [C]] }, B]], "A")).toEqual([[C, B]]);
  });

  it("lists every landing place in reading order, and leaves out those that change nothing", () => {
    const tree: LayoutTree = [[A], [B, {}], [C]];
    const all = landings(tree).landings;
    expect(all).toEqual([
      { container: [], before: 0 },
      { beside: [[1, 0]], side: "above" },
      { beside: [[1, 0]], side: "below" },
      { into: [[1, 1]] },
      { container: [], before: 2 },
      { container: [], before: 3 },
    ]);
    const forA = landings(tree, "A");
    // Before A's own row and before the row after it change nothing.
    expect(forA.landings).not.toContainEqual({ container: [], before: 0 });
    expect(forA.landings[forA.after]).toEqual({ beside: [[1, 0]], side: "above" });
    // An empty tree has one place.
    expect(landings([]).landings).toEqual([{ container: [], before: 0 }]);
  });

  it("puts a component at each kind of landing place", () => {
    expect(putAt([[A]], "B", { container: [], before: 0 })).toEqual([[B], [A]]);
    expect(putAt([[A, {}]], "B", { into: [[0, 1]] })).toEqual([[A, B]]);
    expect(putAt([[A, C]], "B", { beside: [[0, 0]], side: "below" })).toEqual([[{ rows: [[A], [B]] }, C]]);
  });

  it("moves a component, named by a landing in the tree before the move", () => {
    expect(moveTo([[A], [B], [C]], "A", { container: [], before: 3 })).toEqual([[B], [C], [A]]);
    expect(moveTo([[A], [B, {}]], "A", { into: [[1, 1]] })).toEqual([[B, A]]);
    expect(moveTo([[A, B]], "A", { beside: [[0, 1]], side: "above" })).toEqual([[{}, { rows: [[A], [B]] }]]);
    expect(componentsIn(moveTo([[A], [B], [C]], "C", { container: [], before: 0 }))).toEqual(["C", "A", "B"]);
  });

  it("adds a row at the bottom of a container, and inside a slot", () => {
    expect(addRow([[A]], [])).toEqual([[A], [{}]]);
    expect(addRow([[A, B]], [[0, 1]])).toEqual([[A, { rows: [[B], [{}]] }]]);
  });

  it("adds a column at a row's right, stretched over the rows below", () => {
    expect(addColumn([[A], [B]], [], 0)).toEqual([[A, {}], [B]]);
    expect(addColumn([[A], [B], [C]], [], 0, 2)).toEqual([[{ rows: [[A], [B]] }, {}], [C]]);
    // A span past the last row stops there.
    expect(addColumn([[A], [B]], [], 1, 5)).toEqual([[A], [B, {}]]);
  });

  it("removes a slot: its row goes with its last slot; the slot left becomes full-width, its rows moving up", () => {
    expect(removeSlot([[A], [{}]], [[1, 0]])).toEqual([[A]]);
    expect(removeSlot([[A, {}]], [[0, 1]])).toEqual([[A]]);
    expect(removeSlot([[{ rows: [[A], [B]] }, {}]], [[0, 1]])).toEqual([[A], [B]]);
  });

  it("reconciles a tree with the view's components: extras out, missing ones a new row at the bottom", () => {
    expect(reconcile([[A, B]], ["B", "C"])).toEqual([[{}, B], [C]]);
    expect(reconcile([[A], [A]], ["A"])).toEqual([[A]]);
  });
});
