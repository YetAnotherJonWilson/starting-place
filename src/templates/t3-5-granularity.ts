import { checkAnswer } from "../engine/answer-checks";
import type { Problem } from "../engine/problems";
import { entriesAt, idMaker, takenIdProblems } from "../engine/ids";
import type { RequirementType } from "../types/appspec";
import { answerText, type Card, type CardAnswer, type EntryRow, type Quote, type RepeatItem } from "./cards";
import { offeredValueProblems, type Choice, type Template, type WorkingAppSpec } from "./support";

export interface T35Requirement {
  /** The new requirement's id; without one the engine makes it (`schema/v0.md` § Validity, *Ids*). */
  id?: string;
  /**
   * Break-down pieces name their own type; keep-as-one takes the T3 classification. Per-piece
   * types default to T3's classification cells in order — one cell for a single classification,
   * read then do-ui for a fan-out (finding 16 ruling, 2026-07-28).
   */
  type?: RequirementType;
  /** Keep-as-one pre-fills the answer text verbatim (editable); break-down names each piece. */
  description?: string;
}

export interface T35Answer {
  mode: "keep-as-one" | "break-down";
  /** Keep-as-one: one entry per classified cell (usually one; two for fan-out). */
  requirements: T35Requirement[];
  /**
   * The attach arm (DQ-59, decisions.md 2026-08-16): break-down pieces that ARE existing
   * requirements — "this part of my answer is already on the books". Each named requirement
   * gains this answer in its `answerIds` (provenance accretes); no node is created and no
   * downstream chain is queued for it.
   */
  attachRequirementIds?: string[];
}

/**
 * The id each entry of an answer ended up with, made or supplied, so `queues` finds the
 * requirement `mutate` created for it. Held beside the answer, never written into it.
 */
const madeIds = new WeakMap<T35Requirement, string>();

/** The two choices offered; `mode` is one of them. */
const T35_CHOICES: Choice[] = [
  { value: { mode: "keep-as-one" }, label: "keep-as-one" },
  { value: { mode: "break-down" }, label: "break-down" },
];

// The cards of scenario I (`mockups/ui-09-question-cards.html`; `builder/ui-spec.md` § 1
// item 15, "Keeping an answer as one or breaking it into pieces", ruled as drawn
// 2026-11-27), beside the answer.
const T35_TITLE = "From this answer";
const T35_SEVERAL = {
  label: "Several requirements",
  secondLine: "You name each piece, and each goes to Requirements on its own.",
};
const T35_PIECES_PROMPT = "Name each piece of your answer.";
const T35_PIECES_EXPLANATION =
  "Cut the sentence down to one piece and add it, then the next. If a piece is already in Requirements, pick it below instead, and your answer will be linked to it. Two pieces at least, one of them new.";
/** The rule the pieces card's way out waits on, and the refusal's sentence when an answer breaks it. */
const T35_PIECES_RULE = "two pieces at least, one of them new";

/** The kinds a new piece can take, and the one each piece starts on (ruled 2026-11-27, twelfth). */
function pieceKinds(cells: readonly RequirementType[]): { options: { value: string; label: string }[]; start: { first: string; later: string } } {
  if (cells.length > 1) {
    // After the both way out: the first piece starts on the read, every later one on the second.
    const label = (t: RequirementType): string =>
      t === "read" ? "it shows saved information" : t === "do-ui" ? "the person uses it on the screen" : SINGLE_LABELS[t];
    return { options: cells.map((t) => ({ value: t, label: label(t) })), start: { first: cells[0]!, later: cells[1]! } };
  }
  const cell = cells[0] ?? "do-ui";
  const saved = cell === "do-data" || cell === "read";
  const user: RequirementType = saved ? "do-data" : "do-ui";
  const app: RequirementType = saved ? "read" : "show";
  return {
    options: [
      { value: user, label: SINGLE_LABELS[user] },
      { value: app, label: SINGLE_LABELS[app] },
    ],
    start: { first: cell, later: cell },
  };
}

/** A piece's kind, read with the answer's sort: the person does it, or the app shows it. */
const SINGLE_LABELS: Record<RequirementType, string> = {
  "do-data": "the person does it",
  "do-ui": "the person does it",
  read: "the app shows it",
  show: "the app shows it",
};

