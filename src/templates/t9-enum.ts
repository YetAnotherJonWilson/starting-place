import { checkAnswer } from "../engine/answer-checks";
import type { EnumField } from "../types/appspec";
import type { Card, RepeatItem } from "./cards";
import { addingFieldTitle, besideType, typeAndField } from "./data-cards";
import { clientMergedTypeIds, labelsOnly, type Template, type WorkingAppSpec } from "./support";

export interface T9EnumAnswer {
  /** Step 1 — repeated free-text entries. */
  values: string[];
  /** Step 2 — only offered when the type merges (written + read beyond self, the reads refactor's structural condition); must be one of `values`. */
  tombstoneValue?: string;
}

// No drawing (`notes/experiment-log.md` entry 3). The values are a repeating entry with
// "add another", the list so far above the entry row (§ 1 item 15; scenario A's inputs
// step is the pattern). The removal value is a second card, only when the type merges,
// each value's row disclosing what picking it means, shown and not gating.
function valuesCard(doc: WorkingAppSpec, typeId: string | undefined, typeName: string, field: string): Card {
  return {
    step: "values",
    title: addingFieldTitle(typeName),
    counter: "Values",
    prompt: `What values can “${field}” take?`,
    explanation: "Add each value on its own, such as “to buy” and “bought”. A record holds one of them at a time.",
    controls: [
      {
        kind: "repeat",
        key: "values",
        listLabel: "Values so far",
        rows: [
          {
            id: "value",
            header: "Add a value",
            fields: [{ kind: "line", key: "value", label: "A value" }],
            addLabel: "Add",
            itemNote: "",
          },
        ],
        done: { label: "No more values", hint: "one value at least", min: 1 },
      },
    ],
    button: "Next",
    place: besideType(doc, typeId),
  };
}

function removalCard(doc: WorkingAppSpec, typeId: string | undefined, typeName: string, field: string, values: readonly string[]): Card {
  return {
    step: "removal-value",
    title: addingFieldTitle(typeName),
    counter: "Removal",
    prompt: `Does one of these values mean the ${typeName} is removed?`,
    explanation:
      "People work on the same records in this app, so a removal has to win: another person’s copy must not bring the record back.",
    controls: [
      {
        kind: "choice",
        key: "tombstone",
        sections: [
          {
            options: values.map((v) => ({
              label: v,
              value: v,
              disclosure: `A ${typeName} with “${field}” set to “${v}” wins over any other change to it, from anyone. That is how a removal sticks.`,
            })),
          },
          { header: "Or", options: [{ label: "None of them", value: null, wayOut: true }] },
        ],
      },
    ],
    button: "Next",
    place: besideType(doc, typeId),
  };
}

/**
 * T9-enum — Author an enum field's values and (when applicable) its tombstoneValue.
 *
 * The enum with `tombstoneValue` is the framework's tombstone primitive (DQ-10); the merge
 * rule is implicit — the tombstoneValue-bearing record wins its identity group (DQ-11).
 * TRIAL (reads refactor): the gate reads the structural merge condition — the type is
 * written AND some read draws it from beyond self — instead of the deleted topology enum.
 * The old flow knew merge-ness at modeling time (T13 ran inside the family loop); the new
 * flow learns it only when the first beyond-self read is declared, so an enum authored
 * BEFORE that moment cannot take a tombstone at authoring (no late door exists — a flow
 * gap this trial surfaces; #2's status enum happens to arrive after the shared reads).
 */
export const t9enum: Template<T9EnumAnswer> = {
  id: "T9-enum",
  title: "Author an enum field's values (+ tombstoneValue)",
  grounding: "grounded — decisions.md 2026-05-30 / DQ-10 + DQ-11",
  trigger: (doc) => {
    const hits = [];
    for (const t of doc.dataTypes ?? []) {
      for (const f of t.fields) {
        if (f.type === "enum" && f.values.length === 0) hits.push({ target: `${t.id}.${f.name}` });
      }
    }
    return hits;
  },
  prompt:
    "What are the possible states? Add as many as you need. (merging types only — written and read beyond this user's own repo:) Does one of these values mean 'this record is removed' under merge? Removing in a shared app needs to survive merge so it can't be silently un-removed by another user.",
  responseMode: ["free-text", "closed-choice"],
  options: { kind: "static", choices: labelsOnly(["<each authored value>", "none"]) },
  run: ({ doc, target }, sofar) => {
    const { type, field } = typeAndField(doc, target);
    const typeName = type?.name ?? "";
    const given = sofar[0]?.values;
    if (!Array.isArray(given)) return { card: valuesCard(doc, type?.id, typeName, field) };
    const values = (given as RepeatItem[]).map((item) => item.value ?? "");
    if (type === undefined || !clientMergedTypeIds(doc).has(type.id)) return { done: { values } };
    if (sofar[1] === undefined) return { card: removalCard(doc, type.id, typeName, field, values) };
    const tombstone = sofar[1].tombstone;
    return { done: typeof tombstone === "string" ? { values, tombstoneValue: tombstone } : { values } };
  },
  // `tombstoneValue` is offered as "<each authored value>" or "none", which are not its values: not checked.
  checks: (_doc, _session, answer) =>
    checkAnswer(answer, (a) => {
      a.texts("values");
    }),
  mutate: (doc, _session, a, target) => {
    if (target === undefined) return;
    const [typeId, fieldName] = target.split(".");
    const t = (doc.dataTypes ?? []).find((dt) => dt.id === typeId);
    const f = t?.fields.find((fl): fl is EnumField => fl.name === fieldName && fl.type === "enum");
    if (!f) return;
    f.values = a.values;
    // The same condition as T14's trigger (rider 1: a read an external contract answers
    // does not make the type merge) — a tombstone means nothing where nothing merges.
    const merges = t !== undefined && clientMergedTypeIds(doc).has(t.id);
    if (a.tombstoneValue !== undefined && merges && a.values.includes(a.tombstoneValue)) {
      f.tombstoneValue = a.tombstoneValue;
    }
  },
  queues: () => ["T9"],
  mayQueue: ["T9"],
  notes: [
    "Transparency note on tombstone set: 'a record with <fieldName> = <tombstoneValue> will win over any other write in its identity group across users — by design.' Disclosure, not gated.",
    "Skipped on self-only types for now (deferred until an example demands uniform lifecycle treatment across read postures).",
    "The old ordering invariant (T13 before the enum's second beat) is dead with the per-type topology question — the gate reads the reads[] layer at answer time instead.",
  ],
};
