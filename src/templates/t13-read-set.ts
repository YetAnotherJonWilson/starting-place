import { checkAnswer } from "../engine/answer-checks";
import type { ReadReturns, ReadSet, TypedInput } from "../types/appspec";
import { checkReturns, checkTypedInputs, inputsAt, recordInput } from "./inputs";
import { findType, labelsOnly, refusal, type Template, type WorkingAppSpec } from "./support";
import { newId } from "../engine/ids";
import type { Card, FormItem, Run } from "./cards";
import {
  inputsCard,
  inputsGot,
  inputsPart,
  kindsCard,
  READ_PLACE,
  besideReadType,
  readTypeOf,
  READ_TITLE,
  requirementWords,
  returnsCard,
  returnsOf,
  typeName,
  walkSteps,
  type Got,
  type StepDef,
} from "./read-cards";

/**
 * TRIAL (reads refactor, ratified 2026-09-01): T13's answer — the read's declaration for
 * a listable SET of people. The three ratified forms (point 8, none prohibited):
 * a literal DID list (`set: ["did:…", …]` — specific people named now, identities in the
 * spec), deploy-configured (`set: "configured"` — decided at setup), or data-derived
 * (`set: { of: "input", input?, field }` — the app manages membership itself: start at the
 * read's record-typed input and follow the named declared field, the DQ-71 shape).
 * Typed inputs (DQ-69 + DQ-70, 2026-09-04): `inputs[]` replaces the single `input`; the
 * returns may name several types as one list (the shared checks apply).
 */
export interface T13Answer {
  readId: string;
  returns: ReadReturns;
  /** The read's typed inputs; a record-typed one is required for the data-derived form (the derivation starts at that record). */
  inputs?: TypedInput[];
  set: ReadSet;
}

/**
 * T13 — Declare whose records a shared read shows (the set question).
 *
 * TRIAL (reads refactor): the old type-level "who writes this data?" is gone — types no
 * longer carry topology; the fact was always per-read. T6's loop-end follow-up now asks
 * "whose records does this show?" (self / a set / the network / worked out), and only a
 * read that is NOT plainly `from:"self"` costs more questions: the set arm routes here,
 * the network/derived arms route T16. This template writes the `reads[]` node for the
 * set case — client-answerable (the set is enumerable, the DQ-44 floor holds), so no
 * `answeredBy` contract is authored.
 *
 * The old `multi-writer-merge` decomposes into the `from:{set}` written here plus
 * `mergeIdentity` on the type — T14's structural trigger picks the type up the moment
 * this node lands (a written type now read beyond self).
 */
// ---------------------------------------------------------------------------
// The run of cards (undrawn; built from scenario A's cards, `notes/experiment-log.md`
// entry 3, in appspec-design): which people, what it returns, its inputs, then the people
// named, or the field that lists them. No Skip: this finishes the whose-records answer.
// ---------------------------------------------------------------------------

function whichPeopleCard(doc: WorkingAppSpec, words: string): Card {
  const anyField = (doc.dataTypes ?? []).some((t) => t.fields.length > 0);
  return {
    step: "which-people",
    title: READ_TITLE,
    counter: "Which people",
    prompt: `Which people’s records does “${words}” show?`,
    explanation:
      "Naming people puts them in the app’s description, which suits a family app. Deciding at setup leaves the list to whoever runs the app. Or the app keeps the list in its own records, so adding or removing someone changes what the read shows.",
    controls: [
      {
        kind: "choice",
        key: "set",
        sections: [
          {
            options: [
              { label: "People you name now", secondLine: "their identities go into the app’s description", value: "named" },
              { label: "Decided when the app is set up", secondLine: "whoever runs the app names them", value: "configured" },
              anyField
                ? { label: "People the app keeps a list of", secondLine: "a field of a record this read is given lists them", value: "kept" }
                : { label: "People the app keeps a list of", secondLine: "needs a saved record with a field that lists them", value: null, disabled: true },
            ],
          },
        ],
      },
    ],
    button: "Next",
    place: READ_PLACE,
  };
}

