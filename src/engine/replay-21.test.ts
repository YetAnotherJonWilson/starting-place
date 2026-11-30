/**
 * Milestone 5 (C4 step 3): replay fixture #21 — feed viewer, built as two components,
 * then merged — through the real engine and compare the emission to the committed
 * `.appspec.json`.
 *
 * #21 is the same app as #5 (the Bluesky feed viewer) built the OTHER legitimate way:
 * two separate components — c-handle-picker (a no-data do-ui input, open-terminal per
 * DQ-20) and c-feed (a list over the existing-lexicon dt-post, carrying the DQ-19/
 * finding-15 projection) — wired by the T11 species-B `parameterizes` edge, both placed
 * on the one view, then wrapped by the DQ-57 `combine-components` user event into the
 * first `componentType: "group"` (c-feed-viewer, id minted from the event's name; one
 * ordered `children` slot; binds no requirement; the children and their edge survive
 * intact; the session drains straight to emission — `answers[]` stays a1/a2).
 *
 * Authoring this replay forced one two-facet ruling: **DQ-58** (queued 2026-08-15,
 * ratified 2026-08-16 — decisions.md). (a) Worklist invariant 6 — T15 waits while any T2
 * is pending (the invariant-4 mirror), plus the answered-T2 chain hand-off (T2 is the
 * chain source) — defers grouping while a second intent is on the way, so ONE T15,
 * dispatched on a1's chain (target r1), forms both components after both intents' chains
 * drain. Since DQ-61 (2026-08-17) the pending T2 is the wizard-led chain-drain re-offer —
 * no unprompted new-line-of-thought event needed — and the round closes with the
 * re-offer's "that's everything" exit before T15 dispatches. (b) The engine's T15→T11 explicit route targets the queued
 * species-B item at the INPUT component (the answer's pure do-ui group) — T11's trigger
 * computes species-A (list) targets only — and `routed` items are exempt from stale
 * removal, so the input-targeted ask survives the T12 syncs and its answer writes
 * `c-handle-picker.parameterizes = "c-feed"` where the fixture has it.
 *
 * User events (DQ-63): combine-components ×1 — the example's purpose, inherently
 * user-initiated (DQ-57 ruling 1): the builder merges the two placed components; fires
 * after both are placed, occurrence only. No TIMING-sensitive events — the mid-chain
 * new-line-of-thought whose timing once made this fixture reachable (the fragility that
 * raised DQ-63) was dissolved by the DQ-61 re-script: a2 rides the wizard's own
 * chain-drain re-offer.
 */

import { describe, expect, it } from "vitest";
import { replayFixture, type ReplayStep } from "./replay";

