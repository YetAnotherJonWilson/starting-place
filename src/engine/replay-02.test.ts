/**
 * Milestone 5 (C4 step 3): replay fixture #2 — grocery list (shared) — through the real
 * engine and compare the emission to the committed `.appspec.json`.
 *
 * #2 is #1's shape plus the sharing and lifecycle layers, and its reconstruction forced
 * (and rides) two same-day rulings: **DQ-53** — the lifecycle requirements r5/r6 arrive
 * after c3 is formed and realized, so each JOINS c3 via T15's join arm, which re-opens
 * c3's T12 (list → checklist with componentConfig, honest only after the `status` field
 * exists); **DQ-54** — field-definition order is authoring order only (T14 auto-appends
 * the reserved `id` field; the fixture hand-places it first; comparison pairs
 * fields by name). The `status` enum rides the DQ-52 revisit event, like #1's `list`
 * reference. First exercises in the replay suite: T14 (merge identity, system-id + the
 * auto-added `id` field), T9-enum (values + tombstoneValue), the T15 join arm, and a T12
 * re-ask past the asked ledger.
 *
 * Reads refactor (2026-09-01 trial): the old per-type `topology:"multi-writer-merge"`
 * decomposes — each shared READ declares `from:{set}` at the loop-end T13 (the roster the
 * old spec never carried surfaces as the deploy-configured form), and T14 re-triggers
 * STRUCTURALLY on the first beyond-self read of a written type, so both identity
 * questions move from the modeling rounds (a1/a2) to the read rounds (a3/a4). The
 * tombstone gate now reads the reads[] layer; the status enum arrives after the shared
 * reads, so it still takes its tombstone at authoring.
 *
 * User events (DQ-63): new-line-of-thought ×5 — the builder volunteering each next intent
 * after a round's "that's everything" exit; revisit-fields(dt-item) ×2 — the late `list`
 * reference (precondition: dt-list exists) and the `status` enum (precondition: the
 * lifecycle intents are voiced; any later moment emits the same document). No
 * TIMING-sensitive events.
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
      name: "Grocery List (shared)",
      description:
        "A grocery list app shared between two known users; each writes to their own ATProto repo and clients merge.",
    },
  },

  // a1 — "add an item" → r1 (do-data) → dt-item, now multi-writer-merge/system-id.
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
  // Reads refactor: no per-type topology question, and no T14 here — the sharing is
  // declared at the READS (rounds a3/a4), where the identity question follows it.
  // The DQ-64 attach-loop re-offer, having ridden out the modeling sub-flow.
  { expect: { templateId: "T6", target: "r1" }, answer: { choice: "nothing-else" } },
  // The DQ-61 re-offer dispatches at each chain drain; this session forms components
  // between intents, so each round exits wizard-led intake ("that's everything") and
  // the next intent re-enters through the explicit new-line-of-thought event.
  { expect: { templateId: "T2" }, answer: { done: true } },
  {
    expect: { templateId: "T15", target: "r1" },
    answer: { groups: [{ componentId: "c2", name: "add-item form", requirementIds: ["r1"] }] },
  },
  {
    expect: { templateId: "T12", target: "c2" },
    answer: { realization: "componentType", componentType: "form" },
  },
  { expect: { templateId: "T20", target: "c2" }, answer: { decision: "split", views: [] } },

  // a2 — "multiple lists" → r2 (do-data) → dt-list, same sharing posture.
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

  // The evolution event (DQ-52): connect items to their list, as in #1.
  { event: "revisit-fields", dataTypeId: "dt-item" },
  {
    expect: { templateId: "T9", target: "dt-item" },
    answer: { fieldName: "list", required: false, fieldType: "reference", refTarget: "dt-list" },
  },
  { expect: { templateId: "T9", target: "dt-item" }, answer: { done: true } },

  // a3 — the picker screen: fans out to r3 (read) + r7 (show).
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
        { id: "r7", type: "show", description: "display the picker header" },
      ],
    },
  },
  {
    expect: { templateId: "T6", target: "r3" },
    answer: { choice: "existing", dataTypeId: "dt-list" },
  },
  // The DQ-64 decline carries the whose-records follow-up — once per read, at the
  // loop's end. The lists shown are the SET's (the decomposed multi-writer-merge).
  {
    expect: { templateId: "T6", target: "r3" },
    answer: { choice: "nothing-else", readFrom: "set" },
  },
  // The routed T13 — the three-form set question. The co-spec's "two known users" names
  // nobody and the spec carries no roster, so the deploy-configured form is the faithful
  // answer; the reads node lands with from:{set:"configured"}.
  {
    expect: { templateId: "T13", target: "r3" },
    answer: { readId: "read-r3", returns: { dataTypeId: "dt-list", list: true }, set: "configured" },
  },
  // The identity question, structurally re-triggered (reads refactor point 5): dt-list
  // is written (r2) and now read beyond self — collaborate; the framework auto-adds the
  // reserved `id` field (its position is comparison-weightless, DQ-54).
  { expect: { templateId: "T14", target: "dt-list" }, answer: { collaborate: true } },
  { expect: { templateId: "T2" }, answer: { done: true } },
  {
    expect: { templateId: "T15", target: "r3" },
    answer: {
      groups: [
        { componentId: "c4", name: "picker heading", requirementIds: ["r7"] },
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

  // a4 — "items on the opened list" → r4 (read on dt-item); c3 starts as #1's list.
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
    answer: { choice: "nothing-else", readFrom: "set" },
  },
  {
    expect: { templateId: "T13", target: "r4" },
    answer: { readId: "read-r4", returns: { dataTypeId: "dt-item", list: true }, set: "configured" },
  },
  // dt-item's identity question follows ITS first beyond-self read — here, two rounds
  // after the type was modeled (the reads refactor's deliberate re-seating).
  { expect: { templateId: "T14", target: "dt-item" }, answer: { collaborate: true } },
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
  // The view-forming pass: place everything (unchanged from #1).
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
  // The order card (experiment-log entry 32): skipped, so the order stays as it is.
  { expect: { templateId: "T20", target: "v2.order:c2,c3" }, skip: true },
  // The order card (experiment-log entry 32): skipped, so the order stays as it is.
  { expect: { templateId: "T20", target: "v1.order:c1,c4,c5" }, skip: true },
  { expect: { templateId: "T10" }, answer: { decision: "decline" } },

  // The evolution event again (DQ-52): the lifecycle layer needs a status on items —
  // authored before the check-off/remove wishes so the T12 re-ask can reference it.
  { event: "revisit-fields", dataTypeId: "dt-item" },
  {
    expect: { templateId: "T9", target: "dt-item" },
    answer: { fieldName: "status", required: true, fieldType: "enum" },
  },
  // T9-enum (first exercise): the three lifecycle states; "removed" survives merge (DQ-10/11).
  {
    expect: { templateId: "T9-enum", target: "dt-item.status" },
    answer: { values: ["pending", "done", "removed"], tombstoneValue: "removed" },
  },
  { expect: { templateId: "T9", target: "dt-item" }, answer: { done: true } },

  // a5 — "check items off" → r5 (do-data) JOINS c3 (DQ-53); the join re-opens c3's T12.
  { event: "new-line-of-thought" },
  {
    expect: { templateId: "T2" },
    answer: {
      id: "a5",
      text: "As I shop, I want to be able to check items off the list, so I can see what's still to get.",
    },
  },
  { expect: { templateId: "T3", target: "a5" }, answer: { substrate: "data", actor: "user" } },
  {
    expect: { templateId: "T3.5", target: "a5" },
    answer: { mode: "keep-as-one", requirements: [{ id: "r5", description: "check off an item" }] },
  },
  { expect: { templateId: "T4", target: "r5" }, answer: { description: "check off an item" } },
  { expect: { templateId: "T6", target: "r5" }, answer: { choice: "existing", dataTypeId: "dt-item" } },
  { expect: { templateId: "T6", target: "r5" }, answer: { choice: "nothing-else" } },
  { expect: { templateId: "T2" }, answer: { done: true } },
  {
    expect: { templateId: "T15", target: "r5" },
    answer: { groups: [], joins: [{ componentId: "c3", requirementIds: ["r5"] }] },
  },
  {
    expect: { templateId: "T12", target: "c3" },
    answer: {
      realization: "componentType",
      componentType: "checklist",
      componentConfig: { labelField: "name", checkedField: "status", checkedValue: "done", uncheckedValue: "pending" },
    },
  },

  // a6 — "remove an item" → r6 (do-data) also joins c3; the re-ask repeats (the DQ-53
  // accepted cost) and the same realization is re-confirmed.
  { event: "new-line-of-thought" },
  {
    expect: { templateId: "T2" },
    answer: { id: "a6", text: "I want to be able to remove an item I no longer need." },
  },
  { expect: { templateId: "T3", target: "a6" }, answer: { substrate: "data", actor: "user" } },
  {
    expect: { templateId: "T3.5", target: "a6" },
    answer: { mode: "keep-as-one", requirements: [{ id: "r6", description: "remove an item" }] },
  },
  { expect: { templateId: "T4", target: "r6" }, answer: { description: "remove an item" } },
  { expect: { templateId: "T6", target: "r6" }, answer: { choice: "existing", dataTypeId: "dt-item" } },
  { expect: { templateId: "T6", target: "r6" }, answer: { choice: "nothing-else" } },
  { expect: { templateId: "T2" }, answer: { done: true } },
  {
    expect: { templateId: "T15", target: "r6" },
    answer: { groups: [], joins: [{ componentId: "c3", requirementIds: ["r6"] }] },
  },
  {
    expect: { templateId: "T12", target: "c3" },
    answer: {
      realization: "componentType",
      componentType: "checklist",
      componentConfig: { labelField: "name", checkedField: "status", checkedValue: "done", uncheckedValue: "pending" },
    },
  },
];

describe("replay #2 — grocery list (shared)", () => {
  it("replays to quiescence and matches the committed fixture in full", () => {
    const { emitted, expected } = replayFixture("02-grocery-list-shared", script);
    expect(emitted).toEqual(expected);
  });
});
