import { checkAnswer } from "../engine/answer-checks";
import { rowsFor, type Card } from "./cards";
import { offeredValueProblems, type Choice, type Template } from "./support";

/** Advisory self-check only — T0 records nothing in the spec. */
export interface T0Answer {
  fit?: "core" | "one-of-several-parts" | "a-small-feature" | "no-data";
}

/** The four choices offered; `fit`, when given, is one of them. */
const T0_CHOICES: Choice[] = [
  { value: { fit: "core" }, label: "The heart of it" },
  { value: { fit: "one-of-several-parts" }, label: "One of several parts" },
  { value: { fit: "a-small-feature" }, label: "A small feature on the side" },
  { value: { fit: "no-data" }, label: "It keeps no data" },
];

const T0_TITLE = "Before your first app";
const T0_PROMPT = "Is keeping and showing data in people’s repos the heart of this app, or a smaller part of it?";
const T0_EXPLANATION =
  "This wizard builds the part of an app that keeps data in AT Protocol repos and lets people see and act on it. The closer that is to the heart of your app, the more it builds for you; the rest is yours to write. Your answer here is only for you; nothing is recorded.";

/** Scenario F's first card (`mockups/ui-09-question-cards.html`), centered. */
const T0_CARD: Card = {
  step: "fit",
  title: T0_TITLE,
  prompt: T0_PROMPT,
  explanation: T0_EXPLANATION,
  controls: [{ kind: "choice", key: "fit", sections: [{ options: rowsFor(T0_CHOICES, "fit") }] }],
  button: "Next",
  place: { centered: true },
};

/**
 * T0 — Fit framing & scope-setting.
 *
 * A non-blocking, no-mutation preamble before T1: the Wizard builds the PDS-data layer
 * (what data + how it is viewed/interacted with) — the app-level statement of the
 * meta-pattern. Hands the creator two discriminators: spine vs. side-organ (the
 * graphics-heavy-game-with-high-scores poor fit, DQ-39) and the client-realizable floor
 * (work that can happen on-open is in scope; work that must happen while no tab is open is
 * not — #19's event watcher, DQ-44). A soft gate: informs and lets the user decide, never
 * blocks entry.
 */
export const t0: Template<T0Answer> = {
  id: "T0",
  title: "Fit framing & scope-setting",
  grounding: "grounded — decisions.md 2026-06-26 / DQ-39; client-floor discriminator DQ-44 (2026-07-03)",
  trigger: (doc, session) =>
    doc.archetype === undefined && doc.answers.length === 0 && !session.asked.has("T0:")
      ? [{}]
      : [],
  prompt: T0_PROMPT,
  words: { title: T0_TITLE, explanation: T0_EXPLANATION },
  responseMode: "closed-choice",
  options: { kind: "static", choices: T0_CHOICES },
  // No required key: `{}` is accepted; the answer holds one of the offered values only
  // when `fit` is there (ruled 2026-11-26).
  checks: (_doc, _session, answer) => {
    const problems = checkAnswer(answer, () => {});
    if (problems.length > 0) return problems;
    const fit = (answer as Record<string, unknown>).fit;
    return fit === undefined || fit === null ? [] : offeredValueProblems(answer, T0_CHOICES);
  },
  run: (_ctx, sofar) => (sofar[0] === undefined ? { card: T0_CARD } : { done: { fit: sofar[0].fit as NonNullable<T0Answer["fit"]> } }),
  mutate: () => {
    // None — T0 produces no node and sets no field. The fit judgment is the user's; the
    // Wizard only informs it (advisory, not recorded in the spec).
  },
  queues: () => ["T1"],
  mayQueue: ["T1"],
  notes: [
    "T0 only frames — it never diverts the flow; T1 is queued unconditionally.",
    "Fires once at intake; the once-ness lives in the asked ledger (its outcome has no document trace).",
  ],
};
