/**
 * Milestone 5 (C4 step 3): replay fixture #6 — public reviews board — through the real
 * engine and compare the emission to the committed `.appspec.json`.
 *
 * #6 is the suite's first pass over the declared-reads layer (reads refactor: was the
 * methods layer): T16's network read with a DECLARED contract (T6's whose-records
 * follow-up routing "everyone on the network" — was served:"appview")
 * and BOTH `parameterizes` species (DQ-24): the place-list → place-detail drill-down
 * (view target) and the place-search → in-place-results input-to-read edge (component
 * target, T11 species B via DQ-58(b)'s two-linked T15 route). First exercises of the
 * 2026-08 rulings the original draft parked on:
 *   - DQ-59: a3's break-down carries `attachRequirementIds: ["r2"]` — the aggregated
 *     reviews read is already on the books, so r2's provenance accretes ["a2","a3"]
 *     without re-running its chain.
 *   - DQ-60 (all three T16 arms): the default authoring arm carries `description` and
 *     writes BOTH read edges itself (requirement `readIds` + the formed component's
 *     `bindings.readIds`); r6's repeat serving answers `{arm:"existing"}` — edges only,
 *     no duplicate m-get-places node; and `getReviewsForPlace` is authored honestly
 *     WITHOUT input at a2 (dt-place doesn't exist yet — no forward references), the empty
 *     slot filled later by the fifth user event's `{arm:"fill"}` T16, targeted at the
 *     READ id.
 * Reads refactor additions: the structural T14 fires for BOTH types — dt-review right
 * after its network read lands (a2), dt-place only in a4 when r7's attach makes it
 * written too — each answering "each record distinct" (per-record), a question the old
 * flow never put to aggregated single-writer types.
 * The cross-repo `place` reference (DQ-22) rides the DQ-52 revisit-fields event once
 * dt-place exists; c-place-detail follows the DQ-53 forward shape (formed at a2 over the
 * reviews read, joined by a3's place-info requirement, T12 re-asked).
 *
 * User events (DQ-63): new-line-of-thought ×3 — the builder volunteering each next intent
 * (a2–a4) after a round's "that's everything" exit (DQ-61 wizard-led intake);
 * revisit-fields(dt-review) ×1 — going back to give reviews their cross-repo `place`
 * reference (precondition: dt-place exists; any later moment emits the same document);
 * revisit-read(m-get-reviews-for-place) ×1 — the builder returns to declare the query's
 * place parameter, which could not be named when the read was authored
 * (precondition: dt-place is modeled; any later moment emits the same document). No
 * TIMING-sensitive events.
 */

import { describe, expect, it } from "vitest";
import { replayFixture, type ReplayStep } from "./replay";

const DETAIL_DESCRIPTION =
  "a place's info plus all its reviews (an info header atop a reviews list)";
const SEARCH_DESCRIPTION =
  "a name input for finding an existing place before adding a new one (search-before-create)";

