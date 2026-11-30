/**
 * Milestone 5 (C4 step 3): replay fixture #10 — audience-split profile — through the real
 * engine and compare the emission to the committed `.appspec.json`.
 *
 * #10 is the targeted `view:multi` app: an owner-view and a public-view over the same one
 * profile, split by viewer identity, with NO navigation modeled between them. It
 * first-exercises the no-nav multi-view tail:
 *   - views formed by T20 ALONE: no component is a list, so no T11 ever fires and no
 *     drill-down creates a view — both `v-owner` and `v-public` are minted in the final
 *     T20's view-forming pass. T10 is unlocked purely by the split reaching two views
 *     (its trigger is view-count, not the drill-down path #3/#6/#9 took there).
 *   - the T10 decline as the point, not a footnote: two views with no nav component is
 *     the DQ-34 legal terminal state — the declined default leaves no document trace,
 *     and view audience is never asked (DQ-36: implied by topology + requirement-actor —
 *     the `do-data` form over single-writer data makes v-owner the owner-view).
 *   - component reuse across views (`card:component-reuse`, first in the replay suite):
 *     `c-profile-display` sits in BOTH views' componentIds — one component id, two
 *     placements, supplied by the one T20 split answer.
 * The rest is the slate's plainest machinery: two one-requirement rounds (do-data r1,
 * read r2), one singleton single-writer new-lexicon type (dt-profile, three text
 * fields, manual origin), each round exiting on the DQ-61 re-offer.
 *
 * User events (DQ-63): new-line-of-thought ×1 — the builder volunteering the display
 * intent (a2) after round 1's "that's everything" exit (DQ-61 wizard-led intake).
 * precondition: none beyond the exit itself — any later moment emits the same document.
 * No TIMING-sensitive events.
 */

import { describe, expect, it } from "vitest";
import { replayFixture, type ReplayStep } from "./replay";

const script: ReplayStep[] = [
  // Intake.
  { expect: { templateId: "T0" }, answer: { fit: "core" } },
  {
    expect: { templateId: "T1" },
    answer: {
      archetype: "mixed",
      name: "Audience-split Profile",
      description:
        "A personal profile page that renders differently by viewer identity: the owner sees an editable owner-view, a visitor sees a read-only public-view. No navigation is modeled between the two views (view:multi).",
    },
  },

  // a1 — the owner authoring intent: one do-data requirement, the whole Profile model.
  { expect: { templateId: "T2" }, answer: { id: "a1", text: "Set up and edit my profile" } },
  { expect: { templateId: "T3", target: "a1" }, answer: { substrate: "data", actor: "user" } },
  {
    expect: { templateId: "T3.5", target: "a1" },
    answer: { mode: "keep-as-one", requirements: [{ id: "r1", description: "edit my profile" }] },
  },
  { expect: { templateId: "T4", target: "r1" }, answer: { description: "edit my profile" } },
  // The modeling sub-flow: the owner's own single profile — singleton, single-writer,
  // manually authored (no origin), three plain text fields.
  { expect: { templateId: "T6", target: "r1" }, answer: { choice: "new" } },
  { expect: { templateId: "T7", target: "r1" }, answer: { several: false } },
  { expect: { templateId: "T8", target: "r1" }, answer: { id: "dt-profile", name: "Profile" } },
  {
    expect: { templateId: "T9", target: "dt-profile" },
    answer: { fieldName: "displayName", required: true, fieldType: "text" },
  },
  { expect: { templateId: "T17", target: "dt-profile" }, answer: { kind: "manual" } },
  {
    expect: { templateId: "T9", target: "dt-profile" },
    answer: { fieldName: "bio", required: true, fieldType: "text" },
  },
  {
    expect: { templateId: "T9", target: "dt-profile" },
    answer: { fieldName: "location", required: false, fieldType: "text" },
  },
  { expect: { templateId: "T9", target: "dt-profile" }, answer: { done: true } },
  // The DQ-64 decline closes r1's attach loop (a write — no readServing).
  { expect: { templateId: "T6", target: "r1" }, answer: { choice: "nothing-else" } },
  // a1's chain-drain re-offer (DQ-61), answered "that's everything": grouping dispatches.
  { expect: { templateId: "T2" }, answer: { done: true } },
  {
    expect: { templateId: "T15", target: "r1" },
    answer: {
      groups: [{ componentId: "c-profile-edit", name: "profile edit form", requirementIds: ["r1"] }],
    },
  },
  // The owner-only edit affordance: a do-data form over single-writer data is inherently
  // owner-only (DQ-36 — this is what makes v-owner the owner-view, with no marker).
  {
    expect: { templateId: "T12", target: "c-profile-edit" },
    answer: { realization: "componentType", componentType: "form" },
  },
  { expect: { templateId: "T20", target: "c-profile-edit" }, answer: { decision: "split", views: [] } },

  // a2 — the read/display surface, shown to owner and visitor alike.
  { event: "new-line-of-thought" },
  { expect: { templateId: "T2" }, answer: { id: "a2", text: "Display the profile" } },
  { expect: { templateId: "T3", target: "a2" }, answer: { substrate: "data", actor: "app" } },
  {
    expect: { templateId: "T3.5", target: "a2" },
    answer: { mode: "keep-as-one", requirements: [{ id: "r2", description: "display the profile" }] },
  },
  { expect: { templateId: "T5", target: "r2" }, answer: { description: "display the profile" } },
  { expect: { templateId: "T6", target: "r2" }, answer: { choice: "existing", dataTypeId: "dt-profile" } },
  // Direct read of the owner's own record — no method.
  { expect: { templateId: "T6", target: "r2" }, answer: { choice: "nothing-else", readFrom: "self" } },
  { expect: { templateId: "T2" }, answer: { done: true } },
  {
    expect: { templateId: "T15", target: "r2" },
    answer: {
      groups: [{ componentId: "c-profile-display", name: "profile display", requirementIds: ["r2"] }],
    },
  },
  {
    expect: { templateId: "T12", target: "c-profile-display" },
    answer: { realization: "componentType", componentType: "detail" },
  },
  // The view-forming pass mints BOTH views (no drill-down ever ran): the shared display
  // sits in each — card:component-reuse — and the edit form only in the owner's.
  {
    expect: { templateId: "T20", target: "c-profile-display" },
    answer: {
      decision: "split",
      views: [
        { id: "v-owner", name: "owner view", componentIds: ["c-profile-display", "c-profile-edit"] },
        { id: "v-public", name: "public view", componentIds: ["c-profile-display"] },
      ],
    },
  },
  // Two views unlock T10 straight off the split; declined per DQ-34 — no nav edge, no
  // trace: the honest `view:multi` terminal state.
  // The order card (experiment-log entry 32): skipped, so the order stays as it is.
  { expect: { templateId: "T20", target: "v-owner.order:c-profile-display,c-profile-edit" }, skip: true },
  { expect: { templateId: "T10" }, answer: { decision: "decline" } },
];

describe("replay #10 — audience-split profile", () => {
  it("replays to quiescence and matches the committed fixture in full", () => {
    const { emitted, expected } = replayFixture("10-audience-split-profile", script);
    expect(emitted).toEqual(expected);
  });
});
