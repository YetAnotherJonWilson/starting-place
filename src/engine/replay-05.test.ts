/**
 * Milestone 5 (C4 step 3): replay fixture #5 — bluesky feed viewer — through the real
 * engine and compare the emission to the committed `.appspec.json`.
 *
 * #5 is the suite's first pass over the existing-lexicon arm: T6's `already-on-network`
 * choice (the published `app.bsky.feed.post` lexicon, NSID-only binding — DQ-48/DQ-19;
 * no T7/T8/T9 data-modeling runs, the type is created with empty fields and no
 * cardinality), the network/external read declaration at T16 (reads refactor — was
 * `topology:"read-appview"` at T13), and
 * the DQ-19 declared projection — an existing-lexicon type's `fields[]` (and its
 * snapshotted cardinality, finding 15) accreted at T12 from what the binding component
 * projects. The integrated component follows the DQ-53 forward shape: `c-feed-viewer`
 * forms at a1 over the handle input (r1, open-terminal per DQ-20), is placed by the
 * one-view T20 keep-default, and a2's read (r2) joins it (consumer-cardinality — the
 * input is the parameter-entry affordance of the feed read), re-opening T12.
 *
 * Authoring this replay forced one same-day ruling: **DQ-56** (2026-08-14) — the DQ-19
 * pick payload rides ANY data-binding realization, so T12's `open` variant carries
 * `lexiconFieldPicks` too (before the ruling, picks were restricted to
 * `componentType`/`inlay`, leaving `dt-post`'s fields/cardinality unreachable and the
 * document unemittable — the engine's own completeness check named the hole). Finding
 * 11 is caveated, not overturned: `openDescription` stays the open realization's entire
 * RENDER content; the pick payload is type-side authoring. The projection rides the
 * re-asked T12 after r2's join, the step where dt-post first binds.
 *
 * User events (DQ-63): new-line-of-thought ×1 — the builder volunteering the feed-read
 * intent (a2) after round 1's "that's everything" exit. No TIMING-sensitive events.
 */

import { describe, expect, it } from "vitest";
import { replayFixture, type ReplayStep } from "./replay";

const FEED_VIEWER_DESCRIPTION = "a handle/feed input atop the list of that account's posts";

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

  // a1 — the handle input → r1 (do-ui: no PDS data is created, the user picks). The
  // integrated component forms here over the input alone; a2's read joins it (DQ-53).
  { expect: { templateId: "T2" }, answer: { id: "a1", text: "The user picks a handle." } },
  { expect: { templateId: "T3", target: "a1" }, answer: { substrate: "non-data", actor: "user" } },
  {
    expect: { templateId: "T3.5", target: "a1" },
    answer: { mode: "keep-as-one", requirements: [{ id: "r1", description: "pick a handle/feed to view" }] },
  },
  { expect: { templateId: "T4", target: "r1" }, answer: { description: "pick a handle/feed to view" } },
  // DQ-61: each round exits wizard-led intake at the chain-drain re-offer; the second
  // intent arrives late by design here (#5 is the formation-time compound + DQ-53
  // join), so it re-enters through the explicit new-line-of-thought event.
  { expect: { templateId: "T2" }, answer: { done: true } },
  {
    expect: { templateId: "T15", target: "r1" },
    answer: { groups: [{ componentId: "c-feed-viewer", name: "feed viewer", requirementIds: ["r1"] }] },
  },
  // An input-atop-a-list is a compound the closed componentType set has no primitive
  // for — open, accepted as terminal (DQ-20).
  {
    expect: { templateId: "T12", target: "c-feed-viewer" },
    answer: { realization: "open", description: FEED_VIEWER_DESCRIPTION, acceptAsTerminal: true },
  },
  // One screen is the faithful minimal model — the one-view keep-default places the
  // component now; placement stands across the later join (DQ-53).
  {
    expect: { templateId: "T20", target: "c-feed-viewer" },
    answer: { decision: "keep-default", viewId: "v-feed", viewName: "feed viewer" },
  },

  // a2 — the feed read → r2 (read: posts are records, the app reads and displays).
  { event: "new-line-of-thought" },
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
  // The already-on-network arm (DQ-48): NSID-only binding — the type is created with
  // empty fields[] and no cardinality (both accrete at T12 per DQ-19 / finding 15). The
  // external publisher's own aggregation still answers "direct" (T6 note).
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
  // the decline carries the whose-records follow-up (once per read, at the loop's end):
  // posts come from the whole NETWORK, answered by someone else's API.
  { expect: { templateId: "T6", target: "r2" }, answer: { choice: "nothing-else", readFrom: "network" } },
  // The routed T16 records the EXTERNAL contract (was topology:"read-appview"): nothing
  // is authored; the old shape never named the service/method, so translation leaves
  // answeredBy's servedBy/method slots empty — the surfaced gap, not an invention.
  {
    expect: { templateId: "T16", target: "r2" },
    answer: {
      readId: "read-posts",
      returns: { dataTypeId: "dt-post", list: true },
      answeredBy: { contract: "external" },
    },
  },
  // Consumer-cardinality: the handle input has a single consumer and no purpose of its
  // own, so r2 JOINS c-feed-viewer (DQ-53) — bindings merge in dt-post, T12 re-asks.
  { expect: { templateId: "T2" }, answer: { done: true } },
  {
    expect: { templateId: "T15", target: "r2" },
    answer: { groups: [], joins: [{ componentId: "c-feed-viewer", requirementIds: ["r2"] }] },
  },
  // The re-asked T12 re-confirms the same open realization AND carries the DQ-19
  // projection (DQ-56): the consulted lexicon's picked fields (`text` text required,
  // `createdAt` date required) plus the snapshotted cardinality ("collection", from the
  // ordinary tid record key — finding 15).
  {
    expect: { templateId: "T12", target: "c-feed-viewer" },
    answer: {
      realization: "open",
      description: FEED_VIEWER_DESCRIPTION,
      acceptAsTerminal: true,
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
];

describe("replay #5 — bluesky feed viewer", () => {
  it("replays to quiescence and matches the committed fixture in full", () => {
    const { emitted, expected } = replayFixture("05-bluesky-feed-viewer", script);
    expect(emitted).toEqual(expected);
  });
});
