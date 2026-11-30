/**
 * Milestone 5 (C4 step 3): replay fixture #15 — community cookbook — through the real
 * engine and compare the emission to the committed `.appspec.json`.
 *
 * #15 is the #8 single-writer owned-editable base + exactly one new factor (the #14
 * shape with the sibling origin value swapped), and it first-exercises:
 *   - the T17 COMMUNITY origin (DQ-38, A8's second and last open-bottom value) —
 *     dt-recipe's records are FORKED from the open peer network into the user's own,
 *     editable collection: `{kind:"community", sourceName:"community recipes"}`,
 *     sourceRef absent — the ref-reading for community is "the lexicon NSID peers
 *     publish", and the co-spec names no concrete recipe-lexicon NSID (the kind value
 *     itself carries the distinctness, as #8/#14 left their refs absent). The
 *     materialized-into-owned sibling of served:"appview" — peers' records, but copied
 *     ONCE into a collection the user then owns and curates, not live-aggregated. All
 *     three honesty lines held: (1) community != appview — methods[] stays empty, no
 *     served:"appview"; (2) community != seeded — selective per-record fork from many
 *     peers, not one subscribed feed, hence a distinct kind; (3) the community browse is
 *     the FORK PICKER (selection-time, the open-terminal c-community-import), not a
 *     standing read-appview requirement/component. With #14's generated this closes
 *     A8's open bottom — all four origin values exercised.
 * Everything else is settled machinery: the a1 fan-out into do-data/do-data/read
 * (card:answer-fanout, T4/T4/T5 in requirement order), the DQ-64 attach loops (r2/r3
 * bind the existing dt-recipe; r3's decline carries readServing:"direct" — a direct
 * read of the owned collection, forked + from-scratch together, no method),
 * c-community-import's open-componentType terminal (the #14 c-generate / #3 c-timer
 * pattern — the closed set has no fork-picker / browse-and-adopt realization, and a
 * form would author one recipe field-by-field), c-recipe-list's T11 answered "nothing"
 * (single view by construction), and the defer-placement idiom (c-recipe-list's T20
 * mints v-cookbook). One view ⇒ no T10 chrome, no parameterizes edge.
 *
 * User events (DQ-63): none.
 */

import { describe, expect, it } from "vitest";
import { replayFixture, type ReplayStep } from "./replay";

