/**
 * Milestone 5 (C4 step 3): replay fixture #17 — recipe-fork-attribution — through the
 * real engine and compare the emission to the committed `.appspec.json`.
 *
 * #17 is #15's community-cookbook base + exactly one new factor, and it first-exercises:
 *   - the T17 origin `provenance:"per-record"` facet (DQ-41) — dt-recipe's type-level
 *     origin `{kind:"community", source:{name:"community recipes"}}` names only the
 *     source CLASS (which feed the collection forks from); the new facet marks that each
 *     forked record carries its INDIVIDUAL upstream source. Setting it AUTO-ADDS the
 *     reserved `{name:"importedFrom", type:"provenance", required:false}` field the script
 *     never authors at T9 — the mergeIdentity:"system-id" reserved-`id` parallel (#2).
 *     The field is a framework-owned composite {sourceUri: <at-uri>, author: <did>}
 *     (the external-id/DQ-25 dedicated-composite precedent — no existing kind carries
 *     the pair). required:false ⇒ mixed origin: a forked recipe carries importedFrom, a
 *     from-scratch one (via c-recipe-form) carries none (#8/DQ-30). All three honesty
 *     lines held: (1) per-record provenance ≠ type-level origin (instance vs. class);
 *     (2) importedFrom is a STORED SNAPSHOT captured at fork time, not a live read — the
 *     copy stays owned/editable and the credit may dangle; methods[] is empty, no
 *     read-appview re-fetch; (3) attributional, distinct from DQ-22's functional
 *     reference (where my copy came from, not what a record is about).
 * Everything else is settled machinery: the a1 fan-out into do-data ×2 + read
 * (card:answer-fanout, T4/T4/T5 in requirement order), one new-type modeling sub-flow
 * (r1 → dt-recipe, whose family sub-flow holds the floor over r2/r3's pending T6s —
 * rule 3b), the DQ-64 attach loops (r2/r3 bind the existing dt-recipe; r3's decline
 * carries readServing:"direct" — a direct read of the owned cookbook, forked +
 * from-scratch recipes together, no method), c-community-import's open-componentType
 * terminal (the #15 fork-picker / #14 c-generate / #3 c-timer pattern — the closed set
 * has no community browse-and-adopt; the browse is the fork picker, not a standing
 * read-appview), c-recipe-list's T11 answered "nothing" (single view by construction),
 * and the defer-placement idiom (c-recipe-list's T20 mints v-cookbook). One view ⇒ no
 * T10 chrome, no parameterizes edge.
 *
 * User events (DQ-63): none.
 */

import { describe, expect, it } from "vitest";
import { replayFixture, type ReplayStep } from "./replay";

