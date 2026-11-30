/**
 * Milestone 5 (C4 step 3): replay fixture #3 — meditation timer — through the real engine
 * and compare the emission to the committed `.appspec.json`.
 *
 * #3 is the suite's first pass over the deep data-modeling sub-flows and the open
 * realization: T9-object (the `intervals` object-list, one-level recursion — DQ-15),
 * T9-media on BOTH storage routes (the Sound `audio` blob upload — DQ-16 — and the Video
 * `url` external link), T12's `open` realization accepted as terminal ×2 (the timer and
 * the data-bound video player — DQ-18), T3's answer-zero escape (a1, the app's premise —
 * DQ-2) and its read+do-ui fan-out escape (a3), and T11's drill-down creating the detail
 * view directly (`c-video-list` → `v-video`). The timer component accretes by the DQ-53
 * shape: formed at a3 over the read + control pair, joined by a4's from-scratch mode (T12
 * re-asks — the accepted cost); `c-preset-form` likewise absorbs a5's interval-configuring
 * requirement. The `intervals` field rides the DQ-52 revisit event once `dt-sound` exists,
 * so its sub-object's `sound` reference is authored honestly. Reconstruction forced one
 * same-day ruling: **DQ-55** — id-reference arrays (`bindings.requirementIds` & co.) are
 * SETS; the fixture hand-arranges c-timer's bindings in an order no forward session
 * reaches, so comparison pairs members by id (`sortNodeArrays` extended, no fixture
 * edited — the DQ-51/DQ-54 mechanism one level further in).
 *
 * User events (DQ-63): new-line-of-thought ×6 — the builder volunteering each next intent
 * after a round's "that's everything" exit; revisit-fields(dt-preset) ×1 — going back to
 * give presets their `intervals` structure (precondition: dt-sound exists, so the
 * sub-object's `sound` reference is offerable; any later moment emits the same document).
 * No TIMING-sensitive events.
 */

import { describe, expect, it } from "vitest";
import { replayFixture, type ReplayStep } from "./replay";

const TIMER_DESCRIPTION =
  "interactive countdown timer the user can start, pause, and reset; optionally configured from a saved Preset";
const PLAYER_DESCRIPTION =
  "an in-app player that renders and plays the selected saved video's embed URL";