function t35FirstCard(answerId: string, quote: Quote, cells: readonly RequirementType[]): Card {
  const one =
    cells.length > 1
      ? {
          label: "Keep it as the two",
          secondLine:
            "One shows the saved information, one is what the person does with it on the screen. The next questions word each.",
        }
      : { label: "One requirement", secondLine: "It goes to Requirements as you wrote it. The next question words it." };
  return {
    step: "one-or-several",
    title: T35_TITLE,
    counter: "Requirements",
    prompt: "Is this one requirement, or several?",
    quote,
    controls: [
      {
        kind: "choice",
        key: "mode",
        sections: [{ options: [{ ...one, value: "one" }, { ...T35_SEVERAL, value: "several" }] }],
      },
    ],
    button: "Next",
    place: { beside: "answers", item: answerId },
  };
}

function t35PiecesCard(doc: WorkingAppSpec, answerId: string, quote: Quote, cells: readonly RequirementType[]): Card {
  const kinds = pieceKinds(cells);
  const rows: EntryRow[] = [
    {
      id: "new",
      header: "Add a piece",
      fields: [
        { kind: "box", key: "description", label: "A piece of your answer", prefill: quote.text },
        { kind: "select", key: "type", label: "Its kind", options: kinds.options, start: kinds.start },
      ],
      addLabel: "Add",
      itemNote: "new",
    },
  ];
  if (doc.requirements.length > 0) {
    rows.push({
      id: "existing",
      header: "Or it is already in Requirements",
      fields: [
        {
          kind: "select",
          key: "requirementId",
          label: "A requirement already made",
          placeholder: "pick a requirement…",
          options: doc.requirements.map((r) => ({ value: r.id, label: r.description })),
        },
      ],
      addLabel: "Add",
      itemNote: "already in Requirements",
      once: true,
    });
  }
  return {
    step: "pieces",
    title: T35_TITLE,
    counter: "Pieces",
    prompt: T35_PIECES_PROMPT,
    explanation: T35_PIECES_EXPLANATION,
    quote,
    controls: [
      {
        kind: "repeat",
        key: "pieces",
        listLabel: "Pieces so far",
        rows,
        done: { label: "No more pieces", hint: T35_PIECES_RULE, min: 2, minOf: { row: "new", min: 1 } },
      },
    ],
    button: "Next",
    place: { beside: "answers", item: answerId },
  };
}

/** The finished break-down: each new piece with its words and kind, each picked requirement linked. */
function brokenDown(given: CardAnswer | undefined): T35Answer {
  const pieces = (Array.isArray(given?.pieces) ? given.pieces : []) as RepeatItem[];
  const attach = pieces.filter((p) => p.entry === "existing").map((p) => p.requirementId!);
  return {
    mode: "break-down",
    requirements: pieces
      .filter((p) => p.entry === "new")
      .map((p) => ({ type: p.type as RequirementType, description: p.description! })),
    ...(attach.length > 0 ? { attachRequirementIds: attach } : {}),
  };
}

/**
 * T3.5 — Set requirement granularity: keep-as-one (pre-filled) or break down; revisable.
 *
 * Keep-as-one is the identity default: one requirement whose description is the answer text
 * echoed verbatim as an editable default — the wizard derives no structure from free text
 * (blind-to-free-text, 2026-05-18). Break-down is `card:answer-fanout` made first-class and
 * user-controlled; a break-down piece may instead name an EXISTING requirement (the attach
 * arm, DQ-59), which gains this answer in its `answerIds`. Re-enterable on an existing
 * answer to split later (an evolution event, OQ-flow-4 — stubbed in v1's forward-only
 * posture).
 */