const script: ReplayStep[] = [
  // Intake. T0 framing: PDS data is the spine — own/edit/cook a Recipe collection; the
  // community fork is one ingestion path into it. Good fit; advisory only.
  { expect: { templateId: "T0" }, answer: { fit: "core" } },
  {
    expect: { templateId: "T1" },
    answer: {
      archetype: "do-led",
      name: "Community Cookbook with Attribution",
      description:
        "A personal recipe app — a community cookbook that credits its sources. You browse the open network of community-published recipes, fork the ones you like into your own owned cookbook, edit them freely, and write your own from scratch (mixed origin). The one new thing over a plain community cookbook: a forked recipe carries a visible credit to where it came from — 'forked from @alice's Lemon Risotto' — and the cookbook shows that credit on each forked recipe. A from-scratch recipe shows no credit (it has no source). The credit is a stored snapshot captured at fork time — the upstream recipe's AT-URI and its author's DID — not a live window onto the original: edit your fork freely and it stands; if the author later changes or deletes theirs, your fork and its credit stamp stand.",
    },
  },

  // a1 — the whole app in one intent, fanned out into its three halves.
  {
    expect: { templateId: "T2" },
    answer: {
      id: "a1",
      text: "A community cookbook where I fork recipes other people published — keeping a credit to the original author — edit them, write my own, and browse my cookbook with each forked recipe showing who it came from.",
    },
  },
  {
    expect: { templateId: "T3", target: "a1" },
    answer: { fanOut: ["do-data", "do-data", "read"] },
  },
  {
    expect: { templateId: "T3.5", target: "a1" },
    answer: {
      mode: "break-down",
      requirements: [
        {
          id: "r1",
          type: "do-data",
          description: "fork community recipes into my cookbook, crediting the source",
        },
        { id: "r2", type: "do-data", description: "write, edit, and delete my own recipes" },
        {
          id: "r3",
          type: "read",
          description: "browse my cookbook, seeing who each forked recipe came from",
        },
      ],
    },
  },
  // Fan-out dispatch (rule 5): T4/T5 in the answer's requirement order — the repeated
  // T4 pulls nothing forward here (r1/r2 are already adjacent).

  // r1 — new → dt-recipe, the one owned type. Its family sub-flow holds the floor over
  // r2/r3's pending T6s (rule 3b).
  { expect: { templateId: "T6", target: "r1" }, answer: { choice: "new" } },
  { expect: { templateId: "T7", target: "r1" }, answer: { several: true } },
  { expect: { templateId: "T8", target: "r1" }, answer: { id: "dt-recipe", name: "Recipe" } },
  {
    expect: { templateId: "T9", target: "dt-recipe" },
    answer: { fieldName: "title", required: true, fieldType: "text" },
  },
  // Single-writer: just me, in my own repo — the records are OWNED and editable; the
  // community origin only populates them. No T14 (single-writer doesn't merge).
  // THE FIRST EXERCISE of origin.provenance (DQ-41): the #15 community origin
  // (sourceRef absent — the kind value carries the distinctness) + the per-record
  // provenance facet. Answering provenance:"per-record" AUTO-ADDS the reserved
  // {name:"importedFrom", type:"provenance", required:false} field — the script authors no
  // T9 for it (the system-id reserved-`id` parallel). Re-sync / refresh / dedup stays
  // OQ7-deferred to #18 (a one-time fork is modeled here).
  {
    expect: { templateId: "T17", target: "dt-recipe" },
    answer: { kind: "community", sourceName: "community recipes", provenance: "per-record" },
  },
  {
    expect: { templateId: "T9", target: "dt-recipe" },
    answer: { fieldName: "ingredients", required: true, fieldType: "text" },
  },
  {
    expect: { templateId: "T9", target: "dt-recipe" },
    answer: { fieldName: "steps", required: true, fieldType: "text" },
  },
  {
    expect: { templateId: "T9", target: "dt-recipe" },
    answer: { fieldName: "servings", required: false, fieldType: "number" },
  },
  { expect: { templateId: "T9", target: "dt-recipe" }, answer: { done: true } },

  // The pending T6s in seat order: r2 and r3 attach the existing dt-recipe, then the
  // DQ-64 re-offers decline in re-queue order. r3's decline carries the read-serving
  // follow-up: a direct read of the owned cookbook (forked + from-scratch recipes
  // together, no appview, no method — honesty lines 2/3).
  {
    expect: { templateId: "T6", target: "r2" },
    answer: { choice: "existing", dataTypeId: "dt-recipe" },
  },
  {
    expect: { templateId: "T6", target: "r3" },
    answer: { choice: "existing", dataTypeId: "dt-recipe" },
  },
  { expect: { templateId: "T6", target: "r1" }, answer: { choice: "nothing-else" } },
  { expect: { templateId: "T6", target: "r2" }, answer: { choice: "nothing-else" } },
  {
    expect: { templateId: "T6", target: "r3" },
    answer: { choice: "nothing-else", readFrom: "self" },
  },
  // a1's chain-drain re-offer (DQ-61), answered "that's everything".
  { expect: { templateId: "T2" }, answer: { done: true } },

  // Formation: one component per requirement (no do-ui input folding here).
  {
    expect: { templateId: "T15", target: "r1" },
    answer: {
      groups: [
        {
          componentId: "c-community-import",
          name: "fork community recipes",
          requirementIds: ["r1"],
        },
      ],
    },
  },
  {
    expect: { templateId: "T15", target: "r2" },
    answer: {
      groups: [
        {
          componentId: "c-recipe-form",
          name: "recipe form — write a recipe from scratch, or edit / delete a forked recipe",
          requirementIds: ["r2"],
        },
      ],
    },
  },
  {
    expect: { templateId: "T15", target: "r3" },
    answer: {
      groups: [
        {
          componentId: "c-recipe-list",
          name: "cookbook — browse and cook from my recipes, each forked recipe showing who it came from",
          requirementIds: ["r3"],
        },
      ],
    },
  },

  // c-community-import: open componentType, accepted terminal (the #15 fork-picker
  // pattern — the closed set has no community browse-and-adopt). At fork time it
  // captures the individual upstream source into the reserved importedFrom field — a stored
  // snapshot, not a live link. Open sets no origin.
  {
    expect: { templateId: "T12", target: "c-community-import" },
    answer: {
      realization: "open",
      description:
        "browse peers' published recipes, pick the ones you like, and fork them into your cookbook (capturing the source credit)",
      acceptAsTerminal: true,
    },
  },
  // c-recipe-form: the materialization / mixed-origin proof — editing a forked recipe
  // here sticks and keeps its importedFrom credit; a from-scratch recipe carries none.
  {
    expect: { templateId: "T12", target: "c-recipe-form" },
    answer: { realization: "componentType", componentType: "form" },
  },
  // c-recipe-list: a direct read of the owned collection; it reads importedFrom to render
  // the per-recipe attribution ('forked from @author').
  {
    expect: { templateId: "T12", target: "c-recipe-list" },
    answer: { realization: "componentType", componentType: "list" },
  },
  // c-recipe-list's list queued T11 (chain-tagged, ahead of the chainless T20s); no
  // drill-down is co-spec-required (single view by construction) — "nothing".
  {
    expect: { templateId: "T11", target: "c-recipe-list" },
    answer: { species: "drill-down", open: false },
  },

  // Placement: defer ×2, then the last T20 mints the single view. Render order: the
  // fork affordance, the cookbook, the form. One view ⇒ no T10.
  { expect: { templateId: "T20", target: "c-community-import" }, answer: { decision: "split", views: [] } },
  { expect: { templateId: "T20", target: "c-recipe-form" }, answer: { decision: "split", views: [] } },
  {
    expect: { templateId: "T20", target: "c-recipe-list" },
    answer: {
      decision: "split",
      views: [
        {
          id: "v-cookbook",
          name: "cookbook — fork, write, browse, and manage recipes (with source credits)",
          componentIds: ["c-community-import", "c-recipe-list", "c-recipe-form"],
        },
      ],
    },
  },
  // The order card (experiment-log entry 32): skipped, so the order stays as it is.
  { expect: { templateId: "T20", target: "v-cookbook.order:c-community-import,c-recipe-form,c-recipe-list" }, skip: true },
];

describe("replay #17 — recipe-fork-attribution (per-record provenance)", () => {
  it("replays to quiescence and matches the committed fixture in full", () => {
    const { emitted, expected } = replayFixture("17-recipe-fork-attribution", script);
    expect(emitted).toEqual(expected);
  });
});
