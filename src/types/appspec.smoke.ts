/**
 * Compile-time smoke check: the canonical inline instance from `schema/v0.md` (Example #1,
 * as re-authored 2026-07-03 under DQ-46/DQ-47) declared against the transcribed types.
 * If the transcription drifts from what the schema itself exhibits, this file stops compiling.
 * Not a runtime test — nothing imports it; `tsc --noEmit` is the harness.
 * TRIAL (reads refactor, 2026-09-01): `topology` removed — all of #1's reads are the
 * unmarked `from:"self"` default, so no `reads[]` appears (the light path).
 */
import type { AppSpec } from "./appspec.js";

export const example1: AppSpec = {
  appspec: "0",
  app: { name: "Grocery List" },
  archetype: "do-led",
  answers: [
    { id: "a1", text: "I want to be able to add an item" },
    { id: "a2", text: "I need multiple lists — one for my Target shopping order, ..." },
    { id: "a3", text: "I see a header that says 'Select a grocery list', and below ..." },
    { id: "a4", text: "When I open one of my lists, I see the items on it." },
  ],
  requirements: [
    { id: "r1", type: "do-data", answerIds: ["a1"], description: "add an item" },
    { id: "r2", type: "do-data", answerIds: ["a2"], description: "keep multiple named lists" },
    { id: "r3", type: "read", answerIds: ["a3"], description: "see my lists" },
    { id: "r4", type: "read", answerIds: ["a4"], description: "see the items on the opened list" },
    { id: "r5", type: "show", answerIds: ["a3"], description: "display the picker header" },
  ],
  dataTypes: [
    {
      id: "dt-item",
      name: "grocery-item",
      cardinality: "collection",
      source: "new",
      fields: [
        { name: "name", type: "text", required: true },
        { name: "list", type: "reference", refTarget: "dt-list", required: false },
      ],
    },
    {
      id: "dt-list",
      name: "List",
      cardinality: "collection",
      source: "new",
      fields: [{ name: "name", type: "text", required: true }],
    },
  ],
  components: [
    {
      id: "c4",
      name: "picker heading",
      origin: "first-party",
      bindings: { requirementIds: ["r5"] },
      contentNodes: [{ type: "heading", text: "Select a grocery list" }],
    },
    {
      id: "c1",
      name: "list picker",
      componentType: "list",
      origin: "first-party",
      bindings: { requirementIds: ["r3"], dataTypeIds: ["dt-list"] },
      parameterizes: "v2",
    },
    {
      id: "c5",
      name: "add-list form",
      componentType: "form",
      origin: "first-party",
      bindings: { requirementIds: ["r2"], dataTypeIds: ["dt-list"] },
    },
    {
      id: "c3",
      name: "items on this list",
      componentType: "list",
      origin: "first-party",
      bindings: { requirementIds: ["r4"], dataTypeIds: ["dt-item"] },
    },
    {
      id: "c2",
      name: "add-item form",
      componentType: "form",
      origin: "first-party",
      bindings: { requirementIds: ["r1"], dataTypeIds: ["dt-item"] },
    },
  ],
  views: [
    { id: "v1", name: "list picker", componentIds: ["c4", "c1", "c5"] },
    { id: "v2", name: "single list", componentIds: ["c3", "c2"] },
  ],
};
