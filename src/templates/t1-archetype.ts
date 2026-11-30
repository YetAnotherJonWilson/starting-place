import { checkAnswer } from "../engine/answer-checks";
import type { Archetype } from "../types/appspec";
import { rowsFor, type Card } from "./cards";
import { offeredValueProblems, type Choice, type Template } from "./support";

export interface T1Answer {
  archetype: Archetype;
  /** App metadata (DQ-48): name required — the inherited wizard asks it up front. */
  name: string;
  description?: string;
}

/** The three kinds offered; `archetype` is one of them. */
const T1_CHOICES: Choice[] = [
  { value: { archetype: "do-led" }, label: "Mainly something people do", secondLine: "add, tick off, post, book" },
  { value: { archetype: "know-led" }, label: "Mainly something people learn or look up", secondLine: "read, browse, find" },
  { value: { archetype: "mixed" }, label: "Both matter" },
];

const T1_WORDS = {
  title: "Name and kind",
  explanation:
    "The name is yours to change later. The kind sets how the wizard asks its questions: about things people do, things they look up, or both. Neither can be skipped.",
  // Keyed by the answer's keys.
  partLabels: { name: "Name", description: "One line about it (optional)", archetype: "Kind" },
  buttonLabel: "Open the workspace",
};
const T1_PROMPT = "What is the app called, and what kind of app is it?";

/** Scenario F's second card (`mockups/ui-09-question-cards.html`), centered: the name, the one line, the kind. */
const T1_CARD: Card = {
  step: "name-and-kind",
  title: T1_WORDS.title,
  prompt: T1_PROMPT,
  explanation: T1_WORDS.explanation,
  controls: [
    { kind: "line", key: "name", label: T1_WORDS.partLabels.name, required: true },
    { kind: "line", key: "description", label: T1_WORDS.partLabels.description, required: false },
    {
      kind: "choice",
      key: "archetype",
      label: T1_WORDS.partLabels.archetype,
      sections: [{ options: rowsFor(T1_CHOICES, "archetype") }],
    },
  ],
  button: T1_WORDS.buttonLabel,
  place: { centered: true },
  // The name-and-kind card cannot be skipped (`builder/ui-spec.md` § 1 item 15, scenario F).
  noSkip: true,
};

/**
 * T1 — Onboarding: pick an archetype (+ app metadata, DQ-48).
 *
 * `app.author` is derived from the signed-in identity, never asked — the engine's driver
 * supplies it at emission; no template elicits it.
 */
export const t1: Template<T1Answer> = {
  id: "T1",
  title: "Onboarding: pick an archetype",
  grounding: "directly grounded — the arch:* axis; app metadata DQ-48 (2026-07-03)",
  trigger: (doc) => (doc.archetype === undefined ? [{}] : []),
  prompt: T1_PROMPT,
  words: T1_WORDS,
  responseMode: ["closed-choice", "free-text"],
  options: { kind: "static", choices: T1_CHOICES },
  checks: (_doc, _session, answer) => [
    ...checkAnswer(answer, (a) => {
      a.name("name");
      a.text("description", true);
    }),
    ...offeredValueProblems(answer, T1_CHOICES),
  ],
  run: (_ctx, sofar) => {
    const given = sofar[0];
    if (given === undefined) return { card: T1_CARD };
    const description = typeof given.description === "string" ? given.description.trim() : "";
    return {
      done: {
        archetype: given.archetype as T1Answer["archetype"],
        name: given.name as string,
        ...(description !== "" ? { description } : {}),
      },
    };
  },
  mutate: (doc, _session, a) => {
    doc.archetype = a.archetype;
    doc.app = { name: a.name, ...(a.description !== undefined ? { description: a.description } : {}) };
  },
  queues: () => ["T2"],
  mayQueue: ["T2"],
  notes: [
    "T2's prompt phrasing is archetype-tuned by this answer.",
    "On an empty document both T0 and T1 trigger; T0-before-T1 is worklist ordering (the queued DQ-50 territory).",
  ],
};
