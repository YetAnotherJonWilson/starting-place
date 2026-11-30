/**
 * Milestone 5 (C4 step 3): replay fixture #20 — tabbed home hub — through the real engine
 * and compare the emission to the committed `.appspec.json`.
 *
 * #20 is the #1/#2 owned-checklist machinery plus exactly one new factor, and its replay
 * first-exercises the DQ-49 composite-slot vocabulary end to end: T12's inlay arm with
 * `slots` — the c-tabs composite is a thin `inlayComponentRef` to a community tabs
 * definition whose contract the builder fills with two component-shaped panel slots (each
 * an ORDERED list: checklist + add-form) and two value-shaped label slots ("Chores" /
 * "Groceries"). The mutate's DQ-49 bookkeeping strips slotted children from every view's
 * top level (a no-op here — placement is still deferred) and `placedComponentIds` counts a
 * slot seat as placed, so the T20 pass shrinks to c-heading + c-tabs and one keep-default
 * answer lands the fixture's `componentIds: [c-heading, c-tabs]`.
 *
 * Also first-exercised: a skip of T6 (r6 — "no single type to attach"; ledger-only,
 * queueing formation directly with no re-offer and no decline); the
 * `request-generation` event + T19's gate (the DQ-47 mark's first honest claim — the gate
 * surfaces exactly r6, unbound, and `already-covered` writes `realization:"implicit"`;
 * every component is placed, two at top level and four in slots); and a seven-way
 * single-answer fan-out whose T4/T5 beats show the rule-5 pull-forward (T4 r1/r3/r7, then
 * T5 r2/r4/r5/r6).
 *
 * One mechanical consequence worth naming: the fixture has TWO components over r1
 * (c-chores binds r1+r2, c-add-chore binds r1 — the #2 checklist+form split) and likewise
 * over r3, and T15's DQ-64 partition bound forbids one answer's groups from overlapping a
 * requirement's type set — so the formation takes two T15 answers. The first (target r1,
 * the earliest unbound requirement) forms c-heading, both checklists, and c-tabs (binding
 * ONLY its own r7 — DQ-49 ruling 5); the second dispatches on the still-unbound r6 and
 * forms the two add-forms, leaving r6 itself unbound for the gate — the co-spec's "no
 * component could bind it" narrative in engine terms.
 *
 * User events (DQ-63): request-generation ×1 — the builder marks the spec done and asks
 * to generate, the inherently user-initiated arming of T19's gate; precondition: fires at
 * the authored graph's quiescence (every requirement but r6 bound, every component
 * placed), so the gate surfaces exactly the one structural requirement. Any earlier
 * firing would only surface more gate items to wave through — same document.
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
      name: "Home hub",
      description: "One home page for my chores and my grocery list, in a tabbed section.",
    },
  },

  // a1 — the one intent sentence, fanning out to all seven requirements (card:answer-fanout).
  {
    expect: { templateId: "T2" },
    answer: {
      id: "a1",
      text: "one home page where I manage my chores and my grocery list side by side — a tabbed section with one tab for each, a page title above it, and the two lists kept separate.",
    },
  },
  {
    expect: { templateId: "T3", target: "a1" },
    answer: { fanOut: ["do-data", "read", "do-data", "read", "show", "read", "do-ui"] },
  },
  {
    expect: { templateId: "T3.5", target: "a1" },
    answer: {
      mode: "break-down",
      requirements: [
        { id: "r1", type: "do-data", description: "add, check off, and remove chores" },
        { id: "r2", type: "read", description: "see my chores list" },
        { id: "r3", type: "do-data", description: "add, check off, and remove groceries" },
        { id: "r4", type: "read", description: "see my groceries list" },
        { id: "r5", type: "show", description: "a page title above the tabbed section" },
        { id: "r6", type: "read", description: "chores and groceries stay separate lists" },
        { id: "r7", type: "do-ui", description: "switch between the two sections with labeled tabs" },
      ],
    },
  },

  // The rule-5 fan-out beats: the repeated T4 pulls r3/r7 forward to r1's seat, then T5
  // consumes the four passive requirements in requirement order.

  // r1 → dt-chore, the full modeling sub-flow (the family holds the floor; sibling T6s wait).
  { expect: { templateId: "T6", target: "r1" }, answer: { choice: "new" } },
  { expect: { templateId: "T7", target: "r1" }, answer: { several: true } },
  { expect: { templateId: "T8", target: "r1" }, answer: { id: "dt-chore", name: "Chore" } },
  {
    expect: { templateId: "T9", target: "dt-chore" },
    answer: { fieldName: "name", required: true, fieldType: "text" },
  },
  { expect: { templateId: "T17", target: "dt-chore" }, answer: { kind: "manual" } },
  {
    expect: { templateId: "T9", target: "dt-chore" },
    answer: { fieldName: "status", required: true, fieldType: "enum" },
  },
  // The chore lifecycle; the co-spec's "tombstone" is the plain third value — no
  // tombstoneValue on a single-writer type.
  {
    expect: { templateId: "T9-enum", target: "dt-chore.status" },
    answer: { values: ["open", "done", "removed"] },
  },
  { expect: { templateId: "T9", target: "dt-chore" }, answer: { done: true } },
  // No T14 — single-writer doesn't merge.

  // The sibling T6s resume in seat order: r2 reads the type r1 just modeled.
  { expect: { templateId: "T6", target: "r2" }, answer: { choice: "existing", dataTypeId: "dt-chore" } },

  // r3 → dt-grocery, the grocery twin of the sub-flow.
  { expect: { templateId: "T6", target: "r3" }, answer: { choice: "new" } },
  { expect: { templateId: "T7", target: "r3" }, answer: { several: true } },
  { expect: { templateId: "T8", target: "r3" }, answer: { id: "dt-grocery", name: "Grocery" } },
  {
    expect: { templateId: "T9", target: "dt-grocery" },
    answer: { fieldName: "name", required: true, fieldType: "text" },
  },
  { expect: { templateId: "T17", target: "dt-grocery" }, answer: { kind: "manual" } },
  {
    expect: { templateId: "T9", target: "dt-grocery" },
    answer: { fieldName: "status", required: true, fieldType: "enum" },
  },
  {
    expect: { templateId: "T9-enum", target: "dt-grocery.status" },
    answer: { values: ["needed", "bought", "removed"] },
  },
  { expect: { templateId: "T9", target: "dt-grocery" }, answer: { done: true } },

  { expect: { templateId: "T6", target: "r4" }, answer: { choice: "existing", dataTypeId: "dt-grocery" } },
  // r6 — the structural read: no single type to attach; a skip (first exercise)
  // defers it with the type question and queues formation directly (no re-offer).
  { expect: { templateId: "T6", target: "r6" }, skip: true },

  // The DQ-64 attach-loop re-offers, in seat order; the reads carry the serving
  // follow-up on their declines (both direct — owned collections read straight).
  { expect: { templateId: "T6", target: "r1" }, answer: { choice: "nothing-else" } },
  { expect: { templateId: "T6", target: "r2" }, answer: { choice: "nothing-else", readFrom: "self" } },
  { expect: { templateId: "T6", target: "r3" }, answer: { choice: "nothing-else" } },
  { expect: { templateId: "T6", target: "r4" }, answer: { choice: "nothing-else", readFrom: "self" } },

  // The DQ-61 chain-drain re-offer: one intent is the whole session — close the round so
  // the invariant-6-deferred grouping can dispatch.
  { expect: { templateId: "T2" }, answer: { done: true } },

  // Formation, answer 1 of 2 (target = r1, the earliest unbound requirement): the heading,
  // both checklists (each binding its section's pair — card:req-fanin), and the composite
  // binding ONLY its own r7 (DQ-49 ruling 5 — containment is T12's slots, not grouping).
  // The add-forms CANNOT ride this answer: r1 (and r3) would sit in two groups whose type
  // subsets overlap, which the DQ-64 partition bound rejects.
  {
    expect: { templateId: "T15", target: "r1" },
    answer: {
      groups: [
        { componentId: "c-heading", name: "page title — the heading above the tabbed section", requirementIds: ["r5"] },
        {
          componentId: "c-chores",
          name: "chores checklist — see, check off, and remove chores",
          requirementIds: ["r1", "r2"],
        },
        {
          componentId: "c-groceries",
          name: "groceries checklist — see, check off, and remove groceries",
          requirementIds: ["r3", "r4"],
        },
        {
          componentId: "c-tabs",
          name: "tabbed section — two labeled tabs (Chores / Groceries), exactly one panel visible at a time",
          requirementIds: ["r7"],
        },
      ],
    },
  },
  // Formation, answer 2 of 2 — dispatched on r6, the one still-unbound requirement (its
  // skip queued this seat): the two add-forms split off their do-data halves (the #2
  // checklist+form shape). r6 itself stays unbound — nothing could bind it; the gate
  // settles it below.
  {
    expect: { templateId: "T15", target: "r6" },
    answer: {
      groups: [
        { componentId: "c-add-chore", name: "add a chore", requirementIds: ["r1"] },
        { componentId: "c-add-grocery", name: "add a grocery item", requirementIds: ["r3"] },
      ],
    },
  },

  // Realizations, in formation order.
  {
    expect: { templateId: "T12", target: "c-heading" },
    answer: { realization: "contentNodes", contentNodes: [{ type: "heading", text: "Home hub" }] },
  },
  {
    expect: { templateId: "T12", target: "c-chores" },
    answer: {
      realization: "componentType",
      componentType: "checklist",
      componentConfig: { labelField: "name", checkedField: "status", checkedValue: "done", uncheckedValue: "open" },
    },
  },
  {
    expect: { templateId: "T12", target: "c-groceries" },
    answer: {
      realization: "componentType",
      componentType: "checklist",
      componentConfig: { labelField: "name", checkedField: "status", checkedValue: "bought", uncheckedValue: "needed" },
    },
  },
  // THE COMPOSITE (DQ-49, first exercise): a thin reference to the community tabs
  // definition, whose consulted contract drove this slot-filling answer — two
  // component-shaped panel slots, each an ORDERED list (checklist above add-form), and two
  // value-shaped label slots (contract fills, distinct from DQ-46 freestanding content).
  // The mutate's bookkeeping would strip the four children from any view's top level —
  // placement is still deferred, so they simply never enter it — and their slot seats
  // count as placed from here on.
  {
    expect: { templateId: "T12", target: "c-tabs" },
    answer: {
      realization: "inlay",
      inlayComponentRef: "at://did:plc:templatehub/community.appspec.inlay/tabs",
      // The definition as the UI would hand it in (ui-spec § 3 item 6): its four slots.
      definition: {
        slots: [
          { name: "tab1Label", takes: "value" },
          { name: "tab1Panel", takes: "components" },
          { name: "tab2Label", takes: "value" },
          { name: "tab2Panel", takes: "components" },
        ],
      },
      slots: {
        tab1Label: { value: "Chores" },
        tab1Panel: { componentIds: ["c-chores", "c-add-chore"] },
        tab2Label: { value: "Groceries" },
        tab2Panel: { componentIds: ["c-groceries", "c-add-grocery"] },
      },
    },
  },
  // T15 answer 1 shaped a pure-do-ui group (c-tabs/r7) beside read groups, so the engine
  // queued the species-B wire question at the input seat (DQ-58(b)) — it dispatches here,
  // after answer 1's own T12 sweep. The honest answer is the decline: tab switching is the
  // composite's internal behavior, not a value driving a sibling read (no parameterizes
  // anywhere in the fixture). Ledger-only.
  { expect: { templateId: "T11", target: "c-tabs" }, answer: { species: "drill-down", open: false } },
  {
    expect: { templateId: "T12", target: "c-add-chore" },
    answer: { realization: "componentType", componentType: "form" },
  },
  {
    expect: { templateId: "T12", target: "c-add-grocery" },
    answer: { realization: "componentType", componentType: "form" },
  },

  // The view pass: with the four children slot-placed, only c-heading and c-tabs are
  // unassigned — the one-view default places both (view:single), and the sibling T20
  // goes stale. componentIds is the page's TOP LEVEL only (DQ-49 ruling 4).
  {
    expect: { templateId: "T20", target: "c-heading" },
    answer: {
      decision: "keep-default",
      viewId: "v-hub",
      viewName: "home hub — the page title above the tabbed Chores / Groceries section",
    },
  },

  // The builder asks to generate (DQ-63 block above): T19's gate surfaces exactly r6 —
  // unbound, and honestly so. "It's already covered" records the DQ-47 mark's first
  // honest claim: the separation is a structural property of the data model (two distinct
  // collections, each component binding exactly one), not producible data.
  { event: "request-generation" },
  {
    expect: { templateId: "T19", target: "r6" },
    answer: { subject: "requirement", action: "already-covered" },
  },
  // The order card (experiment-log entry 32): skipped, so the order stays as it is.
  { expect: { templateId: "T20", target: "v-hub.order:c-heading,c-tabs" }, skip: true },
];

describe("replay #20 — tabbed home hub", () => {
  it("replays to quiescence and matches the committed fixture in full", () => {
    const { emitted, expected } = replayFixture("20-tabbed-home-hub", script);
    expect(emitted).toEqual(expected);
  });
});
