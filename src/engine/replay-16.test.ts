/**
 * Milestone 5 (C4 step 3): replay fixture #16 — notes-to-flashcards — through the real
 * engine and compare the emission to the committed `.appspec.json`.
 *
 * #16 is #14's generated-origin base + exactly one new factor, and it first-exercises:
 *   - the T17 origin `derivesFrom` corpus declaration (DQ-40) — dt-card's records are
 *     GENERATED FROM the user's own dt-note collection: `{kind:"generated",
 *     sourceName:"AI flashcard generator", derivesFrom:["dt-note"]}`. The write-side
 *     analog of methods[].derivesFrom (DQ-28, #9): a STATIC, type-level corpus
 *     declaration — owned dataType ids the ingestion reads — not a per-call input
 *     (there is none; #16 has no runtime prompt at all, the notes ARE the input), and
 *     with NO parameterizes edge (the engine reads the corpus server-side). sourceRef
 *     absent ⇒ first-party built-in generator (DQ-26). All three honesty lines held:
 *     (1) generation-reads-data is STILL a materialized/owned/editable generated origin
 *     — the corpus lives on dt-card.origin.derivesFrom, not on a served:"computed"
 *     method; methods[] is empty; (2) the owned dt-note corpus is a graph NODE,
 *     categorically distinct from #14's runtime topic string — a node earns a spec slot
 *     where a runtime string did not; (3) the dependency is TYPE-LEVEL (dt-card <-
 *     dt-note) — no per-record back-link from a card to its source note (OQ7-deferred).
 * Everything else is settled machinery: the a1 fan-out into do-data ×3 + read
 * (card:answer-fanout, T4/T4/T4/T5 in requirement order), TWO new-type modeling
 * sub-flows back to back (r1 → manual dt-note, the incidental corpus; r2 → dt-card,
 * whose family sub-flow holds the floor over r3/r4's pending T6s — rule 3b), the DQ-64
 * attach loops (r3/r4 bind the existing dt-card; r4's decline carries
 * readServing:"direct" — a direct read of the owned deck, generated + hand-added cards
 * together, no method), c-generate's open-componentType terminal (the #14 c-generate /
 * #3 c-timer pattern — the closed set has no batch generate-trigger; it carries no
 * engine logic, invoking dt-card.origin over the declared corpus), c-card-list's T11
 * answered "nothing" (single view by construction), and the defer-placement idiom
 * (c-card-list's T20 mints v-study). One view ⇒ no T10 chrome, no parameterizes edge.
 *
 * User events (DQ-63): none.
 */

import { describe, expect, it } from "vitest";
import { replayFixture, type ReplayStep } from "./replay";