const script: ReplayStep[] = [
  // Intake.
  { expect: { templateId: "T0" }, answer: { fit: "core" } },
  {
    expect: { templateId: "T1" },
    answer: {
      archetype: "know-led",
      name: "Bluesky Feed Viewer",
      description:
        "Shows posts from a chosen Bluesky handle/feed, read from the public Bluesky appview. Owns no data.",
    },
  },

  // a1 — the handle input → r1 (do-ui: no PDS data, the user picks). No event needed to
  // signal the second intent (DQ-61): a1's answer queues the chain-drain re-offer, which
  // captures a2 the moment a1's chain drains — the wizard-led form of the deferral the
  // old new-line-of-thought interrupt provided.
  { expect: { templateId: "T2" }, answer: { id: "a1", text: "The user picks a handle." } },
  { expect: { templateId: "T3", target: "a1" }, answer: { substrate: "non-data", actor: "user" } },
  {
    expect: { templateId: "T3.5", target: "a1" },
    answer: { mode: "keep-as-one", requirements: [{ id: "r1", description: "pick a handle/feed to view" }] },
  },
  { expect: { templateId: "T4", target: "r1" }, answer: { description: "pick a handle/feed to view" } },

  // Invariant 6 (DQ-58(a)): a1's pending T15 waits behind the open T2, so the second
  // intent is captured next; the answered T2 hands the floor to a2's chain.

  // a2 — the feed read → r2. The already-on-network arm (DQ-48): NSID-only binding,
  // empty fields[] and no cardinality (both accrete at T12 per DQ-19 / finding 15); the
  // external publisher's own aggregation still answers "direct".
  {
    expect: { templateId: "T2" },
    answer: {
      id: "a2",
      text: "The app reads that account's posts from the public Bluesky appview and displays them.",
    },
  },
  { expect: { templateId: "T3", target: "a2" }, answer: { substrate: "data", actor: "app" } },
  {
    expect: { templateId: "T3.5", target: "a2" },
    answer: {
      mode: "keep-as-one",
      requirements: [{ id: "r2", description: "see the posts from the chosen account" }],
    },
  },
  { expect: { templateId: "T5", target: "r2" }, answer: { description: "see the posts from the chosen account" } },
  {
    expect: { templateId: "T6", target: "r2" },
    answer: {
      choice: "already-on-network",
      typeId: "dt-post",
      name: "post",
      nsid: "app.bsky.feed.post",
    },
  },
  // The DQ-64 attach-loop re-offer (no type-level question follows the attach anymore);
  // the decline carries the whose-records follow-up: the network, someone else's API.
  { expect: { templateId: "T6", target: "r2" }, answer: { choice: "nothing-else", readFrom: "network" } },
  // The routed T16 records the EXTERNAL contract (was topology:"read-appview" at T13);
  // the old shape never named the service/method — the slots stay empty.
  {
    expect: { templateId: "T16", target: "r2" },
    answer: {
      readId: "read-posts",
      returns: { dataTypeId: "dt-post", list: true },
      answeredBy: { contract: "external" },
    },
  },
  // a2's re-offer, answered "that's everything": closes wizard-led intake (DQ-61), letting
  // the invariant-6-deferred grouping dispatch, oldest answer first.
  { expect: { templateId: "T2" }, answer: { done: true } },

  // T15 — the one-vs-two ask, dispatched on a1's chain (its target is r1; the sibling
  // T15:r2 goes stale once the answer binds r2). The builder OVERRIDES the
  // consumer-cardinality pre-answer to two linked components (the co-spec's phase-1
  // directive). One answer, both groups: that is what queues T11 species B, and the
  // formation copies r2's edge onto c-feed's bindings (dataTypeIds: ["dt-post"]).
  {
    expect: { templateId: "T15", target: "r1" },
    answer: {
      groups: [
        { componentId: "c-handle-picker", name: "handle picker", requirementIds: ["r1"] },
        { componentId: "c-feed", name: "feed", requirementIds: ["r2"] },
      ],
    },
  },
  // The DQ-20 shape for a no-data do-ui input realized separately: open, accepted as
  // terminal (open sets no origin).
  {
    expect: { templateId: "T12", target: "c-handle-picker" },
    answer: { realization: "open", description: "a handle/feed input", acceptAsTerminal: true },
  },
  // A plain list over dt-post — the render derives (no componentConfig; the #1
  // precedent). The same answer carries the DQ-19 projection and the finding-15
  // cardinality snapshot (DQ-56) — here on the first ask, where dt-post first binds.
  {
    expect: { templateId: "T12", target: "c-feed" },
    answer: {
      realization: "componentType",
      componentType: "list",
      lexiconFieldPicks: [
        {
          dataTypeId: "dt-post",
          fields: [
            { name: "text", type: "text", required: true },
            { name: "createdAt", type: "date", required: true },
          ],
          cardinality: "collection",
        },
      ],
    },
  },
  // T11 species B (routed by T15's two-linked-components answer at the input — DQ-58(b)):
  // the input's value feeds the sibling read in place — nothing navigates.
  {
    expect: { templateId: "T11", target: "c-handle-picker" },
    answer: { species: "input-to-read", readComponentId: "c-feed" },
  },
  // T11 species A (c-feed is a list over a collection type): "nothing" — one view, no
  // drill-down (session ledger, no mutation).
  { expect: { templateId: "T11", target: "c-feed" }, answer: { species: "drill-down", open: false } },
  // One view holding everything, authoring order = co-spec order (input above list).
  {
    expect: { templateId: "T20", target: "c-handle-picker" },
    answer: { decision: "keep-default", viewId: "v-feed", viewName: "feed viewer" },
  },

  // Phase 2 — the DQ-57 combine event. Not answer-borne (no a3, no T2): the builder
  // points at the two placed components and names the group; the script hands in the
  // fixture's group id, c-feed-viewer, as it hands in every other id; the engine wraps
  // both in the group's ordered children slot (prior view order — input first), puts the
  // group in the earlier child's view position, and asks nothing. No T12 re-fires; the
  // session drains to quiescence and emits.
  { event: "combine-components", firstId: "c-handle-picker", secondId: "c-feed", name: "feed viewer", id: "c-feed-viewer" },
];

describe("replay #21 — feed viewer component merge", () => {
  it("replays to quiescence and matches the committed fixture in full", () => {
    const { emitted, expected } = replayFixture("21-feed-viewer-component-merge", script);
    expect(emitted).toEqual(expected);
  });
});
