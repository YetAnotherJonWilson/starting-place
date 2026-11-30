/**
 * Milestone 5 (C4 step 3): replay fixture #18 — calendar-resync — through the real
 * engine and compare the emission to the committed `.appspec.json`.
 *
 * #18 is #8's seeded calendar + #17's per-record provenance + exactly two new layers,
 * and it first-exercises:
 *   - the T17 re-sync facets (DQ-42, Layer 1): `refresh:"recurring"` (the seed re-pulls
 *     over time; default/absent "once") and the three-valued per-record edit-precedence
 *     `onConflict:"ask-user"` — answering onConflict AUTO-ADDS the reserved
 *     `{name:"userEdited", type:"yes-no", required:false}` field the script never
 *     authors at T9 (the id/importedFrom reserved-field pattern). Dedup is IMPLICIT on the
 *     reserved `importedFrom` field (refresh:"recurring" + provenance:"per-record" — no
 *     syncKey slot). Honesty line 1: no cadence/fetch/diff declared anywhere.
 *   - T18 (DQ-43, Layer 2): queued by the onConflict:"ask-user" bridge, it derives the
 *     conflict-review flow WHOLE in one answer — the proposed-update type
 *     (dt-pending-update: an ordinary owned single-writer collection, the #8 settings
 *     precedent, with a functional `reference` to the edited event and the new
 *     `record-snapshot` field holding the source's incoming differing values — neither
 *     authored at T9), the two user-confirmed derived requirements (r4 inbox read / r5
 *     resolver do-data, answerIds pointing at a1 — the answers behind the re-syncing
 *     type), and the two components (c-pending-list / c-conflict-resolver) with
 *     bindings pre-filled — so NO T6 loop and NO T15 for r4/r5, only the queued T12s.
 *   - the reconcile-form realization: c-conflict-resolver's T12 is componentType "form"
 *     + componentConfig {mode:"reconcile", snapshotField:"incoming"} — the per-field
 *     keep-mine / take-theirs choice declared on the graph (honesty line 4), binding
 *     the proposal only and reaching the edit target through its reference.
 * Everything else is settled machinery: a1's three-way fan-out (do-data/do-data/read,
 * T4/T4/T5 in requirement order), one authored modeling sub-flow (r1 → dt-event; the
 * family — including the queued T18 and the swept T17 on the T18-minted type, answered
 * away manual per finding 14 — holds the floor over the sibling T6s, rule 3b), the
 * DQ-64 attach loops (r2/r3 bind the existing dt-event; r3's decline is
 * readServing:"direct" — a direct read of the owned collection, methods[] empty,
 * honesty line 1), c-event-sync's open-componentType terminal (the trigger that
 * INVOKES the recurring origin — no poll/cron config), dt-event staying single-writer
 * (the "other writer" is the source over time, not a concurrent peer — honesty line
 * 2), c-pending-list's drill-down minting v-resolve (view:multi-nav, the #9 shape),
 * the defer-placement idiom (the last T20 supplies v-calendar and re-supplies
 * v-resolve), and the two-view T10 declined (no chrome nav — the only edge is the
 * data-determined drill-down).
 *
 * User events (DQ-63): none.
 */

import { describe, expect, it } from "vitest";
import { replayFixture, type ReplayStep } from "./replay";

const RESOLVE_VIEW_NAME = "resolve a proposed update — per-field keep-mine / take-theirs review";

