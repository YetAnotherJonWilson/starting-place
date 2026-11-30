/**
 * The arrows the map draws between data types and components (§ 1 item 14): which way each
 * points and its label, from the document alone.
 */

import { describe, expect, it } from "vitest";
import type { EngineSnapshot } from "../../engine/engine";
import { arrowsOf } from "./arrows";

type Doc = EngineSnapshot["doc"];

const doc = {
  answers: [],
  requirements: [
    { id: "r1", type: "do-data", answerIds: ["a1"], description: "add an item", dataTypeIds: ["dt"] },
    { id: "r2", type: "read", answerIds: ["a2"], description: "my list", dataTypeIds: ["dt"] },
    { id: "r3", type: "read", answerIds: ["a3"], description: "one item", dataTypeIds: ["dt"] },
    { id: "r4", type: "show", answerIds: ["a4"], description: "a heading" },
  ],
  dataTypes: [{ id: "dt", name: "Item", source: "new", fields: [] }],
  components: [
    { id: "c1", name: "Add", bindings: { requirementIds: ["r1"], dataTypeIds: ["dt"] }, componentType: "form" },
    { id: "c2", name: "List", bindings: { requirementIds: ["r2"], dataTypeIds: ["dt"] }, componentType: "list" },
    { id: "c3", name: "One", bindings: { requirementIds: ["r3"], dataTypeIds: ["dt"] } },
    { id: "c4", name: "Both", bindings: { requirementIds: ["r1", "r2"], dataTypeIds: ["dt"] }, componentType: "checklist" },
    { id: "c5", name: "Heading", bindings: { requirementIds: ["r4"] }, contentNodes: [] },
  ],
  views: [],
} as unknown as Doc;

describe("arrowsOf", () => {
  it("a write points from the component, a read to it, labeled list for a list and get otherwise", () => {
    expect(arrowsOf(doc)).toEqual([
      { componentId: "c1", dataTypeId: "dt", way: "write", label: "write" },
      { componentId: "c2", dataTypeId: "dt", way: "read", label: "list" },
      { componentId: "c3", dataTypeId: "dt", way: "read", label: "get" },
      { componentId: "c4", dataTypeId: "dt", way: "write", label: "write" },
      { componentId: "c4", dataTypeId: "dt", way: "read", label: "get" },
    ]);
  });
});
