/**
 * Milestone 5 (C4 step 3): replay fixture #9 — media ratings & recommendations — through
 * the real engine and compare the emission to the committed `.appspec.json`.
 *
 * #9 is the slate's capstone, re-expressed under the reads refactor: the Bluesky follow
 * list (`already-on-network` + the DQ-19 projection riding T12's `lexiconFieldPicks`) is
 * now an honest SELF read — the ratified note's #9 correction: follow records are the
 * user's own, so no reads node and no external service (the old read-appview label was
 * wrong) — composed with #6's declared-contract network read (getRatingsForMedia, was
 * `served:"appview"`), and first-exercising the genuinely-new layer on top:
 *   - the derived read (DQ-26/DQ-28): r4's decline answers `readFrom:"derived"`,
 *     routing a T16 whose authoring arm carries `derived:true`, the per-entry-from
 *     `derivesFrom` corpus (follow records from self, ratings from the network — no
 *     per-call input, the subject is the ambient current user), and an answering
 *     contract declared here, fulfilled by the referenced engine service
 *     (`answeredBy.servedBy`, DID-only — DQ-26 re-resolved 2026-06-22).
 *   - the structural T14 (reads refactor point 5): dt-rating — written and now read
 *     beyond self — answers "each record distinct" (per-record) right after its network
 *     read lands; dt-media never triggers it (its only beyond-self appearance is a
 *     derived read's returns, which draws no stored records).
 *   - the `external-id` field kind (DQ-25): dt-media's `externalId` routes T9-external-id,
 *     whose answer supplies the open-bottom `authorities` list [tmdb, isbn, musicbrainz]
 *     — the convergence key two users' ratings of the same work agree on.
 *   - a3's "when there's enough data, an algorithm matches…" is wholly the already-built
 *     r4. The fixture links it to r4 by an attach-only T3.5, which the ruling of 2026-11-27
 *     (a break-down needs two pieces, one of them new) refuses; the replay keeps a3 as a
 *     note, and compares against the fixture with a3 out of r4's provenance.
 *   - drill-down into an EXISTING view: c-recommendations' T11 names v-media-detail,
 *     already created by c-media-results' drill-down — T11 writes the edge and creates
 *     nothing (both parameterizes species over one detail view; component-reuse is NOT
 *     exercised — two edges into one view, per the fixture's stated debt).
 * a1 fans out five ways (do-data/read/do-ui/do-ui/read); r1's DQ-64 attach loop runs the
 * `new` modeling sub-flow twice (dt-media first so dt-rating's cross-repo `media` ref is
 * authorable inline — no revisit-fields needed; DQ-65 re-opens T7/T8 on the repeat), with
 * r2's and r7's attaches interleaving in re-offer seat order. Both compound surfaces
 * (c-rate-media folding r5+r1 internally, c-media-detail binding Media+Rating+method) are
 * open-terminal; the search pair rides the #6 two-linked T15 route (DQ-58(b) species B).
 *
 * User events (DQ-63): new-line-of-thought ×1 — the builder volunteering the
 * follows-and-recommendations intent (a2) after round 1's "that's everything" exit
 * (DQ-61 wizard-led intake). The a3 clause rides a2's chain-drain re-offer directly (the
 * #21 deferred shape — it qualifies the same recommendation thought), so r3/r4's grouping
 * lands after the attach. No TIMING-sensitive events.
 */

import { describe, expect, it } from "vitest";
import { replayFixture, type ReplayStep } from "./replay";

const RATE_DESCRIPTION =
  "a kind-picker (movie/music/book) then a catalog lookup, then a score+note form; creates-or-finds an owned Media keyed by externalId and writes a Rating referencing it";
const SEARCH_DESCRIPTION =
  "a title input for finding an existing owned Media before viewing its ratings";
const DETAIL_DESCRIPTION =
  "a selected media's info (kind, title) atop its ratings aggregated across everyone";
const DETAIL_VIEW_NAME =
  "media detail — a selected media's info plus its ratings aggregated across everyone";