const script: ReplayStep[] = [
  // Intake. T0 framing: PDS data is the spine — own/maintain a calendar of Events; the
  // recurring seed is one ingestion path into it, the conflict review a curation
  // affordance over it. Good fit; advisory only.
  { expect: { templateId: "T0" }, answer: { fit: "core" } },
  {
    expect: { templateId: "T1" },
    answer: {
      archetype: "do-led",
      name: "Re-syncing Events Calendar with Conflict Review",
      description:
        "A re-syncing events calendar that asks before overwriting your edits. Your events are seeded from an external source (a conference feed, a venue schedule) into your own owned, editable calendar, alongside events you add by hand. The seed keeps refreshing — it re-pulls over time, adds newly-published events, and never duplicates ones already imported. When a re-pull finds that the source changed an event you had edited by hand, the app does not silently keep your version or silently overwrite it — it sets the change aside as a 'proposed update' and shows you a screen, field by field: 'you have this; the source now says that — keep yours or take theirs?' You resolve each proposed update; your choices are applied to the event and the proposal is cleared. Events you haven't touched take source updates automatically (no prompt); hand-added events are never touched by the source. The calendar stays owned and editable across refreshes, and you stay in control of every conflict.",
    },
  },

  // a1 — the whole app in one intent, fanned out into its three authored halves (the
  // Layer-2 pair r4/r5 is NOT authored here — T18 derives it below).
  {
    expect: { templateId: "T2" },
    answer: {
      id: "a1",
      text: "a calendar that re-syncs events from a source — adding new ones, never duplicating — and when the source changes an event I've edited, it asks me field by field whether to keep mine or take theirs; otherwise it updates untouched events automatically; plus I add my own events.",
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
        { id: "r1", type: "do-data", description: "keep my calendar in sync with the source" },
        {
          id: "r2",
          type: "do-data",
          description: "add, edit, delete my own events; my edits aren't silently overwritten",
        },
        { id: "r3", type: "read", description: "browse my calendar" },
      ],
    },
  },
  // Fan-out dispatch (rule 5): T4/T5 in requirement order (the repeated T4s are already
  // adjacent).

  // r1 — new → dt-event, the owned calendar. Its family sub-flow (including T18) holds
  // the floor over r2/r3's pending T6s (rule 3b).
  { expect: { templateId: "T6", target: "r1" }, answer: { choice: "new" } },
  { expect: { templateId: "T7", target: "r1" }, answer: { several: true } },
  { expect: { templateId: "T8", target: "r1" }, answer: { id: "dt-event", name: "Event" } },
  {
    expect: { templateId: "T9", target: "dt-event" },
    answer: { fieldName: "title", required: true, fieldType: "text" },
  },
  // Single-writer: the records are OWNED and editable; the seeded origin only populates
  // them. NOT multi-writer-merge — the re-sync's "other writer" is the source over time
  // (temporal), not a concurrent cross-user peer (honesty line 2). No T14.
  // THE FIRST EXERCISE of refresh/onConflict (DQ-42) atop the #8 seeded origin (ref
  // absent — the co-spec names no concrete service) + #17's provenance:"per-record"
  // (auto-adds reserved importedFrom — also the IMPLICIT re-sync dedup key, no syncKey slot).
  // refresh:"recurring": the seed re-pulls over time (cadence never declared — honesty
  // line 1). onConflict:"ask-user": three-valued per-record edit-precedence — auto-adds
  // the reserved userEdited yes-no mark, and BRIDGES into Layer 2 by queueing T18.
  {
    expect: { templateId: "T17", target: "dt-event" },
    answer: {
      kind: "seeded",
      sourceName: "external event source",
      provenance: "per-record",
      refresh: "recurring",
      onConflict: "ask-user",
    },
  },
  {
    expect: { templateId: "T9", target: "dt-event" },
    answer: { fieldName: "date", required: true, fieldType: "date" },
  },
  // T18 (family, queued by the ask-user bridge) slots in after exactly one more field:
  // each T9 answer re-queues T9 at the BACK of the queue, so the T17-queued T18's seat
  // is ahead of the post-date re-queue (rule 3 FIFO — the same mechanism that lands
  // T13/T17 between the first field and the rest). The conflict-review flow, derived
  // WHOLE — dt-pending-update (owned single-writer collection; `event` reference +
  // `incoming` record-snapshot of dt-event, the stored RESULT of a diff, not the diff),
  // the user-confirmed r4/r5, and the pre-bound inbox + resolver components. The
  // create-on-conflict / clear-on-resolve runtime is implementation (honesty line 3).
  {
    expect: { templateId: "T18", target: "dt-event" },
    answer: {
      typeId: "dt-pending-update",
      typeName: "ProposedUpdate",
      referenceFieldName: "event",
      snapshotFieldName: "incoming",
      inboxRequirementId: "r4",
      inboxRequirementDescription: "see the source changes waiting on events I've edited",
      inboxComponentId: "c-pending-list",
      inboxComponentName: "proposed updates — the inbox of source changes waiting on events you've edited",
      resolverRequirementId: "r5",
      resolverRequirementDescription: "resolve a proposed update: per field, keep mine or take theirs",
      resolverComponentId: "c-conflict-resolver",
      resolverComponentName:
        "review a proposed update — for each changed field, keep your value or take the source's",
    },
  },
  {
    expect: { templateId: "T9", target: "dt-event" },
    answer: { fieldName: "location", required: false, fieldType: "text" },
  },
  // The T17 sweep picked up the T18-minted type (finding 14: fires once for EVERY owned
  // type; family, and seated ahead of the post-location T9 re-queue). Answered away
  // manual — dt-pending-update has no origin in the A8 sense: the runtime creates/clears
  // these records on re-pull + resolve (implementation).
  { expect: { templateId: "T17", target: "dt-pending-update" }, answer: { kind: "manual" } },
  // User-authored fields done — importedFrom and userEdited are reserved, never offered;
  // dt-pending-update's fields arrived whole with T18 (no T9 for it: its trigger covers
  // the no-fields state only).
  { expect: { templateId: "T9", target: "dt-event" }, answer: { done: true } },

  // Family drained: the sibling T6s attach the existing dt-event in seat order, ahead
  // of r1's re-offer; then the T18-queued T12s; then the declines (DQ-64) in re-queue
  // order. r3's decline carries readServing:"direct" — a direct read of the owned
  // collection (seeded + hand-added together), no method.
  {
    expect: { templateId: "T6", target: "r2" },
    answer: { choice: "existing", dataTypeId: "dt-event" },
  },
  {
    expect: { templateId: "T6", target: "r3" },
    answer: { choice: "existing", dataTypeId: "dt-event" },
  },
  { expect: { templateId: "T6", target: "r1" }, answer: { choice: "nothing-else" } },
  // c-pending-list: a plain list over the owned proposed-update collection (the inbox).
  {
    expect: { templateId: "T12", target: "c-pending-list" },
    answer: { realization: "componentType", componentType: "list" },
  },
  // THE FIRST EXERCISE of the reconcile-form (DQ-43): form + mode:"reconcile" — binds
  // the proposal ONLY, reaches the event through its `reference`, renders each field as
  // a two-candidate (current vs incoming) choice. Declared on the graph, not a silent
  // auto-merge (honesty line 4); submit-apply/clear + the field-diff stay
  // implementation (honesty line 3).
  {
    expect: { templateId: "T12", target: "c-conflict-resolver" },
    answer: {
      realization: "componentType",
      componentType: "form",
      componentConfig: { mode: "reconcile", snapshotField: "incoming" },
    },
  },
  // The T18-derived requirements' confirmation beats (their T4/T5 hits swept in at the
  // T18 sync): the pre-filled descriptions accepted verbatim. Their queued T6s never
  // materialize — r4/r5 arrived data-bound, so T6's empty-state trigger has no hit.
  {
    expect: { templateId: "T4", target: "r5" },
    answer: { description: "resolve a proposed update: per field, keep mine or take theirs" },
  },
  {
    expect: { templateId: "T5", target: "r4" },
    answer: { description: "see the source changes waiting on events I've edited" },
  },
  { expect: { templateId: "T6", target: "r2" }, answer: { choice: "nothing-else" } },
  {
    expect: { templateId: "T6", target: "r3" },
    answer: { choice: "nothing-else", readFrom: "self" },
  },
  // The inbox's list queued T11: selecting a proposed update opens the resolver view —
  // the drill-down mints v-resolve directly (view:multi-nav, the #9 shape).
  {
    expect: { templateId: "T11", target: "c-pending-list" },
    answer: {
      species: "drill-down",
      open: true,
      detailViewId: "v-resolve",
      detailViewName: RESOLVE_VIEW_NAME,
    },
  },
  // a1's chain-drain re-offer (DQ-61), answered "that's everything".
  { expect: { templateId: "T2" }, answer: { done: true } },

  // Formation: one component per authored requirement (r4/r5 are already bound — T18).
  {
    expect: { templateId: "T15", target: "r1" },
    answer: {
      groups: [
        { componentId: "c-event-sync", name: "sync events from the source", requirementIds: ["r1"] },
      ],
    },
  },
  {
    expect: { templateId: "T15", target: "r2" },
    answer: {
      groups: [
        {
          componentId: "c-event-form",
          name: "event form — add an event, or edit / delete an event (seeded events are editable here too)",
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
          componentId: "c-event-list",
          name: "calendar — browse my events (seeded + hand-added together)",
          requirementIds: ["r3"],
        },
      ],
    },
  },

  // c-event-sync: open componentType, accepted terminal (the #14/#15/#3 trigger
  // pattern — the closed set has no re-pull/refresh trigger). It carries NO sync logic
  // — it INVOKES the recurring origin (honesty line 1). Open sets no origin.
  {
    expect: { templateId: "T12", target: "c-event-sync" },
    answer: {
      realization: "open",
      description: "pull in newly-published events and reconcile against what's already imported",
      acceptAsTerminal: true,
    },
  },
  // c-event-form: CRUD over dt-event — editing a seeded event sticks and marks it
  // userEdited (runtime); a from-scratch event carries no importedFrom (mixed origin).
  {
    expect: { templateId: "T12", target: "c-event-form" },
    answer: { realization: "componentType", componentType: "form" },
  },
  // c-event-list: a direct read of the owned collection, seeded + hand-added together.
  {
    expect: { templateId: "T12", target: "c-event-list" },
    answer: { realization: "componentType", componentType: "list" },
  },
  // No drill-down from the calendar itself — "nothing", ledger-only.
  { expect: { templateId: "T11", target: "c-event-list" }, answer: { species: "drill-down", open: false } },

  // Placement: defer ×4, then the last T20 mints v-calendar and re-supplies the
  // T11-created v-resolve (the #9 shape). Render order on the main surface: the sync
  // trigger, the form, the calendar, the inbox.
  { expect: { templateId: "T20", target: "c-pending-list" }, answer: { decision: "split", views: [] } },
  { expect: { templateId: "T20", target: "c-conflict-resolver" }, answer: { decision: "split", views: [] } },
  { expect: { templateId: "T20", target: "c-event-sync" }, answer: { decision: "split", views: [] } },
  { expect: { templateId: "T20", target: "c-event-form" }, answer: { decision: "split", views: [] } },
  {
    expect: { templateId: "T20", target: "c-event-list" },
    answer: {
      decision: "split",
      views: [
        {
          id: "v-calendar",
          name: "calendar — sync, add, browse events, and see the proposed-update inbox",
          componentIds: ["c-event-sync", "c-event-form", "c-event-list", "c-pending-list"],
        },
        {
          id: "v-resolve",
          name: RESOLVE_VIEW_NAME,
          componentIds: ["c-conflict-resolver"],
        },
      ],
    },
  },
  // Two views unlocked T10; pure data-determined drill-down, no chrome — declined.
  // The order card (experiment-log entry 32): skipped, so the order stays as it is.
  { expect: { templateId: "T20", target: "v-calendar.order:c-event-form,c-event-list,c-event-sync,c-pending-list" }, skip: true },
  { expect: { templateId: "T10" }, answer: { decision: "decline" } },
];

describe("replay #18 — calendar-resync (recurring origin + conflict review)", () => {
  it("replays to quiescence and matches the committed fixture in full", () => {
    const { emitted, expected } = replayFixture("18-calendar-resync", script);
    expect(emitted).toEqual(expected);
  });
});