const script: ReplayStep[] = [
  // Intake.
  { expect: { templateId: "T0" }, answer: { fit: "core" } },
  {
    expect: { templateId: "T1" },
    answer: {
      archetype: "do-led",
      name: "Meditation Timer",
      description:
        "A single-user meditation app centered on an interactive timer, with saved presets, ordered intervals carrying custom sounds, user-added sound files, and a saved video library whose selected embed plays in-app.",
    },
  },

  // a1 — the app's premise: recorded, no requirement (answer-zero, DQ-2).
  {
    expect: { templateId: "T2" },
    answer: { id: "a1", text: "A meditation app that shows me a timer that I can interact with." },
  },
  { expect: { templateId: "T3", target: "a1" }, answer: { answerZero: true } },

  // a2 — "set a preset" → r-set-preset (do-data) → dt-preset.
  { event: "new-line-of-thought" },
  { expect: { templateId: "T2" }, answer: { id: "a2", text: "I want to be able to set a preset." } },
  { expect: { templateId: "T3", target: "a2" }, answer: { substrate: "data", actor: "user" } },
  {
    expect: { templateId: "T3.5", target: "a2" },
    answer: { mode: "keep-as-one", requirements: [{ id: "r-set-preset", description: "set a preset" }] },
  },
  { expect: { templateId: "T4", target: "r-set-preset" }, answer: { description: "set a preset" } },
  { expect: { templateId: "T6", target: "r-set-preset" }, answer: { choice: "new" } },
  { expect: { templateId: "T7", target: "r-set-preset" }, answer: { several: true } },
  { expect: { templateId: "T8", target: "r-set-preset" }, answer: { id: "dt-preset", name: "Preset" } },
  {
    expect: { templateId: "T9", target: "dt-preset" },
    answer: { fieldName: "name", required: true, fieldType: "text" },
  },
  { expect: { templateId: "T17", target: "dt-preset" }, answer: { kind: "manual" } },
  // `intervals` is NOT authored here — its sub-object references Sound, which doesn't
  // exist yet; it rides the DQ-52 revisit event after a6's chain.
  { expect: { templateId: "T9", target: "dt-preset" }, answer: { done: true } },
  // The DQ-64 attach-loop re-offer, having ridden out the modeling sub-flow.
  { expect: { templateId: "T6", target: "r-set-preset" }, answer: { choice: "nothing-else" } },
  // The DQ-61 re-offer dispatches at each chain drain; rounds that form components
  // before the next intent exit wizard-led intake ("that's everything") and re-enter
  // through the explicit new-line-of-thought event. (The a1->a2 boundary needs no
  // exit: there the pending re-offer IS the second capture.)
  { expect: { templateId: "T2" }, answer: { done: true } },
  {
    expect: { templateId: "T15", target: "r-set-preset" },
    answer: { groups: [{ componentId: "c-preset-form", name: "preset editor", requirementIds: ["r-set-preset"] }] },
  },
  {
    expect: { templateId: "T12", target: "c-preset-form" },
    answer: { realization: "componentType", componentType: "form" },
  },
  { expect: { templateId: "T20", target: "c-preset-form" }, answer: { decision: "split", views: [] } },

  // a3 — "start a preset": the read+UI fan-out escape (read the chosen Preset, drive the
  // timer). The timer component forms here over the pair; a4 joins later (DQ-53).
  { event: "new-line-of-thought" },
  { expect: { templateId: "T2" }, answer: { id: "a3", text: "I want to be able to start a preset." } },
  { expect: { templateId: "T3", target: "a3" }, answer: { fanOut: ["read", "do-ui"] } },
  {
    expect: { templateId: "T3.5", target: "a3" },
    answer: {
      mode: "break-down",
      requirements: [
        { id: "r-start-preset-read", type: "read", description: "start a preset (the chosen Preset record)" },
        {
          id: "r-start-preset-control",
          type: "do-ui",
          description: "start a preset (the Timer interaction driven by the read preset)",
        },
      ],
    },
  },
  {
    expect: { templateId: "T6", target: "r-start-preset-read" },
    answer: { choice: "existing", dataTypeId: "dt-preset" },
  },
  // The DQ-64 decline carries the read-serving follow-up — once per read, at the loop's end.
  {
    expect: { templateId: "T6", target: "r-start-preset-read" },
    answer: { choice: "nothing-else", readFrom: "self" },
  },
  // One integrated component (consumer-cardinality): the read feeds the timer it drives.
  { expect: { templateId: "T2" }, answer: { done: true } },
  {
    expect: { templateId: "T15", target: "r-start-preset-read" },
    answer: {
      groups: [
        {
          componentId: "c-timer",
          name: "countdown timer",
          requirementIds: ["r-start-preset-control", "r-start-preset-read"],
        },
      ],
    },
  },
  {
    expect: { templateId: "T12", target: "c-timer" },
    answer: { realization: "open", description: TIMER_DESCRIPTION, acceptAsTerminal: true },
  },
  { expect: { templateId: "T20", target: "c-timer" }, answer: { decision: "split", views: [] } },

  // a4 — "from scratch" → r-from-scratch (do-ui) JOINS c-timer (DQ-53); T12 re-asks and
  // the same open realization is re-confirmed (the accepted cost).
  { event: "new-line-of-thought" },
  {
    expect: { templateId: "T2" },
    answer: { id: "a4", text: "I want to be able to just set and start the timer from scratch." },
  },
  { expect: { templateId: "T3", target: "a4" }, answer: { substrate: "non-data", actor: "user" } },
  {
    expect: { templateId: "T3.5", target: "a4" },
    answer: {
      mode: "keep-as-one",
      requirements: [{ id: "r-from-scratch", description: "just set and start the timer from scratch" }],
    },
  },
  {
    expect: { templateId: "T4", target: "r-from-scratch" },
    answer: { description: "just set and start the timer from scratch" },
  },
  { expect: { templateId: "T2" }, answer: { done: true } },
  {
    expect: { templateId: "T15", target: "r-from-scratch" },
    answer: { groups: [], joins: [{ componentId: "c-timer", requirementIds: ["r-from-scratch"] }] },
  },
  {
    expect: { templateId: "T12", target: "c-timer" },
    answer: { realization: "open", description: TIMER_DESCRIPTION, acceptAsTerminal: true },
  },

  // a5 — intervals with custom sounds → r-configure-intervals (do-data on dt-preset),
  // joining c-preset-form (the form authors name + intervals together).
  { event: "new-line-of-thought" },
  {
    expect: { templateId: "T2" },
    answer: {
      id: "a5",
      text: "All presets and impromptu timer settings should allow intervals, with custom sounds.",
    },
  },
  { expect: { templateId: "T3", target: "a5" }, answer: { substrate: "data", actor: "user" } },
  {
    expect: { templateId: "T3.5", target: "a5" },
    answer: {
      mode: "keep-as-one",
      requirements: [
        { id: "r-configure-intervals", description: "configure intervals, each with a custom sound, on a preset" },
      ],
    },
  },
  {
    expect: { templateId: "T4", target: "r-configure-intervals" },
    answer: { description: "configure intervals, each with a custom sound, on a preset" },
  },
  {
    expect: { templateId: "T6", target: "r-configure-intervals" },
    answer: { choice: "existing", dataTypeId: "dt-preset" },
  },
  { expect: { templateId: "T6", target: "r-configure-intervals" }, answer: { choice: "nothing-else" } },
  { expect: { templateId: "T2" }, answer: { done: true } },
  {
    expect: { templateId: "T15", target: "r-configure-intervals" },
    answer: { groups: [], joins: [{ componentId: "c-preset-form", requirementIds: ["r-configure-intervals"] }] },
  },
  {
    expect: { templateId: "T12", target: "c-preset-form" },
    answer: { realization: "componentType", componentType: "form" },
  },

  // a6 — "add sounds" → r-add-sound (do-data) → dt-sound; the audio field routes through
  // the T9-media chooser to the blob/upload arm (DQ-16 — first exercise).
  { event: "new-line-of-thought" },
  { expect: { templateId: "T2" }, answer: { id: "a6", text: "I should be able to add sounds." } },
  { expect: { templateId: "T3", target: "a6" }, answer: { substrate: "data", actor: "user" } },
  {
    expect: { templateId: "T3.5", target: "a6" },
    answer: { mode: "keep-as-one", requirements: [{ id: "r-add-sound", description: "add sounds" }] },
  },
  { expect: { templateId: "T4", target: "r-add-sound" }, answer: { description: "add sounds" } },
  { expect: { templateId: "T6", target: "r-add-sound" }, answer: { choice: "new" } },
  { expect: { templateId: "T7", target: "r-add-sound" }, answer: { several: true } },
  { expect: { templateId: "T8", target: "r-add-sound" }, answer: { id: "dt-sound", name: "Sound" } },
  {
    expect: { templateId: "T9", target: "dt-sound" },
    answer: { fieldName: "name", required: true, fieldType: "text" },
  },
  { expect: { templateId: "T17", target: "dt-sound" }, answer: { kind: "manual" } },
  {
    expect: { templateId: "T9", target: "dt-sound" },
    answer: { fieldName: "audio", required: true, fieldType: "file-media" },
  },
  { expect: { templateId: "T9-media", target: "audio" }, answer: { storage: "upload", accept: ["audio/*"] } },
  { expect: { templateId: "T9", target: "dt-sound" }, answer: { done: true } },
  { expect: { templateId: "T6", target: "r-add-sound" }, answer: { choice: "nothing-else" } },
  { expect: { templateId: "T2" }, answer: { done: true } },
  {
    expect: { templateId: "T15", target: "r-add-sound" },
    answer: { groups: [{ componentId: "c-add-sound", name: "add-sound form", requirementIds: ["r-add-sound"] }] },
  },
  {
    expect: { templateId: "T12", target: "c-add-sound" },
    answer: { realization: "componentType", componentType: "form" },
  },
  { expect: { templateId: "T20", target: "c-add-sound" }, answer: { decision: "split", views: [] } },

  // The evolution event (DQ-52): with dt-sound in place, revisit dt-preset and author the
  // `intervals` object-list — the T9-object one-level recursion (DQ-15, first exercise);
  // each interval's `sound` reference now points at a type that exists.
  { event: "revisit-fields", dataTypeId: "dt-preset" },
  {
    expect: { templateId: "T9", target: "dt-preset" },
    answer: { fieldName: "intervals", required: true, fieldType: "object-list" },
  },
  {
    expect: { templateId: "T9-object", target: "dt-preset.intervals" },
    answer: {
      fields: [
        { name: "duration", type: "number", required: true },
        { name: "sound", type: "reference", refTarget: "dt-sound", required: false },
      ],
    },
  },
  { expect: { templateId: "T9", target: "dt-preset" }, answer: { done: true } },

  // a7 — the saved video library (DQ-18 co-spec extension): save → list/pick → play,
  // fanning to do-data + read + read. The url field takes T9-media's external-link arm;
  // the player is the second open-terminal component; the list drills down to v-video.
  { event: "new-line-of-thought" },
  { expect: { templateId: "T2" }, answer: { id: "a7", text: "Bonus: play external videos in-app." } },
  { expect: { templateId: "T3", target: "a7" }, answer: { fanOut: ["do-data", "read", "read"] } },
  {
    expect: { templateId: "T3.5", target: "a7" },
    answer: {
      mode: "break-down",
      requirements: [
        { id: "r-save-video", type: "do-data", description: "enter and save a video (a title and an embed URL)" },
        { id: "r-list-videos", type: "read", description: "list and pick from the saved videos" },
        {
          id: "r-play-video",
          type: "read",
          description: "display the selected video (read its saved URL and render the embed)",
        },
      ],
    },
  },
  { expect: { templateId: "T6", target: "r-save-video" }, answer: { choice: "new" } },
  { expect: { templateId: "T7", target: "r-save-video" }, answer: { several: true } },
  { expect: { templateId: "T8", target: "r-save-video" }, answer: { id: "dt-video", name: "Video" } },
  {
    expect: { templateId: "T9", target: "dt-video" },
    answer: { fieldName: "title", required: true, fieldType: "text" },
  },
  { expect: { templateId: "T17", target: "dt-video" }, answer: { kind: "manual" } },
  {
    expect: { templateId: "T9", target: "dt-video" },
    answer: { fieldName: "url", required: true, fieldType: "file-media" },
  },
  // External link (the video lives on its host; only the link is owned) ⇒ plain text.
  { expect: { templateId: "T9-media", target: "url" }, answer: { storage: "external-link" } },
  { expect: { templateId: "T9", target: "dt-video" }, answer: { done: true } },
  {
    expect: { templateId: "T6", target: "r-list-videos" },
    answer: { choice: "existing", dataTypeId: "dt-video" },
  },
  {
    expect: { templateId: "T6", target: "r-play-video" },
    answer: { choice: "existing", dataTypeId: "dt-video" },
  },
  // The DQ-64 declines, in re-offer seat order (r-save-video's rode out the family; the
  // two reads' follow the attaches above); each read's carries its serving follow-up.
  { expect: { templateId: "T6", target: "r-save-video" }, answer: { choice: "nothing-else" } },
  {
    expect: { templateId: "T6", target: "r-list-videos" },
    answer: { choice: "nothing-else", readFrom: "self" },
  },
  {
    expect: { templateId: "T6", target: "r-play-video" },
    answer: { choice: "nothing-else", readFrom: "self" },
  },
  { expect: { templateId: "T2" }, answer: { done: true } },
  {
    expect: { templateId: "T15", target: "r-save-video" },
    answer: { groups: [{ componentId: "c-video-form", name: "save-video form", requirementIds: ["r-save-video"] }] },
  },
  {
    expect: { templateId: "T15", target: "r-list-videos" },
    answer: { groups: [{ componentId: "c-video-list", name: "saved videos", requirementIds: ["r-list-videos"] }] },
  },
  {
    expect: { templateId: "T15", target: "r-play-video" },
    answer: { groups: [{ componentId: "c-video-player", name: "video player", requirementIds: ["r-play-video"] }] },
  },
  {
    expect: { templateId: "T12", target: "c-video-form" },
    answer: { realization: "componentType", componentType: "form" },
  },
  {
    expect: { templateId: "T12", target: "c-video-list" },
    answer: { realization: "componentType", componentType: "list" },
  },
  {
    expect: { templateId: "T12", target: "c-video-player" },
    answer: { realization: "open", description: PLAYER_DESCRIPTION, acceptAsTerminal: true },
  },
  // The drill-down (T11 species A, still the a7 chain — dispatched ahead of the chainless
  // T20 gates) creates the detail view directly.
  {
    expect: { templateId: "T11", target: "c-video-list" },
    answer: { species: "drill-down", open: true, detailViewId: "v-video", detailViewName: "video player" },
  },
  { expect: { templateId: "T20", target: "c-video-form" }, answer: { decision: "split", views: [] } },
  { expect: { templateId: "T20", target: "c-video-list" }, answer: { decision: "split", views: [] } },
  // The view-forming pass: place everything (the co-spec's one timer-centric surface +
  // the drill-down player view).
  {
    expect: { templateId: "T20", target: "c-video-player" },
    answer: {
      decision: "split",
      views: [
        {
          id: "v-timer",
          name: "timer",
          componentIds: ["c-timer", "c-preset-form", "c-add-sound", "c-video-form", "c-video-list"],
        },
        { id: "v-video", name: "video player", componentIds: ["c-video-player"] },
      ],
    },
  },
  // ≥2 views unlocks T10; the co-spec describes no chrome — declined (DQ-34).
  // The order card (experiment-log entry 32): skipped, so the order stays as it is.
  { expect: { templateId: "T20", target: "v-timer.order:c-add-sound,c-preset-form,c-timer,c-video-form,c-video-list" }, skip: true },
  { expect: { templateId: "T10" }, answer: { decision: "decline" } },
];

describe("replay #3 — meditation timer", () => {
  it("replays to quiescence and matches the committed fixture in full", () => {
    const { emitted, expected } = replayFixture("03-meditation-timer-single-user", script);
    expect(emitted).toEqual(expected);
  });
});
