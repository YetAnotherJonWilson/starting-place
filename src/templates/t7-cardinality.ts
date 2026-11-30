import { checkAnswer } from "../engine/answer-checks";
import type { Card } from "./cards";
import { offeredValueProblems, type Choice, type Template, type WorkingAppSpec } from "./support";

export interface T7Answer {
  several: boolean;
}

/** The two choices offered; the answer holds one of them. */
const T7_CHOICES: Choice[] = [
  { value: { several: true }, label: "yes" },
  { value: { several: false }, label: "no" },
];

/** The card's title, shared with T8's: the data type is new. */
export const NEW_TYPE_TITLE = "A new data type";

// No drawing (`notes/experiment-log.md` entry 3): a small card of two rows, beside Data,
// where the type will land (§ 1 item 15), the requirement quoted.
function t7Card(doc: WorkingAppSpec, requirementId: string): Card {
  const words = doc.requirements.find((r) => r.id === requirementId)?.description ?? "";
  return {
    step: "several-or-one",
    title: NEW_TYPE_TITLE,
    counter: "Several or one",
    prompt: "Is this a thing the app keeps several of, or just one?",
    explanation: "Most things come in many, like items on a list or bookings. A few come once for each person, like their settings.",
    quote: { lead: "for the requirement:", text: words },
    controls: [
      {
        kind: "choice",
        key: "several",
        sections: [
          {
            options: [
              { label: "Several", secondLine: "each person can have many", value: true },
              { label: "Just one", secondLine: "each person has one, like their settings", value: false },
            ],
          },
        ],
      },
    ],
    button: "Next",
    place: { beside: "data" },
  };
}

/**
 * T7 — "Is this a thing you keep several of?"
 *
 * Sets cardinality on the PROSPECTIVE type (the flow's own word) — the DataType node does
 * not exist until T8 names it, so the answer lands on `session.draftDataType`.
 */
export const t7: Template<T7Answer> = {
  id: "T7",
  title: "Is this a thing you keep several of?",
  grounding: "directly grounded — verbatim in decisions.md",
  trigger: (_doc, session) =>
    // Target = the routing requirement: the draft carries no type id yet, and an untargeted
    // hit's ledger key (`T7:`) would collide across drafts — the first type's answer would
    // block every later type's cardinality question (finding 20).
    session.draftDataType !== undefined && session.draftDataType.cardinality === undefined
      ? [{ target: session.draftDataType.forRequirementId }]
      : [],
  prompt: "Is this a thing you keep several of?",
  responseMode: "closed-choice",
  options: { kind: "static", choices: T7_CHOICES },
  run: ({ doc, target }, sofar) => {
    const several = sofar[0]?.several;
    if (typeof several !== "boolean") return { card: t7Card(doc, target ?? "") };
    return { done: { several } };
  },
  checks: (_doc, _session, answer) => [...checkAnswer(answer, () => {}), ...offeredValueProblems(answer, T7_CHOICES)],
  mutate: (_doc, session, a) => {
    if (session.draftDataType) {
      session.draftDataType.cardinality = a.several ? "collection" : "singleton";
    }
  },
  queues: () => ["T8"],
  mayQueue: ["T8"],
};