function peopleCard(): Card {
  return {
    step: "people",
    title: READ_TITLE,
    counter: "The people",
    prompt: "Who are they?",
    explanation: "Give each person’s identity, the DID that starts “did:”.",
    controls: [
      {
        kind: "form",
        key: "people",
        fields: [{ kind: "text", key: "did", label: "Their DID", required: true }],
        many: { listLabel: "Named so far", header: "Add a person", addLabel: "Add", done: { label: "No more people", hint: "one person at least", min: 1 } },
      },
    ],
    button: "Done",
    place: READ_PLACE,
  };
}

function membersCard(doc: WorkingAppSpec, inputs: readonly TypedInput[]): Card {
  const records = inputs.filter((i) => "dataTypeId" in i.type);
  const options = records.flatMap((i) => {
    const t = findType(doc, (i.type as { dataTypeId: string }).dataTypeId);
    return (t?.fields ?? []).map((f) => ({
      label: records.length > 1 ? `${i.name}: ${f.name}` : f.name,
      secondLine: `of the ${t!.name} it is given`,
      value: { ...(records.length > 1 ? { input: i.name } : {}), of: "input", field: f.name },
    }));
  });
  const names = [...new Set(records.map((i) => typeName(doc, (i.type as { dataTypeId: string }).dataTypeId)))].join(" or ");
  return {
    step: "members",
    title: READ_TITLE,
    counter: "The list of people",
    prompt: `Which field of the ${names} lists the people?`,
    explanation: "The read starts at the record it is given and gathers the records of everyone that field names.",
    controls: [{ kind: "choice", key: "members", sections: [{ options }] }],
    button: "Done",
    place: READ_PLACE,
  };
}

function t13Steps(doc: WorkingAppSpec, target: string | undefined): StepDef[] {
  const set = (got: Got): unknown => got["which-people"]?.set;
  return [
    { step: "which-people", card: () => whichPeopleCard(doc, requirementWords(doc, target)) },
    { step: "returns", card: () => returnsCard(doc, target) },
    { step: "kinds", applies: (got) => got.returns?.returns === "several", card: () => kindsCard(doc, target) },
    {
      step: "inputs",
      card: (got) => {
        const card = inputsCard(doc, set(got) === "kept" ? { needsRecord: true } : {});
        return set(got) === "configured" ? { ...card, button: "Done" } : card;
      },
    },
    { step: "people", applies: (got) => set(got) === "named", card: () => peopleCard() },
    { step: "members", applies: (got) => set(got) === "kept", card: (got) => membersCard(doc, inputsGot(got)) },
  ];
}

const t13Run: Run<T13Answer> = ({ doc, session, target }, sofar) => {
  const step = walkSteps(t13Steps(doc, target), sofar);
  if ("card" in step) return besideReadType(step, readTypeOf(doc, target));
  const { got } = step;
  const form = got["which-people"]?.set;
  const inputs = inputsGot(got);
  const set: ReadSet =
    form === "named"
      ? ((got.people?.people ?? []) as FormItem[]).map((p) => (p.did ?? "").trim())
      : form === "kept"
        ? (got.members?.members as unknown as ReadSet)
        : "configured";
  return {
    done: {
      readId: newId({ doc, session }, "read"),
      returns: returnsOf(got)!,
      ...inputsPart(inputs),
      set,
    },
  };
};