const script: ReplayStep[] = [
  // Intake. T0 framing: PDS data is the spine — keep / own / edit / study a Note +
  // Flashcard collection; the generation is merely one ingestion path into the deck
  // (a good fit, not a side-organ — origin does not change which side you are on).
  { expect: { templateId: "T0" }, answer: { fit: "core" } },
  {
    expect: { templateId: "T1" },
    answer: {
      archetype: "do-led",
      name: "Notes-to-Flashcards",
      description:
        "A notes-to-flashcards study app. You keep a collection of your own study notes — short passages you write or paste in (a lecture takeaway, a definition, a paragraph from something you read). Then, instead of typing a topic, you hit 'generate flashcards from my notes': an engine reads your owned Note records and materializes a batch of Flashcard records into your repo, where they live as ordinary owned records — you can edit a card's wording, delete the weak ones, and add your own by hand, all in one collection. Then you study the deck, front to reveal back. Tweak a generated card and the edit sticks; the card persists independent of ever re-running the engine, and deleting a source note does not retroactively change cards already generated.",
    },
  },

  // a1 — the whole app in one intent, fanned out into its four halves.
  {
    expect: { templateId: "T2" },
    answer: {
      id: "a1",
      text: "An app where I save study notes, then generate flashcards from those notes, edit them and add my own, then study them.",
    },
  },
  {
    expect: { templateId: "T3", target: "a1" },
    answer: { fanOut: ["do-data", "do-data", "do-data", "read"] },
  },
  {
    expect: { templateId: "T3.5", target: "a1" },
    answer: {
      mode: "break-down",
      requirements: [
        { id: "r1", type: "do-data", description: "save, edit, and delete my study notes" },
        { id: "r2", type: "do-data", description: "generate flashcards from my notes" },
        { id: "r3", type: "do-data", description: "edit, delete, and hand-add cards" },
        { id: "r4", type: "read", description: "study / review the deck" },
      ],
    },
  },
  // Fan-out dispatch (rule 5): T4/T5 in the answer's requirement order — the repeated
  // T4 pulls nothing forward here (r1/r2/r3 are already adjacent).

  // r1 — new → dt-note, the incidental corpus machinery (the #1/#8 manual owned base;
  // it exists solely to BE the corpus dt-card.origin.derivesFrom points at). The family
  // holds the floor over r2/r3/r4's pending T6s (rule 3b).
  { expect: { templateId: "T6", target: "r1" }, answer: { choice: "new" } },
  { expect: { templateId: "T7", target: "r1" }, answer: { several: true } },
  { expect: { templateId: "T8", target: "r1" }, answer: { id: "dt-note", name: "Note" } },
  // The note's content — the substance the generation reads.
  {
    expect: { templateId: "T9", target: "dt-note" },
    answer: { fieldName: "text", required: true, fieldType: "text" },
  },
  // Manual is the unmarked default — the user authors these notes by hand; no origin
  // sub-object is written.
  { expect: { templateId: "T17", target: "dt-note" }, answer: { kind: "manual" } },
  // An optional label to organize notes (a subject / topic name).
  {
    expect: { templateId: "T9", target: "dt-note" },
    answer: { fieldName: "tag", required: false, fieldType: "text" },
  },
  { expect: { templateId: "T9", target: "dt-note" }, answer: { done: true } },

  // r2 — new → dt-card, the type that carries the new factor. Its family sub-flow again
  // holds the floor over r3/r4's still-pending T6s and r1's DQ-64 re-offer.
  { expect: { templateId: "T6", target: "r2" }, answer: { choice: "new" } },
  { expect: { templateId: "T7", target: "r2" }, answer: { several: true } },
  { expect: { templateId: "T8", target: "r2" }, answer: { id: "dt-card", name: "Flashcard" } },
  {
    expect: { templateId: "T9", target: "dt-card" },
    answer: { fieldName: "front", required: true, fieldType: "text" },
  },
  // THE FIRST EXERCISE of origin.derivesFrom (DQ-40): generated kind (the A8 value
  // first ticked by #14) + the corpus the generation reads — the owned dt-note
  // collection, a structural edge between two declared nodes (delete dt-note and the
  // generation breaks). sourceRef absent ⇒ first-party built-in generator (DQ-26).
  // Refresh / re-sync / per-record provenance OQ7-deferred — a one-time generate.
  {
    expect: { templateId: "T17", target: "dt-card" },
    answer: { kind: "generated", sourceName: "AI flashcard generator", derivesFrom: ["dt-note"] },
  },
  {
    expect: { templateId: "T9", target: "dt-card" },
    answer: { fieldName: "back", required: true, fieldType: "text" },
  },
  { expect: { templateId: "T9", target: "dt-card" }, answer: { done: true } },

  // The pending T6s in seat order: r3 and r4 attach the existing dt-card, then the
  // DQ-64 re-offers decline in re-queue order. r4's decline carries the read-serving
  // follow-up: a direct read of the owned deck (generated + hand-added cards together,
  // no appview, no method).
  { expect: { templateId: "T6", target: "r3" }, answer: { choice: "existing", dataTypeId: "dt-card" } },
  { expect: { templateId: "T6", target: "r4" }, answer: { choice: "existing", dataTypeId: "dt-card" } },
  { expect: { templateId: "T6", target: "r1" }, answer: { choice: "nothing-else" } },
  { expect: { templateId: "T6", target: "r2" }, answer: { choice: "nothing-else" } },
  { expect: { templateId: "T6", target: "r3" }, answer: { choice: "nothing-else" } },
  { expect: { templateId: "T6", target: "r4" }, answer: { choice: "nothing-else", readFrom: "self" } },
  // a1's chain-drain re-offer (DQ-61), answered "that's everything".
  { expect: { templateId: "T2" }, answer: { done: true } },

  // Formation: one component per requirement (no do-ui input folding here).
  {
    expect: { templateId: "T15", target: "r1" },
    answer: {
      groups: [
        {
          componentId: "c-note-form",
          name: "note form — write, edit, or delete a study note",
          requirementIds: ["r1"],
        },
      ],
    },
  },
  {
    expect: { templateId: "T15", target: "r2" },
    answer: {
      groups: [
        { componentId: "c-generate", name: "generate flashcards from my notes", requirementIds: ["r2"] },
      ],
    },
  },
  {
    expect: { templateId: "T15", target: "r3" },
    answer: {
      groups: [
        {
          componentId: "c-card-form",
          name: "card form — add a card by hand, or edit / delete a generated card",
          requirementIds: ["r3"],
        },
      ],
    },
  },
  {
    expect: { templateId: "T15", target: "r4" },
    answer: {
      groups: [
        { componentId: "c-card-list", name: "deck — study the cards front to back", requirementIds: ["r4"] },
      ],
    },
  },

  // c-note-form: manual add/edit/delete of a note — corpus authoring.
  {
    expect: { templateId: "T12", target: "c-note-form" },
    answer: { realization: "componentType", componentType: "form" },
  },
  // c-generate: open componentType, accepted terminal (the #14 c-generate / #3 c-timer
  // pattern — the closed set has no generate-trigger; a form would author one card
  // field-by-field, but this affordance reads the owned note corpus and produces a
  // BATCH via the engine). No runtime topic field at all — the notes ARE the input. It
  // carries no engine logic; it invokes dt-card.origin over the declared corpus. Open
  // sets no origin.
  {
    expect: { templateId: "T12", target: "c-generate" },
    answer: {
      realization: "open",
      description: "read the notes and generate a batch into the deck",
      acceptAsTerminal: true,
    },
  },
  // c-card-form: the materialization proof — editing a generated card here sticks; a
  // hand-added card carries no origin mark (mixed origin, DQ-30).
  {
    expect: { templateId: "T12", target: "c-card-form" },
    answer: { realization: "componentType", componentType: "form" },
  },
  {
    expect: { templateId: "T12", target: "c-card-list" },
    answer: { realization: "componentType", componentType: "list" },
  },
  // c-card-list's list queued T11 (chain-tagged, ahead of the chainless T20s); no
  // drill-down is co-spec-required (single view by construction) — "nothing".
  { expect: { templateId: "T11", target: "c-card-list" }, answer: { species: "drill-down", open: false } },

  // Placement: defer ×3, then the last T20 mints the single view. Render order: corpus
  // authoring, the generation affordance, the deck, the manual card form. One view ⇒
  // no T10.
  { expect: { templateId: "T20", target: "c-note-form" }, answer: { decision: "split", views: [] } },
  { expect: { templateId: "T20", target: "c-generate" }, answer: { decision: "split", views: [] } },
  { expect: { templateId: "T20", target: "c-card-form" }, answer: { decision: "split", views: [] } },
  {
    expect: { templateId: "T20", target: "c-card-list" },
    answer: {
      decision: "split",
      views: [
        {
          id: "v-study",
          name: "study — keep notes, generate, study, and manage cards",
          componentIds: ["c-note-form", "c-generate", "c-card-list", "c-card-form"],
        },
      ],
    },
  },
  // The order card (experiment-log entry 32): skipped, so the order stays as it is.
  { expect: { templateId: "T20", target: "v-study.order:c-card-form,c-card-list,c-generate,c-note-form" }, skip: true },
];

describe("replay #16 — notes-to-flashcards (origin derivesFrom corpus)", () => {
  it("replays to quiescence and matches the committed fixture in full", () => {
    const { emitted, expected } = replayFixture("16-notes-to-flashcards", script);
    expect(emitted).toEqual(expected);
  });
});