const script: ReplayStep[] = [
  // Intake. T0 framing: PDS data is the spine — own/edit/cook a Recipe collection; the
  // community fork is merely one ingestion path into it (good fit, no mutation).
  { expect: { templateId: "T0" }, answer: { fit: "core" } },
  {
    expect: { templateId: "T1" },
    answer: {
      archetype: "do-led",
      name: "Community Cookbook",
      description:
        "A personal recipe app whose cookbook the user builds partly by forking recipes other people have published. You browse the open network of community-published recipes, pick the ones you like, and fork them into your own cookbook, where each forked recipe becomes an ordinary owned record — you can adjust the quantities, rewrite a step, add a note, or delete it, all in one collection alongside recipes you write from scratch (mixed origin). Then you browse and cook from your own cookbook. Fork a recipe and edit it: your copy diverges and persists independent of the original — if the author later changes or deletes theirs, your fork stands.",
    },
  },

  // a1 — the whole app in one intent, fanned out into its three halves.
  {
    expect: { templateId: "T2" },
    answer: {
      id: "a1",
      text: "A community cookbook — I browse recipes other people have published, fork the ones I like into my own cookbook, edit them freely, also write my own, and cook from my cookbook.",
    },
  },
  { expect: { templateId: "T3", target: "a1" }, answer: { fanOut: ["do-data", "do-data", "read"] } },
  {
    expect: { templateId: "T3.5", target: "a1" },
    answer: {
      mode: "break-down",
      requirements: [
        { id: "r1", type: "do-data", description: "fork community recipes into my cookbook" },
        { id: "r2", type: "do-data", description: "write, edit, and delete my own recipes" },
        { id: "r3", type: "read", description: "browse my cookbook" },
      ],
    },
  },
  // Fan-out dispatch (rule 5): T4/T5 in the answer's requirement order — the repeated T4
  // pulls nothing forward here (r1/r2 are already adjacent).

  // r1 — new → dt-recipe, the round's only modeling sub-flow. The family holds the
  // floor over r2's and r3's pending T6s (rule 3b).
  { expect: { templateId: "T6", target: "r1" }, answer: { choice: "new" } },
  { expect: { templateId: "T7", target: "r1" }, answer: { several: true } },
  { expect: { templateId: "T8", target: "r1" }, answer: { id: "dt-recipe", name: "Recipe" } },
  {
    expect: { templateId: "T9", target: "dt-recipe" },
    answer: { fieldName: "title", required: true, fieldType: "text" },
  },
  // The first exercise of origin:community (DQ-38 / A8): the open peer network as the
  // source records are forked from. Kind + sourceName alone — sourceRef absent (no
  // concrete recipe-lexicon NSID named; the kind carries the distinctness), no
  // refresh/onConflict (a one-time fork is modeled; re-sync/attribution OQ7-deferred).
  {
    expect: { templateId: "T17", target: "dt-recipe" },
    answer: { kind: "community", sourceName: "community recipes" },
  },
  // Ingredients and steps as single free-text blocks — the user adjusts quantities or
  // rewrites a step by editing this text (the materialization proof, no sub-collection).
  {
    expect: { templateId: "T9", target: "dt-recipe" },
    answer: { fieldName: "ingredients", required: true, fieldType: "text" },
  },
  {
    expect: { templateId: "T9", target: "dt-recipe" },
    answer: { fieldName: "steps", required: true, fieldType: "text" },
  },
  // Optional — a forked or hand-written recipe may omit it.
  {
    expect: { templateId: "T9", target: "dt-recipe" },
    answer: { fieldName: "servings", required: false, fieldType: "number" },
  },
  { expect: { templateId: "T9", target: "dt-recipe" }, answer: { done: true } },

  // The pending T6s in seat order: r2 and r3 attach the existing type, then the DQ-64
  // re-offers decline in the same order. r3's decline carries the read-serving
  // follow-up: a direct read of the user's own collection (no appview, no method).
  { expect: { templateId: "T6", target: "r2" }, answer: { choice: "existing", dataTypeId: "dt-recipe" } },
  { expect: { templateId: "T6", target: "r3" }, answer: { choice: "existing", dataTypeId: "dt-recipe" } },
  { expect: { templateId: "T6", target: "r1" }, answer: { choice: "nothing-else" } },
  { expect: { templateId: "T6", target: "r2" }, answer: { choice: "nothing-else" } },
  { expect: { templateId: "T6", target: "r3" }, answer: { choice: "nothing-else", readFrom: "self" } },
  // a1's chain-drain re-offer (DQ-61), answered "that's everything".
  { expect: { templateId: "T2" }, answer: { done: true } },

  // Formation: one component per requirement (no do-ui input folding here).
  {
    expect: { templateId: "T15", target: "r1" },
    answer: {
      groups: [{ componentId: "c-community-import", name: "fork community recipes", requirementIds: ["r1"] }],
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
          name: "cookbook — browse and cook from my recipes",
          requirementIds: ["r3"],
        },
      ],
    },
  },

  // c-community-import: open componentType, accepted terminal (the #14 c-generate
  // pattern — no closed componentType covers a fork picker / browse-and-adopt; a form
  // would author one recipe field-by-field). It carries no fork/browse logic — it adopts
  // records over dt-recipe.origin's community source. Open sets no origin.
  {
    expect: { templateId: "T12", target: "c-community-import" },
    answer: {
      realization: "open",
      description: "browse peers' published recipes, pick the ones you like, and fork them into your cookbook",
      acceptAsTerminal: true,
    },
  },
  // c-recipe-form: the materialization proof — editing a forked recipe here sticks and
  // the copy diverges; a from-scratch recipe carries no origin mark (mixed origin, DQ-30).
  {
    expect: { templateId: "T12", target: "c-recipe-form" },
    answer: { realization: "componentType", componentType: "form" },
  },
  {
    expect: { templateId: "T12", target: "c-recipe-list" },
    answer: { realization: "componentType", componentType: "list" },
  },
  // c-recipe-list's list queued T11 (chain-tagged, ahead of the chainless T20s); no
  // drill-down is co-spec-required (single view by construction) — "nothing".
  { expect: { templateId: "T11", target: "c-recipe-list" }, answer: { species: "drill-down", open: false } },

  // Placement: defer, defer, then the last T20 mints the single view. Render order:
  // the fork affordance, the cookbook, the manual form. One view ⇒ no T10.
  { expect: { templateId: "T20", target: "c-community-import" }, answer: { decision: "split", views: [] } },
  { expect: { templateId: "T20", target: "c-recipe-form" }, answer: { decision: "split", views: [] } },
  {
    expect: { templateId: "T20", target: "c-recipe-list" },
    answer: {
      decision: "split",
      views: [
        {
          id: "v-cookbook",
          name: "cookbook — fork, write, browse, and manage recipes",
          componentIds: ["c-community-import", "c-recipe-list", "c-recipe-form"],
        },
      ],
    },
  },
  // The order card (experiment-log entry 32): skipped, so the order stays as it is.
  { expect: { templateId: "T20", target: "v-cookbook.order:c-community-import,c-recipe-form,c-recipe-list" }, skip: true },
];

describe("replay #15 — community cookbook (community origin)", () => {
  it("replays to quiescence and matches the committed fixture in full", () => {
    const { emitted, expected } = replayFixture("15-community-cookbook", script);
    expect(emitted).toEqual(expected);
  });
});
