import { checkAnswer } from "../engine/answer-checks";
import { newId, takenIdProblems } from "../engine/ids";
import type { Archetype } from "../types/appspec";
import type { Card, Control } from "./cards";
import type { Asking, QuestionWords, Template, WorkingAppSpec } from "./support";

export type T2Answer =
  | {
      /**
       * The new answer's id. Optional: without one the engine makes it (`schema/v0.md`
       * § Validity, *Ids*); a supplied one is used (committed docs use hand-chosen ids).
       */
      id?: string;
      /** Stored verbatim; never machine-parsed. */
      text: string;
    }
  /** The re-offer's "that's everything" exit (DQ-61): closes wizard-led intake. */
  | { done: true };

/**
 * T2 — Capture a free-text intent.
 *
 * Creates an Answer node carrying the verbatim text. Intake is wizard-led (DQ-61,
 * decisions.md 2026-08-17): a text answer queues the next T2 — the chain-drain re-offer
 * ("is there anything else this app should do?") — via the T2→T2 route, so the trigger
 * below covers initial intake only. The re-offer's "that's everything" exit mutates
 * nothing (a session-ledger outcome, finding 10) and queues nothing — after it, a later
 * thought comes back through the "new line of thought" user event. That event is the way
 * back in after the exit, not an interruption: the browser UI withholds its control while
 * a re-offer is waiting (decisions.md 2026-11-26, thirteenth), and the engine does not
 * refuse it.
 */
/** The three ways T2 comes to be asked; each has its own words in the flow. */
type T2Asking = "first" | "new-line" | "re-offer";

/**
 * Which asking this is: the re-offer rides the T2→T2 route; otherwise it is the first
 * asking while the document holds no answer, and after that a new line of thought.
 */
function t2Asking(doc: WorkingAppSpec, asking: Asking | undefined): T2Asking {
  if (asking?.routed === true) return "re-offer";
  return doc.answers.length === 0 ? "first" : "new-line";
}

/** The flow's words for T2 (`notes/wizard-flow.md` § T2), the question by kind of app. */
const T2_WORDS: Record<T2Asking, Required<Pick<QuestionWords, "title" | "explanation">> & { question: Record<Archetype, string>; exitLabel?: string }> = {
  first: {
    title: "The first thing",
    question: {
      "do-led": "What is one thing a person should be able to do in this app?",
      "know-led": "What is one thing a person should be able to learn or look up in this app?",
      mixed: "What is one thing a person should be able to do, or to learn or look up, in this app?",
    },
    explanation:
      "Write it in your own words; a sentence is enough. Give one thing for now. The wizard asks for the next when it has finished with this one.",
  },
  "new-line": {
    title: "Another thing",
    question: {
      "do-led": "What is another thing a person should be able to do in this app?",
      "know-led": "What is another thing a person should be able to learn or look up in this app?",
      mixed: "What is another thing a person should be able to do, or to learn or look up, in this app?",
    },
    explanation: "Write it in your own words; a sentence is enough.",
  },
  "re-offer": {
    title: "Anything else",
    question: {
      "do-led": "Is there anything else a person should be able to do in this app?",
      "know-led": "Is there anything else a person should be able to learn or look up in this app?",
      mixed: "Is there anything else a person should be able to do, or to learn or look up, in this app?",
    },
    explanation:
      'Write it in your own words; a sentence is enough. If there is nothing more, choose "That\'s everything". You can add more later.',
    exitLabel: "That's everything",
  },
};

/**
 * The one card: a box for the sentence, named by the question, beside Answers where the
 * answer will land; on the re-offer, the exit "That's everything" beside it, drawn as a way
 * out. Its value is the exit's answer.
 */
function t2Card(doc: WorkingAppSpec, asking: Asking): Card {
  const words = T2_WORDS[t2Asking(doc, asking)];
  const prompt = words.question[doc.archetype ?? "mixed"];
  const controls: Control[] = [{ kind: "box", key: "text", label: prompt }];
  if (words.exitLabel !== undefined) controls.push({ kind: "way-out", label: words.exitLabel, value: { done: true } });
  return {
    step: "intent",
    title: words.title,
    prompt,
    explanation: words.explanation,
    controls,
    button: "Next",
    place: { beside: "answers" },
  };
}

export const t2: Template<T2Answer> = {
  id: "T2",
  title: "Capture a free-text intent",
  grounding: "extrapolated — required to produce Answer nodes",
  trigger: (doc, session) =>
    doc.archetype !== undefined && doc.answers.length === 0 && !session.asked.has("T2:")
      ? [{}]
      : [],
  prompt: (doc, _session, _target, asking) => T2_WORDS[t2Asking(doc, asking)].question[doc.archetype ?? "mixed"],
  words: (doc, _session, _target, asking) => {
    const { title, explanation, exitLabel } = T2_WORDS[t2Asking(doc, asking)];
    return { title, explanation, ...(exitLabel !== undefined ? { exitLabel } : {}) };
  },
  responseMode: ["free-text", "closed-choice"],
  run: ({ doc, asking }, sofar) => {
    const given = sofar[0];
    if (given === undefined) return { card: t2Card(doc, asking) };
    return given.done === true ? { done: { done: true } } : { done: { text: given.text as string } };
  },
  checks: (doc, session, answer) =>
    checkAnswer(answer, (a) => {
      if (a.has("done")) return; // the exit carries nothing else
      a.id("id", true);
      a.text("text");
    }).concat(
      takenIdProblems({ doc, session }, answer, ["id"]),
    ),
  mutate: (doc, session, a) => {
    if ("done" in a) return; // the DQ-61 exit: ledger-only, no document mutation
    doc.answers.push({ id: a.id ?? newId({ doc, session }, "answer"), text: a.text });
  },
  queues: (_doc, _session, a) => ("done" in a ? [] : ["T3", "T2"]),
  mayQueue: ["T3", "T2"],
  notes: [
    "Archetype-tuned prompt: do-led asks for a do-intent, know-led for a know-intent, mixed for either; re-offers carry the continuation framing (DQ-61).",
    "Only the intake firing is trigger-computable; re-offers ride the T2→T2 route and 'a new line of thought' is a user event (finding 10).",
    "The exit's closed-choice mode is the re-offer's escape only; intent capture stays free-text.",
  ],
};
