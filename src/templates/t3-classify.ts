import { checkAnswer } from "../engine/answer-checks";
import type { RequirementType } from "../types/appspec";
import { answerText, type Card, type Quote } from "./cards";
import { labelsOnly, type Template } from "./support";

// The two cards of scenario H (`mockups/ui-09-question-cards.html`; `builder/ui-spec.md`
// § 1 item 15, "Sorting an answer", ruled as drawn 2026-11-27), beside the answer.
const T3_TITLE = "About this answer";
const T3_Q1 = "Does this involve information the app saves, such as things added, looked up, changed or removed?";
const T3_Q2 = "Is this something the person does, or something the app shows them?";

/** The second card's second lines, which follow the first card's answer. */
const T3_SECOND_LINES = {
  yes: { user: "Like adding an item or booking a time.", app: "Like a list of items or a profile." },
  no: { user: "Like starting a timer or switching a setting.", app: "Like a heading or instructions." },
} as const;

function t3Card(answerId: string, quote: Quote, saved?: "yes" | "no"): Card {
  const common = { title: T3_TITLE, quote, button: "Next", place: { beside: "answers", item: answerId } } as const;
  if (saved === undefined) {
    return {
      ...common,
      step: "saved",
      counter: "1 of 2",
      prompt: T3_Q1,
      controls: [
        {
          kind: "choice",
          key: "saved",
          sections: [
            {
              options: [
                { label: "Yes, it involves saved information", secondLine: "Like items on a list, posts, or bookings.", value: "yes" },
                {
                  label: "No, nothing is saved",
                  secondLine: "Like a timer, a page of instructions, or a button that changes the screen.",
                  value: "no",
                },
              ],
            },
            {
              header: "Or",
              options: [
                {
                  label: "Both: it shows saved information, and the person uses it on the screen",
                  secondLine: "Like picking a saved recipe to start a timer. It becomes two requirements.",
                  value: "both",
                  wayOut: true,
                },
                {
                  label: "None of these: keep it as a note",
                  secondLine: "For wishes about how the app looks or feels. It stays in Answers, and the wizard moves on.",
                  value: "none",
                  wayOut: true,
                },
              ],
            },
          ],
        },
      ],
    };
  }
  const lines = T3_SECOND_LINES[saved];
  return {
    ...common,
    step: "who",
    counter: "2 of 2",
    prompt: T3_Q2,
    controls: [
      {
        kind: "choice",
        key: "who",
        sections: [
          {
            options: [
              { label: "The person does it", secondLine: lines.user, value: "user" },
              { label: "The app shows it", secondLine: lines.app, value: "app" },
            ],
          },
        ],
      },
    ],
  };
}

/**
 * The type is DERIVED from two closed structural questions — the user never names it:
 *   Q1 substrate ("does this involve data — stored in the user's PDS, CRUD-able?") then
 *   Q2 actor ("something YOU do, or something THE APP does — display, present?").
 * app×non-data = show · app×data = read · user×non-data = do-ui · user×data = do-data.
 *
 * The `fanOut` variant is the read+UI intent (#3's a3 "start a preset" — read the Preset,
 * drive the Timer): one answer classifying into TWO cells, materialized by T3.5 as two
 * requirements. The `answerZero` variant classifies to nothing (#4's "make it look nice") —
 * the answer stays a recorded node with no requirement edge (DQ-2). Both are stated escape
 * choices offered alongside the two questions (finding 16 ruling, 2026-07-28): the user
 * picks the escape; nothing is inferred from the answer text.
 */
export type T3Answer =
  | { substrate: "data" | "non-data"; actor: "user" | "app" }
  | { fanOut: RequirementType[] }
  | { answerZero: true };

export const t3: Template<T3Answer> = {
  id: "T3",
  title: "Classify the answer, by structural questions",
  grounding: "grounded — decisions.md 2026-05-21; four-category refactor 2026-05-31",
  trigger: (doc, session) => {
    const classified = new Set<string>();
    for (const r of doc.requirements) for (const id of r.answerIds) classified.add(id);
    return doc.answers
      .filter(
        (a) =>
          !classified.has(a.id) &&
          !session.answerZero.has(a.id) &&
          !session.pendingClassifications.has(a.id),
      )
      .map((a) => ({ target: a.id }));
  },
  prompt:
    "Q1 — Does this involve data — something stored in the user's PDS that can be created, read, updated, or deleted? Q2 — Is this something you do in the app, or something the app does on its own (display, present)?",
  responseMode: "closed-choice",
  // A way out ends the question on the first card; the engine takes the whole answer once.
  run: ({ doc, target }, sofar) => {
    const answerId = target ?? "";
    const quote = { lead: "your answer:", text: answerText(doc, answerId) };
    const saved = sofar[0]?.saved;
    if (saved === undefined) return { card: t3Card(answerId, quote) };
    if (saved === "both") return { done: { fanOut: ["read", "do-ui"] } };
    if (saved === "none") return { done: { answerZero: true } };
    const who = sofar[1]?.who;
    if (who === undefined) return { card: t3Card(answerId, quote, saved === "yes" ? "yes" : "no") };
    return { done: { substrate: saved === "yes" ? "data" : "non-data", actor: who === "user" ? "user" : "app" } };
  },
  options: {
    kind: "static",
    choices: labelsOnly([
      "substrate: data / non-data",
      "actor: user / app",
      "(neither — record it and move on)",
      "(both — this reads data and has me act on it)",
    ]),
  },
  // The offered choices are sentences and the answer's values are not among them, so the
  // values of `substrate`, `actor` and `fanOut`'s entries are not checked, only that each
  // form has its keys.
  checks: (_doc, _session, answer) =>
    checkAnswer(answer, (a) => {
      if (a.has("answerZero")) return;
      if (a.has("fanOut")) {
        a.texts("fanOut");
        return;
      }
      a.present("substrate");
      a.present("actor");
    }),
  mutate: (_doc, session, a, target) => {
    if (target === undefined) return;
    if ("answerZero" in a) {
      session.answerZero.add(target);
      return;
    }
    if ("fanOut" in a) {
      session.pendingClassifications.set(target, a.fanOut);
      return;
    }
    const cell: RequirementType =
      a.substrate === "data" ? (a.actor === "user" ? "do-data" : "read") : a.actor === "user" ? "do-ui" : "show";
    session.pendingClassifications.set(target, [cell]);
  },
  queues: (_doc, _session, a) => ("answerZero" in a ? [] : ["T3.5"]),
  mayQueue: ["T3.5"],
  notes: [
    "No 'movement' option: navigate is not a requirement type (DQ-6) — a movement-shaped answer decomposes into its destination requirements; nav structure is implied over those views (T10/T11).",
    "The classification lives in session state until T3.5 materializes requirement nodes — the document records classification only as requirements (finding 10).",
    "Fan-out (read + do-ui) and answer-zero are stated escape choices alongside the two questions — the both escape classifies into read then do-ui, in that order (finding 16 ruling, 2026-07-28).",
    "Open component-declaration is not a T3 concern: an answer naming an uncovered component still classifies normally; the open marker lands at T12.",
  ],
};