export const t35: Template<T35Answer> = {
  id: "T3.5",
  title: "Set requirement granularity",
  grounding: "grounded — decisions.md 2026-05-25, the A′ decision",
  trigger: (doc, session) => {
    const materialized = new Set<string>();
    for (const r of doc.requirements) for (const id of r.answerIds) materialized.add(id);
    return [...session.pendingClassifications.keys()]
      .filter((answerId) => !materialized.has(answerId))
      .map((answerId) => ({ target: answerId }));
  },
  prompt:
    "Want to keep this as one thing your app does, or break it into the specific pieces? You can always split it later.",
  responseMode: ["closed-choice", "select-from-prior-text"],
  options: { kind: "static", choices: T35_CHOICES },
  run: ({ doc, session, target }, sofar) => {
    const answerId = target ?? "";
    const quote = { lead: "your answer:", text: answerText(doc, answerId) };
    const cells = session.pendingClassifications.get(answerId) ?? [];
    const mode = sofar[0]?.mode;
    if (mode === undefined) return { card: t35FirstCard(answerId, quote, cells) };
    // One: the answer kept whole, one requirement per cell (the two after Both), its text the answer's.
    if (mode === "one") return { done: { mode: "keep-as-one", requirements: (cells.length > 0 ? cells : [undefined]).map(() => ({})) } };
    if (sofar[1] === undefined) return { card: t35PiecesCard(doc, answerId, quote, cells) };
    return { done: brokenDown(sofar[1]) };
  },
  checks: (doc, session, answer) => [
    ...checkAnswer(answer, (a) => {
      a.each("requirements", (r) => {
        r.id("id", true);
        r.text("description", true);
      });
      a.allExisting("attachRequirementIds", doc.requirements.map((r) => r.id), "requirement", true);
    }),
    ...entriesAt(answer, "requirements").flatMap((_, i) =>
      takenIdProblems({ doc, session }, answer, ["requirements", i, "id"]),
    ),
    ...offeredValueProblems(answer, T35_CHOICES),
    ...piecesProblems(answer),
  ],
  mutate: (doc, session, a, target) => {
    if (target === undefined) return;
    const cells = session.pendingClassifications.get(target) ?? [];
    const answerText = doc.answers.find((ans) => ans.id === target)?.text ?? "";
    const make = idMaker({ doc, session }, a.requirements.map((req) => req.id));
    a.requirements.forEach((req, i) => {
      const type = req.type ?? cells[i] ?? cells[0];
      if (type === undefined) return;
      const id = make("requirement", req.id);
      madeIds.set(req, id);
      if (a.mode === "break-down") session.namedPieces.add(id);
      doc.requirements.push({
        id,
        type,
        answerIds: [target],
        description: req.description ?? answerText,
      });
    });
    // The attach arm (DQ-59): the named existing requirements gain this answer in their
    // provenance set — no node created, no chain queued.
    for (const rid of a.attachRequirementIds ?? []) {
      const existing = doc.requirements.find((r) => r.id === rid);
      if (!existing) continue;
      if (!existing.answerIds.includes(target)) existing.answerIds.push(target);
    }
    session.pendingClassifications.delete(target);
  },
  // Keep-as-one: T4 or T5 words each requirement. Break-down: a piece is already worded, so
  // it goes straight to what T4 and T5 would queue (ruled 2026-11-27, thirteenth).
  queues: (doc, _session, a) =>
    a.requirements.map((req) => {
      const id = req.id ?? madeIds.get(req);
      const type = doc.requirements.find((r) => r.id === id)?.type;
      const data = type === "do-data" || type === "read";
      if (a.mode === "break-down") return data ? "T6" : "T15";
      return type === "do-ui" || type === "do-data" ? "T4" : "T5";
    }),
  mayQueue: ["T4", "T5", "T6", "T15"],
  notes: [
    "Users may omit the do-ui half of a fan-out; the read's component realization incidentally captures the interaction (graceful failure).",
    "Attach (DQ-59): provenance accretes — an attached requirement's own chain never re-runs; its structure already stands. Attach rides break-down only; a wholly-redundant answer is not this arm's ground.",
  ],
};

/**
 * A broken-down answer needs two pieces at least, attached pieces counted, and one of them
 * new; otherwise it is refused and nothing is written (`notes/wizard-flow.md` T3.5, ruled
 * 2026-11-27, twelfth).
 */
function piecesProblems(answer: unknown): Problem[] {
  if (typeof answer !== "object" || answer === null) return [];
  const a = answer as { mode?: unknown; requirements?: unknown; attachRequirementIds?: unknown };
  if (a.mode !== "break-down" || !Array.isArray(a.requirements)) return [];
  const added = a.requirements.length;
  const attached = Array.isArray(a.attachRequirementIds) ? a.attachRequirementIds.length : 0;
  if (added >= 1 && added + attached >= 2) return [];
  return [
    { where: "answer", path: ["requirements"], sentence: "A broken-down answer needs two pieces at least, one of them new." },
  ];
}
