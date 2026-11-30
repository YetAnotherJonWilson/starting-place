/**
 * Milestone 5 (C4 step 3): replay fixture #8 — IRL interests calendar — through the real
 * engine and compare the emission to the committed `.appspec.json`.
 *
 * #8 is the suite's first pass over the heterogeneous-union render (T12's `union`
 * payload on c-calendar — DQ-31, the slate's first `display:union`), the seeded data
 * origin (T17's full-origin arm on dt-event — DQ-30 / axis A8), the first
 * `cardinality:"singleton"` (T7 `several:false` on dt-settings — DQ-32), and
 * `card:req-fanout` over the DQ-64 mechanics: r3 accumulates its FIVE dated kinds
 * through the T6 attach loop — each `new` re-running the full modeling sub-flow (T7/T8
 * re-opened per DQ-65, the repeat-`new` gap this replay surfaced) and re-offering T6
 * when the family drains — and its single T15 fans r3 out into five per-kind form
 * groups, each narrowed by the DQ-64 subset `dataTypeIds` to one member type: the
 * subsets partition r3's type set. r4's read attaches the same five kinds by successive
 * `existing` re-offers (its decline carrying `readServing:"direct"` — the calendar is a
 * display-time union of the user's OWN collections, no method node), and its one
 * un-narrowed group takes the full-union copy that the union render binds. The a4
 * fan-out interleaves r4's and r5's T6 re-offers in seat order (r5's `new` rides out the
 * Settings modeling family between r4's attaches — rule 3b + DQ-64). c-calendar's
 * `list` T12 queues T11; no union-detail drill-down is co-spec-required, so it's
 * answered "nothing" (ledger-only) — one view, no T10, no chrome.
 *
 * User events (DQ-63): new-line-of-thought ×2 — the builder volunteering a3 (the dated
 * items) and a4 (the calendar + customization) after each prior round's "that's
 * everything" exit (DQ-61 wizard-led intake). The a2 intent rides a1's chain-drain
 * re-offer directly (the #21 deferred-grouping shape), so r1+r2 fold onto one interest
 * form in a single T15 group — no join, no T12 re-ask. No TIMING-sensitive events.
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
      name: "IRL Interests Calendar",
      description:
        "An upcoming calendar of dated items — events, deadlines, ticket releases, todos, and freeform notes — organized by your own IRL interests (ballet, opera, concerts, plays & musicals, conferences, other). You put in your interests and add items manually; events can also be seeded from an external source you subscribe an interest to, sitting alongside your manual entries and editable like any owned record. One calendar surface merges every kind of dated item by date. A persisted Settings record customizes the default view and which interests are shown.",
    },
  },

  // a1 — put in interests → r1 (do-data) → dt-interest.
  { expect: { templateId: "T2" }, answer: { id: "a1", text: "A user puts in their interests" } },
  { expect: { templateId: "T3", target: "a1" }, answer: { substrate: "data", actor: "user" } },
  {
    expect: { templateId: "T3.5", target: "a1" },
    answer: { mode: "keep-as-one", requirements: [{ id: "r1", description: "put in their interests" }] },
  },
  { expect: { templateId: "T4", target: "r1" }, answer: { description: "put in their interests" } },
  { expect: { templateId: "T6", target: "r1" }, answer: { choice: "new" } },
  { expect: { templateId: "T7", target: "r1" }, answer: { several: true } },
  { expect: { templateId: "T8", target: "r1" }, answer: { id: "dt-interest", name: "Interest" } },
  {
    expect: { templateId: "T9", target: "dt-interest" },
    answer: { fieldName: "name", required: true, fieldType: "text" },
  },
  { expect: { templateId: "T17", target: "dt-interest" }, answer: { kind: "manual" } },
  // The interest taxonomy (DQ-31's open-ended relief valve lives in the enum's "other").
  {
    expect: { templateId: "T9", target: "dt-interest" },
    answer: { fieldName: "category", required: true, fieldType: "enum" },
  },
  // single-writer + per-record ⇒ no tombstoneValue.
  {
    expect: { templateId: "T9-enum", target: "dt-interest.category" },
    answer: { values: ["ballet", "opera", "concerts", "plays-and-musicals", "conferences", "other"] },
  },
  { expect: { templateId: "T9", target: "dt-interest" }, answer: { done: true } },
  // The DQ-64 attach-loop re-offer, having ridden out the modeling sub-flow.
  { expect: { templateId: "T6", target: "r1" }, answer: { choice: "nothing-else" } },

  // a1's chain-drain re-offer (DQ-61), answered with the NEXT intent directly (the #21
  // deferred-grouping shape): organizing IS choosing the category at entry, so r2 folds
  // onto the same form at the single T15 below.
  { expect: { templateId: "T2" }, answer: { id: "a2", text: "organizes them" } },
  { expect: { templateId: "T3", target: "a2" }, answer: { substrate: "data", actor: "user" } },
  {
    expect: { templateId: "T3.5", target: "a2" },
    answer: {
      mode: "keep-as-one",
      requirements: [{ id: "r2", description: "organize interests by category" }],
    },
  },
  { expect: { templateId: "T4", target: "r2" }, answer: { description: "organize interests by category" } },
  { expect: { templateId: "T6", target: "r2" }, answer: { choice: "existing", dataTypeId: "dt-interest" } },
  { expect: { templateId: "T6", target: "r2" }, answer: { choice: "nothing-else" } },
  { expect: { templateId: "T2" }, answer: { done: true } },
  // card:req-fanin — one form serves both r1 and r2. The grouping lands on r1's T15 (after
  // the exit the held-back T15s go oldest answer first); the group binds BOTH, so T15:r2
  // is skipped once r2 is bound.
  {
    expect: { templateId: "T15", target: "r1" },
    answer: {
      groups: [
        {
          componentId: "c-interest-form",
          name: "interest form — add an interest with its category",
          requirementIds: ["r1", "r2"],
        },
      ],
    },
  },
  {
    expect: { templateId: "T12", target: "c-interest-form" },
    answer: { realization: "componentType", componentType: "form" },
  },
  { expect: { templateId: "T20", target: "c-interest-form" }, answer: { decision: "split", views: [] } },

  // a3 — add/update the dated items manually → r3 (do-data), spanning the five divergent
  // dated kinds (DQ-31 distinct types; DQ-30 seeds Event). The DQ-64 attach loop carries
  // all five onto r3: each `new` re-offers T6 after its modeling family drains.
  { event: "new-line-of-thought" },
  { expect: { templateId: "T2" }, answer: { id: "a3", text: "updates the upcoming events manually" } },
  { expect: { templateId: "T3", target: "a3" }, answer: { substrate: "data", actor: "user" } },
  {
    expect: { templateId: "T3.5", target: "a3" },
    answer: {
      mode: "keep-as-one",
      requirements: [{ id: "r3", description: "add and update upcoming dated items manually" }],
    },
  },
  {
    expect: { templateId: "T4", target: "r3" },
    answer: { description: "add and update upcoming dated items manually" },
  },
  // Kind 1/5 — Event, incl. the slate's first origin mark (T17 seeded arm, DQ-30):
  // Event's records seed from the declared external source; ref absent (no concrete
  // service named), one-time seed modeled.
  { expect: { templateId: "T6", target: "r3" }, answer: { choice: "new" } },
  { expect: { templateId: "T7", target: "r3" }, answer: { several: true } },
  { expect: { templateId: "T8", target: "r3" }, answer: { id: "dt-event", name: "Event" } },
  {
    expect: { templateId: "T9", target: "dt-event" },
    answer: { fieldName: "title", required: true, fieldType: "text" },
  },
  {
    expect: { templateId: "T17", target: "dt-event" },
    answer: { kind: "seeded", sourceName: "subscribed events source" },
  },
  {
    expect: { templateId: "T9", target: "dt-event" },
    answer: { fieldName: "date", required: true, fieldType: "date" },
  },
  {
    expect: { templateId: "T9", target: "dt-event" },
    answer: { fieldName: "venue", required: false, fieldType: "text" },
  },
  {
    expect: { templateId: "T9", target: "dt-event" },
    answer: { fieldName: "interest", required: true, fieldType: "reference", refTarget: "dt-interest" },
  },
  { expect: { templateId: "T9", target: "dt-event" }, answer: { done: true } },
  // Kind 2/5 — Deadline (manual; "early bird deadlines" are a flavor, not a type). The
  // second `new` re-opens T7/T8 on r3 (DQ-65) — the repeat modeling sub-flow.
  { expect: { templateId: "T6", target: "r3" }, answer: { choice: "new" } },
  { expect: { templateId: "T7", target: "r3" }, answer: { several: true } },
  { expect: { templateId: "T8", target: "r3" }, answer: { id: "dt-deadline", name: "Deadline" } },
  {
    expect: { templateId: "T9", target: "dt-deadline" },
    answer: { fieldName: "title", required: true, fieldType: "text" },
  },
  { expect: { templateId: "T17", target: "dt-deadline" }, answer: { kind: "manual" } },
  {
    expect: { templateId: "T9", target: "dt-deadline" },
    answer: { fieldName: "date", required: true, fieldType: "date" },
  },
  {
    expect: { templateId: "T9", target: "dt-deadline" },
    answer: { fieldName: "earlyBird", required: false, fieldType: "yes-no" },
  },
  {
    expect: { templateId: "T9", target: "dt-deadline" },
    answer: { fieldName: "interest", required: true, fieldType: "reference", refTarget: "dt-interest" },
  },
  { expect: { templateId: "T9", target: "dt-deadline" }, answer: { done: true } },
  // Kind 3/5 — TicketRelease (manual; purchaseUrl is the DQ-16 external-URL text path).
  { expect: { templateId: "T6", target: "r3" }, answer: { choice: "new" } },
  { expect: { templateId: "T7", target: "r3" }, answer: { several: true } },
  { expect: { templateId: "T8", target: "r3" }, answer: { id: "dt-ticket-release", name: "TicketRelease" } },
  {
    expect: { templateId: "T9", target: "dt-ticket-release" },
    answer: { fieldName: "title", required: true, fieldType: "text" },
  },
  { expect: { templateId: "T17", target: "dt-ticket-release" }, answer: { kind: "manual" } },
  {
    expect: { templateId: "T9", target: "dt-ticket-release" },
    answer: { fieldName: "date", required: true, fieldType: "date" },
  },
  {
    expect: { templateId: "T9", target: "dt-ticket-release" },
    answer: { fieldName: "purchaseUrl", required: false, fieldType: "text" },
  },
  {
    expect: { templateId: "T9", target: "dt-ticket-release" },
    answer: { fieldName: "interest", required: true, fieldType: "reference", refTarget: "dt-interest" },
  },
  { expect: { templateId: "T9", target: "dt-ticket-release" }, answer: { done: true } },
  // Kind 4/5 — Todo (manual; the done-state is the divergent field DQ-31 preserves).
  { expect: { templateId: "T6", target: "r3" }, answer: { choice: "new" } },
  { expect: { templateId: "T7", target: "r3" }, answer: { several: true } },
  { expect: { templateId: "T8", target: "r3" }, answer: { id: "dt-todo", name: "Todo" } },
  {
    expect: { templateId: "T9", target: "dt-todo" },
    answer: { fieldName: "title", required: true, fieldType: "text" },
  },
  { expect: { templateId: "T17", target: "dt-todo" }, answer: { kind: "manual" } },
  {
    expect: { templateId: "T9", target: "dt-todo" },
    answer: { fieldName: "date", required: true, fieldType: "date" },
  },
  {
    expect: { templateId: "T9", target: "dt-todo" },
    answer: { fieldName: "done", required: false, fieldType: "yes-no" },
  },
  {
    expect: { templateId: "T9", target: "dt-todo" },
    answer: { fieldName: "interest", required: true, fieldType: "reference", refTarget: "dt-interest" },
  },
  { expect: { templateId: "T9", target: "dt-todo" }, answer: { done: true } },
  // Kind 5/5 — Note, the DQ-31 generic catch-all (shared fields only; manual).
  { expect: { templateId: "T6", target: "r3" }, answer: { choice: "new" } },
  { expect: { templateId: "T7", target: "r3" }, answer: { several: true } },
  { expect: { templateId: "T8", target: "r3" }, answer: { id: "dt-note", name: "Note" } },
  {
    expect: { templateId: "T9", target: "dt-note" },
    answer: { fieldName: "title", required: true, fieldType: "text" },
  },
  { expect: { templateId: "T17", target: "dt-note" }, answer: { kind: "manual" } },
  {
    expect: { templateId: "T9", target: "dt-note" },
    answer: { fieldName: "date", required: true, fieldType: "date" },
  },
  {
    expect: { templateId: "T9", target: "dt-note" },
    answer: { fieldName: "interest", required: true, fieldType: "reference", refTarget: "dt-interest" },
  },
  { expect: { templateId: "T9", target: "dt-note" }, answer: { done: true } },
  // The loop's end: r3's DQ-64 decline (five kinds attached).
  { expect: { templateId: "T6", target: "r3" }, answer: { choice: "nothing-else" } },
  { expect: { templateId: "T2" }, answer: { done: true } },
  // card:req-fanout (the DQ-64 subset groups): ONE T15 fans r3 out to five per-kind
  // forms, each group's dataTypeIds narrowing the copy to exactly one member type — the
  // subsets partition r3's five-type set, no overlap.
  {
    expect: { templateId: "T15", target: "r3" },
    answer: {
      groups: [
        {
          componentId: "c-event-form",
          name: "event form — add or edit an event (manual; seeded events are editable here too)",
          requirementIds: ["r3"],
          dataTypeIds: ["dt-event"],
        },
        {
          componentId: "c-deadline-form",
          name: "deadline form — add or edit a deadline (incl. early-bird)",
          requirementIds: ["r3"],
          dataTypeIds: ["dt-deadline"],
        },
        {
          componentId: "c-ticket-release-form",
          name: "ticket-release form — add or edit a ticket release",
          requirementIds: ["r3"],
          dataTypeIds: ["dt-ticket-release"],
        },
        {
          componentId: "c-todo-form",
          name: "todo form — add or edit a research todo",
          requirementIds: ["r3"],
          dataTypeIds: ["dt-todo"],
        },
        {
          componentId: "c-note-form",
          name: "note form — add any other dated item (the catch-all)",
          requirementIds: ["r3"],
          dataTypeIds: ["dt-note"],
        },
      ],
    },
  },
  {
    expect: { templateId: "T12", target: "c-event-form" },
    answer: { realization: "componentType", componentType: "form" },
  },
  {
    expect: { templateId: "T12", target: "c-deadline-form" },
    answer: { realization: "componentType", componentType: "form" },
  },
  {
    expect: { templateId: "T12", target: "c-ticket-release-form" },
    answer: { realization: "componentType", componentType: "form" },
  },
  {
    expect: { templateId: "T12", target: "c-todo-form" },
    answer: { realization: "componentType", componentType: "form" },
  },
  {
    expect: { templateId: "T12", target: "c-note-form" },
    answer: { realization: "componentType", componentType: "form" },
  },
  { expect: { templateId: "T20", target: "c-event-form" }, answer: { decision: "split", views: [] } },
  { expect: { templateId: "T20", target: "c-deadline-form" }, answer: { decision: "split", views: [] } },
  { expect: { templateId: "T20", target: "c-ticket-release-form" }, answer: { decision: "split", views: [] } },
  { expect: { templateId: "T20", target: "c-todo-form" }, answer: { decision: "split", views: [] } },
  { expect: { templateId: "T20", target: "c-note-form" }, answer: { decision: "split", views: [] } },

  // a4 — the calendar display + its customization: T3's fan-out escape splits the intent
  // into r4 (read, the union calendar) and r5 (do-data, the singleton Settings — DQ-32
  // persisted reading).
  { event: "new-line-of-thought" },
  {
    expect: { templateId: "T2" },
    answer: {
      id: "a4",
      text: "The UI displays a calendar that can be customized and updated not just with event dates, but deadlines, ticket releases, early bird deadlines, research todos etc.",
    },
  },
  { expect: { templateId: "T3", target: "a4" }, answer: { fanOut: ["read", "do-data"] } },
  {
    expect: { templateId: "T3.5", target: "a4" },
    answer: {
      mode: "break-down",
      requirements: [
        { id: "r4", type: "read", description: "display a calendar merging all dated items, ordered by date" },
        {
          id: "r5",
          type: "do-data",
          description: "customize the calendar — set the default view and which interests are shown",
        },
      ],
    },
  },
  // Fan-out dispatch: T4/T5 in the answer's requirement order (T3.5 queues per
  // requirement; a repeated template id would pull its later siblings forward — #6's
  // apparent template-grouping). Here r4 (read → T5) precedes r5 (do-data → T4).
  // r4's first attach (the T6s in requirement order); its re-offer re-queues at the back,
  // behind r5's initial T6.
  { expect: { templateId: "T6", target: "r4" }, answer: { choice: "existing", dataTypeId: "dt-event" } },
  // r5 — new → dt-settings, the slate's first singleton (T7 several:false, DQ-32). The
  // modeling family holds the floor over r4's pending re-offer (rule 3b).
  { expect: { templateId: "T6", target: "r5" }, answer: { choice: "new" } },
  { expect: { templateId: "T7", target: "r5" }, answer: { several: false } },
  { expect: { templateId: "T8", target: "r5" }, answer: { id: "dt-settings", name: "Settings" } },
  {
    expect: { templateId: "T9", target: "dt-settings" },
    answer: { fieldName: "defaultView", required: false, fieldType: "enum" },
  },
  { expect: { templateId: "T17", target: "dt-settings" }, answer: { kind: "manual" } },
  // single-writer + per-record ⇒ no tombstoneValue.
  {
    expect: { templateId: "T9-enum", target: "dt-settings.defaultView" },
    answer: { values: ["calendar", "list"] },
  },
  // visibleInterests: an object-list of single references (DQ-15 embed — interior,
  // co-edited, no independent lifecycle).
  {
    expect: { templateId: "T9", target: "dt-settings" },
    answer: { fieldName: "visibleInterests", required: false, fieldType: "object-list" },
  },
  {
    expect: { templateId: "T9-object", target: "dt-settings.visibleInterests" },
    answer: { fields: [{ name: "interest", type: "reference", refTarget: "dt-interest", required: true }] },
  },
  { expect: { templateId: "T9", target: "dt-settings" }, answer: { done: true } },
  // The interleaved re-offers (DQ-64 seat order): r4's remaining attaches alternate with
  // r5's decline, each re-queue landing at the back of the seat queue.
  { expect: { templateId: "T6", target: "r4" }, answer: { choice: "existing", dataTypeId: "dt-deadline" } },
  { expect: { templateId: "T6", target: "r5" }, answer: { choice: "nothing-else" } },
  { expect: { templateId: "T6", target: "r4" }, answer: { choice: "existing", dataTypeId: "dt-ticket-release" } },
  { expect: { templateId: "T6", target: "r4" }, answer: { choice: "existing", dataTypeId: "dt-todo" } },
  { expect: { templateId: "T6", target: "r4" }, answer: { choice: "existing", dataTypeId: "dt-note" } },
  // r4's decline carries the read-serving follow-up: a display-time union of the user's
  // OWN collections — direct (neither appview aggregation nor computed derivation; no
  // methods node, no T16).
  { expect: { templateId: "T6", target: "r4" }, answer: { choice: "nothing-else", readFrom: "self" } },
  { expect: { templateId: "T2" }, answer: { done: true } },
  // r4's single un-narrowed group: the full-union copy (all five member types) is exactly
  // what the union render binds.
  {
    expect: { templateId: "T15", target: "r4" },
    answer: {
      groups: [
        {
          componentId: "c-calendar",
          name: "calendar — every dated item (events, deadlines, ticket releases, todos, notes) merged into one surface ordered by date",
          requirementIds: ["r4"],
        },
      ],
    },
  },
  {
    expect: { templateId: "T15", target: "r5" },
    answer: {
      groups: [
        {
          componentId: "c-settings",
          name: "settings — customize the default view and which interests are shown",
          requirementIds: ["r5"],
        },
      ],
    },
  },
  // The heterogeneous-union render (DQ-31 / T12, the slate's first display:union):
  // bindings.union merges the five member types into one date-keyed surface.
  {
    expect: { templateId: "T12", target: "c-calendar" },
    answer: {
      realization: "componentType",
      componentType: "list",
      union: {
        memberTypeIds: ["dt-event", "dt-deadline", "dt-ticket-release", "dt-todo", "dt-note"],
        renderBy: "date",
      },
    },
  },
  {
    expect: { templateId: "T12", target: "c-settings" },
    answer: { realization: "componentType", componentType: "form" },
  },
  // c-calendar's list queued T11 (chain-tagged, ahead of the chainless T20s); no
  // union-detail drill-down is co-spec-required — "nothing", ledger-only.
  { expect: { templateId: "T11", target: "c-calendar" }, answer: { species: "drill-down", open: false } },
  { expect: { templateId: "T20", target: "c-calendar" }, answer: { decision: "split", views: [] } },
  // The view-forming pass: the single home surface, componentIds in the fixture's render
  // order (calendar centerpiece first). One view ⇒ T10 never materializes (no chrome).
  {
    expect: { templateId: "T20", target: "c-settings" },
    answer: {
      decision: "split",
      views: [
        {
          id: "v-home",
          name: "home — the calendar, the add-item forms, the interest form, and settings",
          componentIds: [
            "c-calendar",
            "c-event-form",
            "c-deadline-form",
            "c-ticket-release-form",
            "c-todo-form",
            "c-note-form",
            "c-interest-form",
            "c-settings",
          ],
        },
      ],
    },
  },
  // The order card (experiment-log entry 32): skipped, so the order stays as it is.
  { expect: { templateId: "T20", target: "v-home.order:c-calendar,c-deadline-form,c-event-form,c-interest-form,c-note-form,c-settings,c-ticket-release-form,c-todo-form" }, skip: true },
];

describe("replay #8 — IRL interests calendar", () => {
  it("replays to quiescence and matches the committed fixture in full", () => {
    const { emitted, expected } = replayFixture("08-interests-calendar", script);
    expect(emitted).toEqual(expected);
  });
});
