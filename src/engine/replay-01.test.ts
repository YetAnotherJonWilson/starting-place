/**
 * Milestone 4 (C4 step 3): replay fixture #1 — grocery list (single user), the schema's
 * own worked instance — through the real engine and compare the emission to the committed
 * `.appspec.json`.
 *
 * The session below is the honest forward-only reconstruction: every answer is one the
 * wizard's own option set offers at the moment it asks, and the one piece of data-model
 * evolution — connecting items to their List after the List type exists — rides the
 * ratified revisit event (DQ-52, 2026-08-02: a user event re-opens an existing type's T9
 * field loop). Under the ratified comparison (DQ-51, 2026-08-02: node arrays pair by id —
 * the fixture's hand-arranged order is non-normative) the emitted document equals the
 * committed fixture in full.
 *
 * User events (DQ-63): new-line-of-thought ×3 — the builder volunteering each next intent
 * (a2–a4) after a round's "that's everything" exit; revisit-fields(dt-item) ×1 — going
 * back to connect items to their list (precondition: dt-list exists; any later moment
 * emits the same document). No TIMING-sensitive events.
 */

import { describe, expect, it } from "vitest";
import { replayFixture, type ReplayStep } from "./replay";

const script: ReplayStep[] = [
  // Intake.
  { expect: { templateId: "T0" }, answer: { fit: "core" } },
  {
    expect: { templateId: "T1" },
    answer: {
      archetype: "do-led",
      name: "Grocery List",
      description: "A single-user grocery list app with multiple named lists.",
    },
  },

  // a1 — "add an item" → r1 (do-data) → dt-item.
  { expect: { templateId: "T2" }, answer: { id: "a1", text: "I want to be able to add an item" } },
  { expect: { templateId: "T3", target: "a1" }, answer: { substrate: "data", actor: "user" } },
  {
    expect: { templateId: "T3.5", target: "a1" },
    answer: { mode: "keep-as-one", requirements: [{ id: "r1", description: "add an item" }] },
  },
  { expect: { templateId: "T4", target: "r1" }, answer: { description: "add an item" } },
  { expect: { templateId: "T6", target: "r1" }, answer: { choice: "new" } },
  { expect: { templateId: "T7", target: "r1" }, answer: { several: true } },
  { expect: { templateId: "T8", target: "r1" }, answer: { id: "dt-item", name: "grocery-item" } },
  {
    expect: { templateId: "T9", target: "dt-item" },
    answer: { fieldName: "name", required: true, fieldType: "text" },
  },
  { expect: { templateId: "T17", target: "dt-item" }, answer: { kind: "manual" } },
  { expect: { templateId: "T9", target: "dt-item" }, answer: { done: true } },
  // The DQ-64 attach-loop re-offer, having ridden out the modeling sub-flow: r1 involves
  // nothing further.
  { expect: { templateId: "T6", target: "r1" }, answer: { choice: "nothing-else" } },
  // The DQ-61 re-offer dispatches at each chain drain. This session forms components
  // between intents, so each round closes wizard-led intake ("that's everything") and the
  // next intent re-enters through the explicit new-line-of-thought event — the post-exit
  // door. (Deferring instead — answering the re-offer with the next intent — would batch
  // all grouping at the end, a different session than the committed narrative.)
  { expect: { templateId: "T2" }, answer: { done: true } },
  {
    expect: { templateId: "T15", target: "r1" },
    answer: { groups: [{ componentId: "c2", name: "add-item form", requirementIds: ["r1"] }] },
  },
  {
    expect: { templateId: "T12", target: "c2" },
    answer: { realization: "componentType", componentType: "form" },
  },
  // Defer placement — views are formed once at the end of the session.
  { expect: { templateId: "T20", target: "c2" }, answer: { decision: "split", views: [] } },

  // a2 — "multiple lists" → r2 (do-data) → dt-list.
  { event: "new-line-of-thought" },
  {
    expect: { templateId: "T2" },
    answer: {
      id: "a2",
      text: "I need multiple lists — one for my Target shopping order, and one for my IGA Grocery Store, and maybe others, like when I go to the mall",
    },
  },
  { expect: { templateId: "T3", target: "a2" }, answer: { substrate: "data", actor: "user" } },
  {
    expect: { templateId: "T3.5", target: "a2" },
    answer: { mode: "keep-as-one", requirements: [{ id: "r2", description: "keep multiple named lists" }] },
  },
  { expect: { templateId: "T4", target: "r2" }, answer: { description: "keep multiple named lists" } },
  { expect: { templateId: "T6", target: "r2" }, answer: { choice: "new" } },
  { expect: { templateId: "T7", target: "r2" }, answer: { several: true } },
  { expect: { templateId: "T8", target: "r2" }, answer: { id: "dt-list", name: "List" } },
  {
    expect: { templateId: "T9", target: "dt-list" },
    answer: { fieldName: "name", required: true, fieldType: "text" },
  },
  { expect: { templateId: "T17", target: "dt-list" }, answer: { kind: "manual" } },
  { expect: { templateId: "T9", target: "dt-list" }, answer: { done: true } },
  { expect: { templateId: "T6", target: "r2" }, answer: { choice: "nothing-else" } },
  { expect: { templateId: "T2" }, answer: { done: true } },
  {
    expect: { templateId: "T15", target: "r2" },
    answer: { groups: [{ componentId: "c5", name: "add-list form", requirementIds: ["r2"] }] },
  },
  {
    expect: { templateId: "T12", target: "c5" },
    answer: { realization: "componentType", componentType: "form" },
  },
  { expect: { templateId: "T20", target: "c5" }, answer: { decision: "split", views: [] } },

  // The evolution event (DQ-52): with List modeled, the user goes back and connects each
  // item to its list — the reference option is offerable now that dt-list exists.
  { event: "revisit-fields", dataTypeId: "dt-item" },
  {
    expect: { templateId: "T9", target: "dt-item" },
    answer: { fieldName: "list", required: false, fieldType: "reference", refTarget: "dt-list" },
  },
  { expect: { templateId: "T9", target: "dt-item" }, answer: { done: true } },

  // a3 — the picker screen: fans out to r3 (read) + r5 (show).
  { event: "new-line-of-thought" },
  {
    expect: { templateId: "T2" },
    answer: {
      id: "a3",
      text: "I see a header that says, 'Select a grocery list', and below that I see two options to choose from: Target and IGA Grocery.",
    },
  },
  { expect: { templateId: "T3", target: "a3" }, answer: { fanOut: ["read", "show"] } },
  {
    expect: { templateId: "T3.5", target: "a3" },
    answer: {
      mode: "break-down",
      requirements: [
        { id: "r3", type: "read", description: "see my lists" },
        { id: "r5", type: "show", description: "display the picker header" },
      ],
    },
  },
  {
    expect: { templateId: "T6", target: "r3" },
    answer: { choice: "existing", dataTypeId: "dt-list" },
  },
  // The DQ-64 decline carries the read-serving follow-up — once per read, at the loop's end.
  {
    expect: { templateId: "T6", target: "r3" },
    answer: { choice: "nothing-else", readFrom: "self" },
  },
  { expect: { templateId: "T2" }, answer: { done: true } },
  // One grouping pass covers both of a3's requirements: the heading is its own small show
  // component (DQ-46), the picker the read's list.
  {
    expect: { templateId: "T15", target: "r3" },
    answer: {
      groups: [
        { componentId: "c4", name: "picker heading", requirementIds: ["r5"] },
        { componentId: "c1", name: "list picker", requirementIds: ["r3"] },
      ],
    },
  },
  {
    expect: { templateId: "T12", target: "c4" },
    answer: {
      realization: "contentNodes",
      contentNodes: [{ type: "heading", text: "Select a grocery list" }],
    },
  },
  {
    expect: { templateId: "T12", target: "c1" },
    answer: { realization: "componentType", componentType: "list" },
  },
  {
    expect: { templateId: "T11", target: "c1" },
    answer: { species: "drill-down", open: true, detailViewId: "v2", detailViewName: "single list" },
  },
  { expect: { templateId: "T20", target: "c4" }, answer: { decision: "split", views: [] } },
  { expect: { templateId: "T20", target: "c1" }, answer: { decision: "split", views: [] } },

  // a4 — "items on the opened list" → r4 (read on dt-item).
  { event: "new-line-of-thought" },
  {
    expect: { templateId: "T2" },
    answer: { id: "a4", text: "When I open one of my lists, I see the items on it." },
  },
  { expect: { templateId: "T3", target: "a4" }, answer: { substrate: "data", actor: "app" } },
  {
    expect: { templateId: "T3.5", target: "a4" },
    answer: {
      mode: "keep-as-one",
      requirements: [{ id: "r4", description: "see the items on the opened list" }],
    },
  },
  { expect: { templateId: "T5", target: "r4" }, answer: { description: "see the items on the opened list" } },
  {
    expect: { templateId: "T6", target: "r4" },
    answer: { choice: "existing", dataTypeId: "dt-item" },
  },
  {
    expect: { templateId: "T6", target: "r4" },
    answer: { choice: "nothing-else", readFrom: "self" },
  },
  { expect: { templateId: "T2" }, answer: { done: true } },
  {
    expect: { templateId: "T15", target: "r4" },
    answer: { groups: [{ componentId: "c3", name: "items on this list", requirementIds: ["r4"] }] },
  },
  {
    expect: { templateId: "T12", target: "c3" },
    answer: { realization: "componentType", componentType: "list" },
  },
  { expect: { templateId: "T11", target: "c3" }, answer: { species: "drill-down", open: false } },
  // The one view-forming pass: place everything.
  {
    expect: { templateId: "T20", target: "c3" },
    answer: {
      decision: "split",
      views: [
        { id: "v1", name: "list picker", componentIds: ["c4", "c1", "c5"] },
        { id: "v2", name: "single list", componentIds: ["c3", "c2"] },
      ],
    },
  },
  // Two views now exist — the chrome-nav offer; #1 has no nav component (drill-down only).
  // The order card (experiment-log entry 32): skipped, so the order stays as it is.
  { expect: { templateId: "T20", target: "v2.order:c2,c3" }, skip: true },
  // The order card (experiment-log entry 32): skipped, so the order stays as it is.
  { expect: { templateId: "T20", target: "v1.order:c1,c4,c5" }, skip: true },
  { expect: { templateId: "T10" }, answer: { decision: "decline" } },
];

describe("replay #1 — grocery list (single user)", () => {
  it("replays to quiescence and matches the committed fixture in full", () => {
    const { emitted, expected } = replayFixture("01-grocery-list-single-user", script);
    expect(emitted).toEqual(expected);
  });
});
