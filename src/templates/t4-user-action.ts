import { checkAnswer } from "../engine/answer-checks";
import { requirementAnswerText, type Card } from "./cards";
import { askedKey, type Template } from "./support";

// Scenario D (`mockups/ui-09-question-cards.html`; `builder/ui-spec.md` § 1 item 15,
// "Wording a requirement kept as one", ruled as drawn 2026-11-27): beside the new
// requirement, the answer quoted above a box pre-filled with it.
const T4_PROMPT = "Trim this down to the action and what it acts on.";

function t4Card(requirementId: string, text: string): Card {
  return {
    step: "verb-and-object",
    title: "Wording a requirement",
    counter: "Verb and object",
    prompt: T4_PROMPT,
    explanation:
      "Your answer is kept as you wrote it. This names the one action the app has to support, in your own words; correct them if they are not quite right.",
    quote: { lead: "from your answer:", text },
    controls: [{ kind: "box", key: "description", label: T4_PROMPT, prefill: text }],
    button: "Next",
    place: { beside: "requirements", item: requirementId },
  };
}

export interface T4Answer {
  /** The verb/object, highlighted from the answer's words where possible. */
  description: string;
}

/**
 * T4 — Define a user-action requirement (verb/object); covers `do-ui` and `do-data`.
 *
 * "Needs its specifics confirmed" has no document trace (T3.5 already pre-filled the
 * description), so once-ness lives in the asked ledger (finding 10).
 */
export const t4: Template<T4Answer> = {
  id: "T4",
  title: "Define a user-action requirement (verb/object)",
  grounding: "generalized 2026-05-31 — covers do-ui and do-data",
  trigger: (doc, session) =>
    doc.requirements
      .filter(
        (r) => (r.type === "do-ui" || r.type === "do-data") && !session.asked.has(askedKey("T4", r.id)) && !session.namedPieces.has(r.id),
      )
      .map((r) => ({ target: r.id })),
  prompt:
    "What's the verb — what action is the user performing? And what's the object — what thing is the action on?",
  responseMode: ["select-from-prior-text", "free-text"],
  run: ({ doc, target }, sofar) =>
    sofar[0] === undefined
      ? { card: t4Card(target ?? "", requirementAnswerText(doc, target)) }
      : { done: { description: sofar[0].description as string } },
  checks: (_doc, _session, answer) =>
    checkAnswer(answer, (a) => {
      a.text("description");
    }),
  mutate: (doc, _session, a, target) => {
    const r = doc.requirements.find((req) => req.id === target);
    if (r) r.description = a.description;
  },
  queues: (doc, _session, _a, target) => {
    const r = doc.requirements.find((req) => req.id === target);
    return r?.type === "do-data" ? ["T6"] : ["T15"];
  },
  mayQueue: ["T6", "T15"],
  notes: [
    "do-data queues T6 (data-backed by definition of the cell); do-ui has no data-attach step — any accompanying data flow rides a peer read requirement fanned out at T3.5.",
    "do-ui routes through T15 (component formation) before T12 (finding 12 ratified 2026-07-26; the flow doc's Queues line now agrees with the diagram).",
  ],
};