export const t13: Template<T13Answer> = {
  id: "T13",
  title: "Declare whose records a shared read shows",
  grounding:
    "TRIAL — reads refactor ratified 2026-09-01 (notes/reads-refactor.md points 4/5/8); supersedes the DQ-8/DQ-12 type-topology question",
  trigger: () => [],
  queuedOnly: true,
  prompt:
    "Which set of people does this read draw from? Specific people you name now (their identities go into the spec) — decided at setup (whoever deploys the app configures the members) — or the app manages membership itself (the members are derived from the app's own records, starting from the record this read is given and following one of its fields)?",
  guidance:
    "All three are legitimate: naming people hardcodes the set into the spec (fine for a personal or family app); deciding at setup keeps the spec portable and leaves the roster to deployment; app-managed membership makes the roster data the app writes (invites, a members field) — the read's corpus follows it, so removing a member drops their records on the next merge.",
  responseMode: ["closed-choice", "free-text", "select-from-prior-text"],
  run: t13Run,
  options: {
    kind: "static",
    choices: labelsOnly([
      "specific people I'll name (a literal list of identities, in the spec)",
      "decided at setup (configured at deploy)",
      "the app manages membership itself (derived from the app's own data, starting at this read's input record)",
    ]),
  },
  // The offered choices are sentences, not the forms `set` takes, so its value is not
  // checked here, only that it is there; what is inside `returns`, `inputs` and a
  // data-derived `set`, `mutate` checks.
  checks: (_doc, _session, answer) =>
    checkAnswer(answer, (a) => {
      a.id("readId");
      a.namedValues("returns");
      a.list("inputs", true);
      a.present("set");
    }),
  mutate: (doc, _session, a, target) => {
    if ("input" in a) {
      throw refusal(["input"], "a read's caller parameter is a typed input now (DQ-69 + DQ-70, 2026-09-04): `inputs: [{name, type: {dataTypeId}, startsFrom?}]` — the single `input` slot is gone");
    }
    checkReturns(doc, a.returns, ["returns"]);
    checkTypedInputs(doc, `read ${a.readId}`, a.inputs, inputsAt(["inputs"]));
    // The set grammar's own small checks (point 8; the DQ-60 no-forward-reference mirror).
    if (Array.isArray(a.set)) {
      if (a.set.length === 0) throw refusal(["set"], "a literal set must name at least one identity (DID)");
    } else if (typeof a.set === "object") {
      const input = recordInput(a.inputs, a.set.input, "a data-derived set", ["set"]);
      const inputType = findType(doc, (input.type as { dataTypeId: string }).dataTypeId)!;
      const followed = a.set.field;
      if (!inputType.fields.some((f) => f.name === followed)) {
        throw refusal(["set", "field"], `data-derived set: ${inputType.id} has no field ${followed}`);
      }
    }
    doc.reads = doc.reads ?? [];
    doc.reads.push({
      id: a.readId,
      returns: a.returns,
      ...(a.inputs !== undefined && a.inputs.length > 0 ? { inputs: a.inputs } : {}),
      from: { set: a.set },
    });
    // The tie, both edges (DQ-60 2b, unchanged mechanics): the requirement's own readIds
    // edge always; the consuming component's bindings when already formed.
    if (target !== undefined) {
      const req = doc.requirements.find((r) => r.id === target);
      if (req !== undefined && !(req.readIds ?? []).includes(a.readId)) {
        req.readIds = [...(req.readIds ?? []), a.readId];
      }
      const c = doc.components.find((comp) => (comp.bindings.requirementIds ?? []).includes(target));
      if (c !== undefined && !(c.bindings.readIds ?? []).includes(a.readId)) {
        c.bindings.readIds = [...(c.bindings.readIds ?? []), a.readId];
      }
    }
  },
  queues: (_doc, _session, a) => (a.inputs !== undefined && a.inputs.length > 0 ? ["T11"] : []),
  mayQueue: ["T11"],
  notes: [
    "Reached only from T6's loop-end follow-up (readFrom:'set') — a plain self read never costs this question (the unmarked default stays as light as before).",
    "Client-answerable by construction: a set is enumerable (after at most one extra read for the data-derived form), so no answeredBy contract is authored — the DQ-44 floor is safe.",
    "Data-derived membership admits ONLY the single-field follow from the record-typed input (the ratified note's shape; `set.input` names which input when several are declared — typed inputs, 2026-09-04).",
    "Typed inputs (DQ-69 + DQ-70, 2026-09-04): `inputs[]` with the same typing and starting-source checks as T16's; the returns may be multi-type. A per-row facet and a declared sort are not offered on a set read here — no example has needed them; they stay T16's (a network read's).",
    "The old T13 asked topology per TYPE at modeling time; the sharing question now lands at the read, so the T14 identity question follows the first beyond-self read instead of the type's creation.",
  ],
};
