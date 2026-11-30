import { checkAnswer } from "../engine/answer-checks";
import { requirementAnswerText, type Card } from "./cards";
import { askedKey, type Template } from "./support";

// Scenario J (`mockups/ui-09-question-cards.html`; `builder/ui-spec.md` § 1 item 15,
// "Wording a requirement kept as one", ruled as drawn 2026-11-27): D's box, with an
// explanation for saved information and one for nothing saved.
const T5_PROMPT = "What does the app show? Keep just those words.";
const T5_EXPLANATION = {
  saved:
    "Your answer is kept as you wrote it. This names the one thing the app shows, in your own words; correct them if they are not quite right. The next question picks the saved information it shows.",
  unsaved:
    "Your answer is kept as you wrote it. This names what the app shows and what it is for, not the words on the screen; those are written when it is placed on a screen.",
};

function t5Card(requirementId: string, text: string, saved: boolean): Card {
  return {
    step: "what-the-app-shows",
    title: "Wording a requirement",
    counter: "What the app shows",
    prompt: T5_PROMPT,
    explanation: saved ? T5_EXPLANATION.saved : T5_EXPLANATION.unsaved,
    quote: { lead: "from your answer:", text },
    controls: [{ kind: "box", key: "description", label: T5_PROMPT, prefill: text }],
    button: "Next",
    place: { beside: "requirements", item: requirementId },
  };
}

export interface T5Answer {
  /** The PLAN — not rendered text (content composes on the component, A′) and not a binding. */
  description: string;
}

/** T5 — Define a passive/display requirement (its plan); covers `show` and `read`. */
export const t5: Template<T5Answer> = {
  id: "T5",
  title: "Define a passive/display requirement (its plan)",
  grounding: "generalized 2026-05-31 — covers show and read",
  trigger: (doc, session) =>
    doc.requirements
      .filter((r) => (r.type === "show" || r.type === "read") && !session.asked.has(askedKey("T5", r.id)) && !session.namedPieces.has(r.id))
      .map((r) => ({ target: r.id })),
  prompt: "What's the thing the reader needs to see / know here?",
  responseMode: ["free-text", "select-from-prior-text"],
  run: ({ doc, target }, sofar) => {
    if (sofar[0] !== undefined) return { done: { description: sofar[0].description as string } };
    const saved = doc.requirements.find((r) => r.id === target)?.type === "read";
    return { card: t5Card(target ?? "", requirementAnswerText(doc, target), saved) };
  },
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
    return r?.type === "read" ? ["T6"] : ["T15"];
  },
  mayQueue: ["T6", "T15"],
  notes: [
    "Dataless for show (content lands as contentNodes on the fulfilling component at T12, per A′); read queues T6.",
    "show routes through T15 (component formation) before T12 (finding 12 ratified 2026-07-26; the flow doc's Queues line now agrees with the diagram).",
  ],
};