const script: ReplayStep[] = [
  // Intake.
  { expect: { templateId: "T0" }, answer: { fit: "core" } },
  {
    expect: { templateId: "T1" },
    answer: {
      archetype: "mixed",
      name: "Public Reviews Board",
      description:
        "Anyone can review a place (a cafe, a venue) by writing a rating + comment to their own repo; the app shows all reviews of a given place, aggregated across everyone via an appview. Browse a list of places, open one to see its reviews, and write your own — searching existing places before adding a new one.",
    },
  },

  // a1 — write a review → r1 (do-data) → dt-review. The cross-repo `place` reference
  // (DQ-22) is NOT authored here — dt-place doesn't exist yet; it rides the DQ-52
  // revisit event after a3's chain.
  {
    expect: { templateId: "T2" },
    answer: {
      id: "a1",
      text: "Anyone can review a place (a cafe, a venue): write a rating + comment to their own repo.",
    },
  },
  { expect: { templateId: "T3", target: "a1" }, answer: { substrate: "data", actor: "user" } },
  {
    expect: { templateId: "T3.5", target: "a1" },
    answer: {
      mode: "keep-as-one",
      requirements: [{ id: "r1", description: "write a review (rating + comment) for a place" }],
    },
  },
  {
    expect: { templateId: "T4", target: "r1" },
    answer: { description: "write a review (rating + comment) for a place" },
  },
  { expect: { templateId: "T6", target: "r1" }, answer: { choice: "new" } },
  { expect: { templateId: "T7", target: "r1" }, answer: { several: true } },
  { expect: { templateId: "T8", target: "r1" }, answer: { id: "dt-review", name: "Review" } },
  {
    expect: { templateId: "T9", target: "dt-review" },
    answer: { fieldName: "score", required: true, fieldType: "number" },
  },
  // Single-writer (DQ-21): each author owns their review; the aggregation is per-query
  // (methods[].served), not a type topology.
  { expect: { templateId: "T17", target: "dt-review" }, answer: { kind: "manual" } },
  {
    expect: { templateId: "T9", target: "dt-review" },
    answer: { fieldName: "comment", required: true, fieldType: "text" },
  },
  { expect: { templateId: "T9", target: "dt-review" }, answer: { done: true } },
  // The DQ-64 attach-loop re-offer, having ridden out the modeling sub-flow.
  { expect: { templateId: "T6", target: "r1" }, answer: { choice: "nothing-else" } },
  // a1's chain-drain re-offer (DQ-61), answered "that's everything": the exit lets the
  // invariant-6-deferred grouping dispatch.
  { expect: { templateId: "T2" }, answer: { done: true } },
  {
    expect: { templateId: "T15", target: "r1" },
    answer: {
      groups: [
        {
          componentId: "c-write-review",
          name: "write-review form — reachable from place detail; Review.place is set to the place in context",
          requirementIds: ["r1"],
        },
      ],
    },
  },
  {
    expect: { templateId: "T12", target: "c-write-review" },
    answer: { realization: "componentType", componentType: "form" },
  },
  { expect: { templateId: "T20", target: "c-write-review" }, answer: { decision: "split", views: [] } },

  // a2 — the aggregated reviews read → r2 (read, served by the appview query).
  { event: "new-line-of-thought" },
  {
    expect: { templateId: "T2" },
    answer: { id: "a2", text: "The app shows all reviews of a given place, aggregated across everyone." },
  },
  { expect: { templateId: "T3", target: "a2" }, answer: { substrate: "data", actor: "app" } },
  {
    expect: { templateId: "T3.5", target: "a2" },
    answer: {
      mode: "keep-as-one",
      requirements: [{ id: "r2", description: "show all reviews of a given place, aggregated across everyone" }],
    },
  },
  {
    expect: { templateId: "T5", target: "r2" },
    answer: { description: "show all reviews of a given place, aggregated across everyone" },
  },
  {
    expect: { templateId: "T6", target: "r2" },
    answer: { choice: "existing", dataTypeId: "dt-review" },
  },
  // The read-serving follow-up (finding 13; DQ-64 timing — once per read, on the decline):
  // gathered across everyone → T16 (appview).
  {
    expect: { templateId: "T6", target: "r2" },
    answer: { choice: "nothing-else", readFrom: "network" },
  },
  // T16 authoring arm (DQ-60): description re-supplied; NO input — dt-place doesn't exist
  // yet (no forward references), so the parameter rides the revisit-method fill below.
  // Chain-tagged, so it drains ahead of the pending T2 re-offer (rule 2); c-place-detail
  // is not yet formed, so only r2.methodIds is written here — T15's copy rule lands the
  // component side (DQ-60 2b, order-independent).
  {
    expect: { templateId: "T16", target: "r2" },
    answer: {
      readId: "m-get-reviews-for-place",
      name: "getReviewsForPlace",
      description:
        "Aggregate all reviews of a given place, across every user's repo. The cross-repo merge is implementation (meta-pattern); the method declares only the I/O shape.",
      returns: { dataTypeId: "dt-review", list: true },
      answeredBy: { contract: "declared" },
    },
  },
  // Reads refactor: the identity question re-triggers STRUCTURALLY — dt-review is
  // written (r1) and now read beyond self (the network read above). Reviews answer
  // "each record distinct": per-record, a question the old flow never put to them.
  { expect: { templateId: "T14", target: "dt-review" }, answer: { collaborate: false } },
  { expect: { templateId: "T2" }, answer: { done: true } },
  {
    expect: { templateId: "T15", target: "r2" },
    answer: { groups: [{ componentId: "c-place-detail", name: "place detail", requirementIds: ["r2"] }] },
  },
  // Open, accepted as terminal (finding 11): an info-header-atop-a-reviews-list compound.
  {
    expect: { templateId: "T12", target: "c-place-detail" },
    answer: { realization: "open", description: DETAIL_DESCRIPTION, acceptAsTerminal: true },
  },
  { expect: { templateId: "T20", target: "c-place-detail" }, answer: { decision: "split", views: [] } },

  // a3 — the browsable place list + the place's info → r3, r4 (break-down) → dt-place.
  // The "plus all its reviews" clause is the ALREADY-BUILT r2: the attach arm (DQ-59)
  // accretes a3 onto r2.answerIds — no node, no re-run.
  { event: "new-line-of-thought" },
  {
    expect: { templateId: "T2" },
    answer: {
      id: "a3",
      text: "The app's home is a browsable list of places, aggregated across repos; selecting a place opens its detail view (the place's info plus all its reviews).",
    },
  },
  { expect: { templateId: "T3", target: "a3" }, answer: { substrate: "data", actor: "app" } },
  {
    expect: { templateId: "T3.5", target: "a3" },
    answer: {
      mode: "break-down",
      requirements: [
        { id: "r3", type: "read", description: "browse the list of places (aggregated across repos)" },
        { id: "r4", type: "read", description: "see a place's info" },
      ],
      attachRequirementIds: ["r2"],
    },
  },
  {
    expect: { templateId: "T6", target: "r3" },
    answer: { choice: "new" },
  },
  { expect: { templateId: "T7", target: "r3" }, answer: { several: true } },
  { expect: { templateId: "T8", target: "r3" }, answer: { id: "dt-place", name: "Place" } },
  {
    expect: { templateId: "T9", target: "dt-place" },
    answer: { fieldName: "name", required: true, fieldType: "text" },
  },
  // Owned data (DQ-22): created once, referenced cross-repo, never co-edited.
  { expect: { templateId: "T17", target: "dt-place" }, answer: { kind: "manual" } },
  { expect: { templateId: "T9", target: "dt-place" }, answer: { done: true } },
  // A place's info is a direct read of the owned Place record — no method.
  {
    expect: { templateId: "T6", target: "r4" },
    answer: { choice: "existing", dataTypeId: "dt-place" },
  },
  // The DQ-64 declines, in re-offer seat order (r3's rode out the family; r4's follows
  // its attach); each read's decline carries its serving follow-up — r3's routes T16.
  {
    expect: { templateId: "T6", target: "r3" },
    answer: { choice: "nothing-else", readFrom: "network" },
  },
  {
    expect: { templateId: "T6", target: "r4" },
    answer: { choice: "nothing-else", readFrom: "self" },
  },
  // getPlaces authored once, here (chain-tagged, ahead of the re-offer); r6's serving
  // rebinds it below via the bind-existing arm. r3.methodIds is written now; T15's copy
  // rule lands c-place-list's bindings side at formation.
  {
    expect: { templateId: "T16", target: "r3" },
    answer: {
      readId: "m-get-places",
      name: "getPlaces",
      description:
        "Aggregate every user's Place records into one browsable list, across repos. Also the source for the in-place place-search results.",
      returns: { dataTypeId: "dt-place", list: true },
      answeredBy: { contract: "declared" },
    },
  },
  // No T14 for dt-place yet: the structural trigger needs the type WRITTEN too, and its
  // do-data requirement (r7, "add a new place") only arrives in a4 — the question fires
  // there, the moment both halves hold.
  { expect: { templateId: "T2" }, answer: { done: true } },
  {
    expect: { templateId: "T15", target: "r3" },
    answer: {
      groups: [
        {
          componentId: "c-place-list",
          name: "place list — the home view's browsable list of all places, served by the getPlaces appview aggregation",
          requirementIds: ["r3"],
        },
      ],
    },
  },
  // r4 JOINS c-place-detail (DQ-53) — the req-fanin component; T12 re-asks below.
  {
    expect: { templateId: "T15", target: "r4" },
    answer: { groups: [], joins: [{ componentId: "c-place-detail", requirementIds: ["r4"] }] },
  },
  {
    expect: { templateId: "T12", target: "c-place-list" },
    answer: { realization: "componentType", componentType: "list" },
  },
  // The re-asked T12 after r4's join — same open realization re-confirmed (DQ-53 cost).
  {
    expect: { templateId: "T12", target: "c-place-detail" },
    answer: { realization: "open", description: DETAIL_DESCRIPTION, acceptAsTerminal: true },
  },
  // The drill-down (T11 species A / view target, DQ-24) creates the detail view directly.
  {
    expect: { templateId: "T11", target: "c-place-list" },
    answer: {
      species: "drill-down",
      open: true,
      detailViewId: "v-place-detail",
      detailViewName: "place detail — a selected place's info, its aggregated reviews, and the write-review affordance",
    },
  },
  { expect: { templateId: "T20", target: "c-place-list" }, answer: { decision: "split", views: [] } },

  // The evolution events, now that dt-place exists. (1) DQ-52: revisit dt-review and
  // author the cross-repo `place` reference (DQ-22, the slate's first).
  { event: "revisit-fields", dataTypeId: "dt-review" },
  {
    expect: { templateId: "T9", target: "dt-review" },
    answer: { fieldName: "place", required: true, fieldType: "reference", refTarget: "dt-place" },
  },
  { expect: { templateId: "T9", target: "dt-review" }, answer: { done: true } },
  // (2) DQ-60's fifth event, the DQ-52 mirror: revisit getReviewsForPlace and fill its
  // empty input slot — the T16 ask targets the METHOD, and fill-empty-only holds. Typed
  // inputs (2026-09-04): the parameter is a named record-typed entry of `inputs[]`.
  { event: "revisit-read", readId: "m-get-reviews-for-place" },
  {
    expect: { templateId: "T16", target: "m-get-reviews-for-place" },
    answer: { arm: "fill", inputs: [{ name: "place", type: { dataTypeId: "dt-place" } }] },
  },

  // a4 — search-before-create: r5 (do-ui search), r6 (read, in-place results), r7
  // (do-data, add a new place).
  { event: "new-line-of-thought" },
  {
    expect: { templateId: "T2" },
    answer: {
      id: "a4",
      text: "To add a review for a place not yet listed, the user searches existing places first (a search input filtering an in-place results list); if none match, they add a new place.",
    },
  },
  { expect: { templateId: "T3", target: "a4" }, answer: { fanOut: ["do-ui", "read", "do-data"] } },
  {
    expect: { templateId: "T3.5", target: "a4" },
    answer: {
      mode: "break-down",
      requirements: [
        { id: "r5", type: "do-ui", description: "search existing places by name" },
        { id: "r6", type: "read", description: "see the places matching the search (in-place results)" },
        { id: "r7", type: "do-data", description: "add a new place" },
      ],
    },
  },
  {
    expect: { templateId: "T6", target: "r6" },
    answer: { choice: "existing", dataTypeId: "dt-place" },
  },
  { expect: { templateId: "T6", target: "r7" }, answer: { choice: "existing", dataTypeId: "dt-place" } },
  // The structural T14 fires HERE: r7's attach makes dt-place written, and the getPlaces
  // network read already draws it beyond self. Family, so it defers the chain's T6
  // re-offers. A Place is created once and referenced, never co-edited: per-record.
  { expect: { templateId: "T14", target: "dt-place" }, answer: { collaborate: false } },
  // The DQ-64 declines; r6's carries its whose-records follow-up (network → T16 below).
  {
    expect: { templateId: "T6", target: "r6" },
    answer: { choice: "nothing-else", readFrom: "network" },
  },
  { expect: { templateId: "T6", target: "r7" }, answer: { choice: "nothing-else" } },
  // The bind-existing arm (DQ-60 1a): the same getPlaces aggregation serves the in-place
  // results — edge only (r6.methodIds; c-place-results doesn't exist yet, so T15's copy
  // rule lands its bindings side), no node.
  { expect: { templateId: "T16", target: "r6" }, answer: { arm: "existing", readId: "m-get-places" } },
  { expect: { templateId: "T2" }, answer: { done: true } },
  // Two linked components (consumer-cardinality): the search has an independent purpose
  // in the write path (search-before-create dedup), so input and results stay separate.
  // The two-linked answer routes the species-B T11 at the pure do-ui group's component
  // (DQ-58(b)) — the queued item survives the T12 sweeps.
  {
    expect: { templateId: "T15", target: "r5" },
    answer: {
      groups: [
        { componentId: "c-place-search", name: "place search", requirementIds: ["r5"] },
        {
          componentId: "c-place-results",
          name: "place results — the in-place list of places matching the search; if none match, the user adds a new place",
          requirementIds: ["r6", "r7"],
        },
      ],
    },
  },
  // Open, accepted as terminal: a no-data do-ui input (DQ-20).
  {
    expect: { templateId: "T12", target: "c-place-search" },
    answer: { realization: "open", description: SEARCH_DESCRIPTION, acceptAsTerminal: true },
  },
  {
    expect: { templateId: "T12", target: "c-place-results" },
    answer: { realization: "componentType", componentType: "list" },
  },
  // T11 species B (component target, DQ-24 — the #5 debt, genuinely exercised): the
  // search input's value parameterizes the in-place results read — nothing navigates.
  {
    expect: { templateId: "T11", target: "c-place-search" },
    answer: { species: "input-to-read", readComponentId: "c-place-results" },
  },
  // T11 species A on the results list itself: nothing — ledger-only (finding 10).
  {
    expect: { templateId: "T11", target: "c-place-results" },
    answer: { species: "drill-down", open: false },
  },
  { expect: { templateId: "T20", target: "c-place-search" }, answer: { decision: "split", views: [] } },
  // The view-forming pass: home (browse + search-before-create) and the drill-down's
  // detail view (info + reviews + the write affordance).
  {
    expect: { templateId: "T20", target: "c-place-results" },
    answer: {
      decision: "split",
      views: [
        {
          id: "v-home",
          name: "home — the browsable list of places, plus search-before-create (search existing places, add a new one if none match)",
          componentIds: ["c-place-list", "c-place-search", "c-place-results"],
        },
        {
          id: "v-place-detail",
          name: "place detail — a selected place's info, its aggregated reviews, and the write-review affordance",
          componentIds: ["c-place-detail", "c-write-review"],
        },
      ],
    },
  },
  // ≥2 views unlocked T10 back at a3's drill-down; the co-spec describes no chrome —
  // declined (DQ-34).
  // The order card (experiment-log entry 32): skipped, so the order stays as it is.
  { expect: { templateId: "T20", target: "v-place-detail.order:c-place-detail,c-write-review" }, skip: true },
  // The order card (experiment-log entry 32): skipped, so the order stays as it is.
  { expect: { templateId: "T20", target: "v-home.order:c-place-list,c-place-results,c-place-search" }, skip: true },
  { expect: { templateId: "T10" }, answer: { decision: "decline" } },
];

describe("replay #6 — public reviews board", () => {
  it("replays to quiescence and matches the committed fixture in full", () => {
    const { emitted, expected } = replayFixture("06-reviews-board", script);
    expect(emitted).toEqual(expected);
  });
});
