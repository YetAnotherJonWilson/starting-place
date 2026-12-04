import { checkAnswer } from "../engine/answer-checks";
import { newId, takenIdProblems } from "../engine/ids";
import type { Card } from "./cards";
import { typeNameInUse } from "./data-cards";
import { createdField, labelsOnly, repointComponents, type Template, type WorkingAppSpec } from "./support";
import { NEW_TYPE_TITLE } from "./t7-cardinality";

export interface T8Answer {
  /** The new data type's id; without one the engine makes it (`schema/v0.md` § Validity, *Ids*). */
  id?: string;
  name: string;
}

// No drawing (`notes/build-log.md` entry 3): one line, beside Data, with the
// name-in-use sentence under it (§ 1 item 15, § 2 item 5). The flow's yes/no folds into
// giving the name: a type must have one.
function t8Card(doc: WorkingAppSpec): Card {
  return {
    step: "name",
    title: NEW_TYPE_TITLE,
    counter: "Name",
    prompt: "What is one of these called?",
    explanation: "A short name for one record, like “Grocery item” or “Booking”. It names the data type on the map.",
    controls: [{ kind: "line", key: "name", label: "Name", required: true, refuse: typeNameInUse(doc) }],
    button: "Next",
    place: { beside: "data" },
  };
}

/**
 * T8 — "Does it have a name?" (then: "What should we call it?")
 *
 * Creates the DataType node from the draft and writes the requirement's own `dataTypeIds`
 * edge (finding 9 resolved; T15 copies it onto the formed component). The flow gives no
 * path for a "no" answer — a type must be named (schema requires `name`); the yes/no is an
 * elicitation nicety folded into supplying the name.
 */
export const t8: Template<T8Answer> = {
  id: "T8",
  title: "Name the new data type",
  grounding: "directly grounded — verbatim",
  trigger: (_doc, session) =>
    // Target = the routing requirement, for the same per-draft ledger identity as T7
    // (finding 20).
    session.draftDataType !== undefined && session.draftDataType.cardinality !== undefined
      ? [{ target: session.draftDataType.forRequirementId }]
      : [],
  prompt: "Does it have a name? What should we call it?",
  responseMode: ["closed-choice", "select-from-prior-text", "free-text"],
  options: { kind: "static", choices: labelsOnly(["yes", "no"]) },
  run: ({ doc }, sofar) => {
    const name = sofar[0]?.name;
    if (typeof name !== "string") return { card: t8Card(doc) };
    return { done: { name: name.trim() } };
  },
  checks: (doc, session, answer) => [
    ...checkAnswer(answer, (a) => {
      a.id("id", true);
      a.name("name");
    }),
    ...takenIdProblems({ doc, session }, answer, ["id"]),
  ],
  mutate: (doc, session, a) => {
    const draft = session.draftDataType;
    if (!draft) return;
    const id = a.id ?? newId({ doc, session }, "dataType");
    doc.dataTypes = doc.dataTypes ?? [];
    doc.dataTypes.push({
      id,
      name: a.name,
      ...(draft.cardinality !== undefined ? { cardinality: draft.cardinality } : {}),
      source: "new",
      fields: [createdField()],
    });
    const req = doc.requirements.find((r) => r.id === draft.forRequirementId);
    if (req) req.dataTypeIds = [...(req.dataTypeIds ?? []), id];
    // A requirement formed into a component whose data type was deleted (build-log entry 36).
    repointComponents(doc, draft.forRequirementId, id);
    delete session.draftDataType;
  },
  queues: () => ["T9"],
  mayQueue: ["T9"],
  notes: [
    "No per-type topology question follows creation anymore (reads refactor, 2026-09-01): where a type's records come from is each READ's declaration, asked at the attach loop's end (T6's whose-records follow-up → T13/T16).",
  ],
};