const script: ReplayStep[] = [
  // Intake.
  { expect: { templateId: "T0" }, answer: { fit: "core" } },
  {
    expect: { templateId: "T1" },
    answer: {
      archetype: "mixed",
      name: "Media Ratings & Recommendations",
      description:
        "Record ratings of media (movies, music, books); see everyone's ratings of a given work aggregated across repos; read the people you follow on Bluesky and, when there is enough data, get recommendations matched from the ratings of similar users among those you follow. Media identity is federated to external catalogs (TMDB / ISBN / MusicBrainz) so two users rating the same work converge under one identity.",
    },
  },

  // a1 — the whole rate-and-read loop: record ratings (r1), see them aggregated (r2),
  // plus the DQ-29 co-spec-extension affordances — the rate-flow kind-picker/catalog
  // lookup (r5), the read-flow title search (r6), and its results list (r7).
  {
    expect: { templateId: "T2" },
    answer: {
      id: "a1",
      text: "An app where I can record ratings of media (movies, music, books), and other people can do the same.",
    },
  },
  { expect: { templateId: "T3", target: "a1" }, answer: { fanOut: ["do-data", "read", "do-ui"] } },
  {
    expect: { templateId: "T3.5", target: "a1" },
    answer: {
      mode: "break-down",
      requirements: [
        { id: "r1", type: "do-data", description: "record a rating of a piece of media (score + note)" },
        { id: "r2", type: "read", description: "see ratings of a given media, aggregated across everyone" },
        { id: "r5", type: "do-ui", description: "pick the media kind and look up the work in its catalog" },
        { id: "r6", type: "do-ui", description: "search owned media by title" },
        {
          id: "r7",
          type: "read",
          description: "see the media matching the search, and drill into one to view its ratings",
        },
      ],
    },
  },
  // Fan-out dispatch (rule 5): requirement order with pull-forward — the first T4 pulls
  // r5 and r6 ahead of the T5s.
  // r1's first attach — dt-media modeled FIRST so dt-rating's cross-repo `media`
  // reference (DQ-22 shape) is authorable inline in the second `new`.
  { expect: { templateId: "T6", target: "r1" }, answer: { choice: "new" } },
  { expect: { templateId: "T7", target: "r1" }, answer: { several: true } },
  { expect: { templateId: "T8", target: "r1" }, answer: { id: "dt-media", name: "Media" } },
  // The DQ-25 hybrid identity: kind discriminates which external catalog is valid — the
  // routing itself is app-level validation, not schema.
  {
    expect: { templateId: "T9", target: "dt-media" },
    answer: { fieldName: "kind", required: true, fieldType: "enum" },
  },
  // Owned data (DQ-25 / DQ-22 precedent): created-or-found once, referenced cross-repo,
  // never co-edited; convergence is by equal externalId pairs, not framework merge.
  { expect: { templateId: "T17", target: "dt-media" }, answer: { kind: "manual" } },
  // single-writer + per-record ⇒ no tombstoneValue.
  {
    expect: { templateId: "T9-enum", target: "dt-media.kind" },
    answer: { values: ["movie", "music", "book"] },
  },
  {
    expect: { templateId: "T9", target: "dt-media" },
    answer: { fieldName: "title", required: true, fieldType: "text" },
  },
  // The slate's first external-id (DQ-25): a structural canonical-catalog reference —
  // the {authority, value} convergence key the appview groups ratings by.
  {
    expect: { templateId: "T9", target: "dt-media" },
    answer: { fieldName: "externalId", required: true, fieldType: "external-id" },
  },
  {
    expect: { templateId: "T9-external-id", target: "dt-media.externalId" },
    answer: { authorities: ["tmdb", "isbn", "musicbrainz"] },
  },
  { expect: { templateId: "T9", target: "dt-media" }, answer: { done: true } },
  // The family drained: the sibling T6s attach dt-media in seat order, ahead of r1's
  // re-offer.
  { expect: { templateId: "T6", target: "r2" }, answer: { choice: "existing", dataTypeId: "dt-media" } },
  { expect: { templateId: "T6", target: "r7" }, answer: { choice: "existing", dataTypeId: "dt-media" } },
  // r1's second `new` (DQ-65 re-opens T7/T8): dt-rating, with the media ref inline.
  { expect: { templateId: "T6", target: "r1" }, answer: { choice: "new" } },
  { expect: { templateId: "T7", target: "r1" }, answer: { several: true } },
  { expect: { templateId: "T8", target: "r1" }, answer: { id: "dt-rating", name: "Rating" } },
  {
    expect: { templateId: "T9", target: "dt-rating" },
    answer: { fieldName: "score", required: true, fieldType: "number" },
  },
  // Single-writer (DQ-21 / #6 Review precedent): each user owns their ratings; the
  // cross-everyone aggregation is per-query (methods[].served), not a type topology.
  { expect: { templateId: "T17", target: "dt-rating" }, answer: { kind: "manual" } },
  {
    expect: { templateId: "T9", target: "dt-rating" },
    answer: { fieldName: "note", required: false, fieldType: "text" },
  },
  {
    expect: { templateId: "T9", target: "dt-rating" },
    answer: { fieldName: "media", required: true, fieldType: "reference", refTarget: "dt-media" },
  },
  { expect: { templateId: "T9", target: "dt-rating" }, answer: { done: true } },
  // The re-offers in seat order: r2 attaches the rating type; r7's decline is a direct
  // read (the owned-Media search is local — no method); r1's decline closes its loop;
  // r2's decline carries the aggregation serving (→ T16).
  { expect: { templateId: "T6", target: "r2" }, answer: { choice: "existing", dataTypeId: "dt-rating" } },
  { expect: { templateId: "T6", target: "r7" }, answer: { choice: "nothing-else", readFrom: "self" } },
  { expect: { templateId: "T6", target: "r1" }, answer: { choice: "nothing-else" } },
  {
    expect: { templateId: "T6", target: "r2" },
    answer: { choice: "nothing-else", readFrom: "network" },
  },
  // T16 authoring arm (DQ-60): the #6 pattern — dt-media already exists, so the input
  // slot is authored inline (no revisit-read needed). A network read, contract DECLARED
  // (was served:"appview"). r2.readIds now; T15's copy rule lands c-media-detail's
  // bindings side at formation.
  {
    expect: { templateId: "T16", target: "r2" },
    answer: {
      readId: "m-get-ratings-for-media",
      name: "getRatingsForMedia",
      description:
        "Aggregate all ratings of a given media, across every user's repo, grouped by the media's externalId. The cross-repo merge is implementation; the method declares only the I/O shape.",
      inputs: [{ name: "media", type: { dataTypeId: "dt-media" } }],
      returns: { dataTypeId: "dt-rating", list: true },
      answeredBy: { contract: "declared" },
    },
  },
  // Reads refactor: the structural identity question — dt-rating is written (r1) and now
  // read beyond self. Ratings answer "each record distinct": per-record.
  { expect: { templateId: "T14", target: "dt-rating" }, answer: { collaborate: false } },
  // a1's chain-drain re-offer (DQ-61), answered "that's everything": grouping dispatches.
  { expect: { templateId: "T2" }, answer: { done: true } },
  // card:req-fanin — the kind/catalog selection (r5) has one consumer and no purpose of
  // its own, so it folds into the rate form (one group, internal tie, no parameterizes).
  {
    expect: { templateId: "T15", target: "r1" },
    answer: {
      groups: [
        {
          componentId: "c-rate-media",
          name: "rate media",
          requirementIds: ["r5", "r1"],
        },
      ],
    },
  },
  // card:req-fanin + card:multi-datatype: media info AND its aggregated ratings.
  {
    expect: { templateId: "T15", target: "r2" },
    answer: {
      groups: [{ componentId: "c-media-detail", name: "media detail", requirementIds: ["r2"] }],
    },
  },
  // The two-linked answer (DQ-58(b)): the title search parameterizes a SEPARATE in-place
  // results read, so input and results stay two components and the species-B T11 routes
  // at the pure do-ui group's component.
  {
    expect: { templateId: "T15", target: "r6" },
    answer: {
      groups: [
        { componentId: "c-media-search", name: "media search", requirementIds: ["r6"] },
        {
          componentId: "c-media-results",
          name: "media results — the in-place list of owned Media matching the title search; selecting one drills into its detail (aggregated ratings)",
          requirementIds: ["r7"],
        },
      ],
    },
  },
  // Open, accepted as terminal (finding 11): kind-picker → catalog lookup → score/note
  // form fused into one rate flow — no single closed primitive.
  {
    expect: { templateId: "T12", target: "c-rate-media" },
    answer: { realization: "open", description: RATE_DESCRIPTION, acceptAsTerminal: true },
  },
  // Open, accepted as terminal: an info header atop an aggregated-ratings list (the #6
  // c-place-detail compound).
  {
    expect: { templateId: "T12", target: "c-media-detail" },
    answer: { realization: "open", description: DETAIL_DESCRIPTION, acceptAsTerminal: true },
  },
  // Open, accepted as terminal: a no-data do-ui input (the #5/#6 search-box pattern).
  {
    expect: { templateId: "T12", target: "c-media-search" },
    answer: { realization: "open", description: SEARCH_DESCRIPTION, acceptAsTerminal: true },
  },
  {
    expect: { templateId: "T12", target: "c-media-results" },
    answer: { realization: "componentType", componentType: "list" },
  },
  // T11 species B (component target, DQ-24): the search value parameterizes the in-place
  // results — nothing navigates.
  {
    expect: { templateId: "T11", target: "c-media-search" },
    answer: { species: "input-to-read", readComponentId: "c-media-results" },
  },
  // T11 species A (view target, DQ-29 drill-down): selecting a result opens the media's
  // detail view — created here directly.
  {
    expect: { templateId: "T11", target: "c-media-results" },
    answer: {
      species: "drill-down",
      open: true,
      detailViewId: "v-media-detail",
      detailViewName: DETAIL_VIEW_NAME,
    },
  },
  { expect: { templateId: "T20", target: "c-rate-media" }, answer: { decision: "split", views: [] } },
  { expect: { templateId: "T20", target: "c-media-detail" }, answer: { decision: "split", views: [] } },
  { expect: { templateId: "T20", target: "c-media-search" }, answer: { decision: "split", views: [] } },
  { expect: { templateId: "T20", target: "c-media-results" }, answer: { decision: "split", views: [] } },

  // a2 — the follows read + the recommendations read.
  { event: "new-line-of-thought" },
  {
    expect: { templateId: "T2" },
    answer: {
      id: "a2",
      text: "Use a list of people I follow (pre-seeded from my Bluesky follows), check if they have ratings of media, and if so compile those records into recommendations.",
    },
  },
  { expect: { templateId: "T3", target: "a2" }, answer: { substrate: "data", actor: "app" } },
  {
    expect: { templateId: "T3.5", target: "a2" },
    answer: {
      mode: "break-down",
      requirements: [
        { id: "r3", type: "read", description: "read the list of people I follow (from my Bluesky follows)" },
        {
          id: "r4",
          type: "read",
          description: "see recommendations — media compiled/matched from followed users' ratings",
        },
      ],
    },
  },
  // The already-on-network arm (DQ-48 / #5 precedent): NSID-only — empty fields[], no
  // cardinality; the DQ-19 projection accretes at T12 below.
  {
    expect: { templateId: "T6", target: "r3" },
    answer: { choice: "already-on-network", typeId: "dt-follow", name: "Follow", nsid: "app.bsky.graph.follow" },
  },
  // The recommendations resolve to owned Media records the user drills into (DQ-28).
  { expect: { templateId: "T6", target: "r4" }, answer: { choice: "existing", dataTypeId: "dt-media" } },
  // The declines. The follow read answers SELF — the ratified note's #9 correction:
  // app.bsky.graph.follow records are the USER'S OWN, written to their own repo; the old
  // read-appview label entangled someone-else's-format with someone-else's-service, and
  // the honest declaration is the unmarked default (no reads node, no service). r4's is
  // the slate's first DERIVED serving, routing T16.
  { expect: { templateId: "T6", target: "r3" }, answer: { choice: "nothing-else", readFrom: "self" } },
  { expect: { templateId: "T6", target: "r4" }, answer: { choice: "nothing-else", readFrom: "derived" } },
  // The capstone read (DQ-26/DQ-28 under the reads refactor): derived:true (derivation,
  // NOT aggregation); the corpus entries each carry their own from — the user's own
  // follow records (self) and the network's ratings — no per-call input, no
  // parameterizes edge; the answering contract is declared here, fulfilled by the
  // referenced engine service (servedBy, DID-only).
  {
    expect: { templateId: "T16", target: "r4" },
    answer: {
      readId: "m-get-recommendations",
      name: "getRecommendations",
      derived: true,
      description:
        "Derive recommended media for the current user by matching their interests against similar users among those they follow. The matching algorithm is implementation (meta-pattern); the method declares only the I/O shape, the corpus, and the engine location.",
      derivesFrom: [
        { dataTypeId: "dt-follow", from: "self" },
        { dataTypeId: "dt-rating", from: "network" },
      ],
      returns: { dataTypeId: "dt-media", list: true },
      answeredBy: { contract: "declared", servedBy: "did:plc:recommendengine0000000000000" },
    },
  },
  // a2's chain-drain re-offer, answered with the a3 clause directly (the #21 deferred
  // shape): the "when there's enough data, an algorithm matches…" thought qualifies the
  // recommendation read already on the books.
  {
    expect: { templateId: "T2" },
    answer: {
      id: "a3",
      text: "At first there won't be much data; when there's enough, an algorithm matches my interests with similar users among people I follow.",
    },
  },
  // The algorithm is r4's method logic (implementation, meta-pattern) and the
  // not-enough-data clause is runtime/operational, so a3 makes no requirement. The fixture's
  // attach-only T3.5 (zero new pieces, r4's provenance accreting a3) is refused since the
  // ruling that a break-down needs two pieces, one of them new (`notes/wizard-flow.md`
  // T3.5, 2026-11-27, twelfth); the wholly-covered answer stays open (OQ-flow-4), so a3 is
  // kept as a note and r4's provenance stays ["a2"] (see the comparison below).
  { expect: { templateId: "T3", target: "a3" }, answer: { answerZero: true } },
  { expect: { templateId: "T2" }, answer: { done: true } },
  {
    expect: { templateId: "T15", target: "r3" },
    answer: {
      groups: [
        {
          componentId: "c-follows",
          name: "follows — the live list of people I follow on Bluesky (the recommendation cohort)",
          requirementIds: ["r3"],
        },
      ],
    },
  },
  {
    expect: { templateId: "T15", target: "r4" },
    answer: {
      groups: [
        {
          componentId: "c-recommendations",
          name: "recommendations — the media matched from followed users' ratings; a normal first-party UI read binding the computed recommendation method",
          requirementIds: ["r4"],
        },
      ],
    },
  },
  // dt-follow first binds here: the DQ-19 declared projection + finding-15 cardinality
  // snapshot ride the T12 (DQ-56 payload on a componentType realization) — the minimal
  // faithful follow-list projection is the followed account's DID.
  {
    expect: { templateId: "T12", target: "c-follows" },
    answer: {
      realization: "componentType",
      componentType: "list",
      lexiconFieldPicks: [
        {
          dataTypeId: "dt-follow",
          fields: [{ name: "subject", type: "text", required: true }],
          cardinality: "collection",
        },
      ],
    },
  },
  // A normal first-party read binding the computed method (DQ-26 re-resolved: the engine
  // location lives on the METHOD, not the component).
  {
    expect: { templateId: "T12", target: "c-recommendations" },
    answer: { realization: "componentType", componentType: "list" },
  },
  // No drill-down from the follow cohort — "nothing", ledger-only (finding 10).
  { expect: { templateId: "T11", target: "c-follows" }, answer: { species: "drill-down", open: false } },
  // Drill-down into the EXISTING detail view: a recommended Media opens the same
  // v-media-detail / getRatingsForMedia path as the search results — T11 writes the edge
  // only (the view already stands). Two edges into one view; component-reuse stays debt.
  {
    expect: { templateId: "T11", target: "c-recommendations" },
    answer: { species: "drill-down", open: true, detailViewId: "v-media-detail" },
  },
  { expect: { templateId: "T20", target: "c-follows" }, answer: { decision: "split", views: [] } },
  // The view-forming pass: home (rate + search-before-drill-down + follows +
  // recommendations) and the shared media-detail view.
  {
    expect: { templateId: "T20", target: "c-recommendations" },
    answer: {
      decision: "split",
      views: [
        {
          id: "v-home",
          name: "home — rate a new media, search owned media, see your follows, and your recommendations",
          componentIds: ["c-rate-media", "c-media-search", "c-media-results", "c-follows", "c-recommendations"],
        },
        {
          id: "v-media-detail",
          name: DETAIL_VIEW_NAME,
          componentIds: ["c-media-detail"],
        },
      ],
    },
  },
  // ≥2 views unlocked T10 back at round 1's drill-down; pure drill-down, no chrome —
  // declined (the multi-nav variant stays uncovered, per the fixture's debt note).
  // The order card (experiment-log entry 32): skipped, so the order stays as it is.
  { expect: { templateId: "T20", target: "v-home.order:c-follows,c-media-results,c-media-search,c-rate-media,c-recommendations" }, skip: true },
  { expect: { templateId: "T10" }, answer: { decision: "decline" } },
];

describe("replay #9 — media ratings & recommendations", () => {
  it("replays to quiescence and matches the committed fixture in full", () => {
    const { emitted, expected } = replayFixture("09-media-ratings", script);
    // The one change to the committed fixture's document the 2026-11-27 ruling forces: a3,
    // kept as a note, is not in r4's provenance (see the script's a3 steps).
    const r4 = expected.requirements.find((r) => r.id === "r4")!;
    r4.answerIds = r4.answerIds.filter((id) => id !== "a3");
    expect(emitted).toEqual(expected);
  });
});
