import { checkAnswer } from "../engine/answer-checks";
import type { ObjectListField, SubField } from "../types/appspec";
import type { Card, RepeatItem } from "./cards";
import { addingFieldTitle, besideType, typeAndField } from "./data-cards";
import type { Template, WorkingAppSpec, WorkingDataType } from "./support";

/**
 * The kinds a smaller record's field can take, as one dropdown: T9's kinds minus "a list of
 * smaller records" (2026-07-12 ruling), with the file's upload-or-link and a reference's
 * type folded into the row. A fixed set of values is left out until the entry row can take
 * its values.
 */
function subKinds(doc: WorkingAppSpec, editing: string | undefined): { value: string; label: string }[] {
  return [
    { value: "text", label: "Text" },
    { value: "number", label: "Number" },
    { value: "yes-no", label: "Yes or no" },
    { value: "date", label: "Date" },
    { value: "blob", label: "An uploaded file or picture" },
    { value: "link", label: "A link to a file or picture" },
    { value: "external-id", label: "A reference to an outside catalog" },
    ...(doc.dataTypes ?? []).flatMap((t: WorkingDataType) => {
      const self = t.id === editing ? " (another one of these)" : "";
      return [
        { value: `reference:${t.id}`, label: `A reference to ${t.name}${self}` },
        { value: `list-of-reference:${t.id}`, label: `A list of references to ${t.name}${self}` },
      ];
    }),
  ];
}

/** One added row of the card, as the sub-field it describes. */
function subField(item: RepeatItem): SubField {
  const name = item.name ?? "";
  const required = item.required === "yes";
  const kind = item.kind ?? "text";
  const colon = kind.indexOf(":");
  if (colon >= 0) {
    const refTarget = kind.slice(colon + 1);
    return kind.startsWith("list-of-reference")
      ? { name, type: "list-of-reference", refTarget, required }
      : { name, type: "reference", refTarget, required };
  }
  if (kind === "link") return { name, type: "text", required };
  if (kind === "number" || kind === "yes-no" || kind === "date" || kind === "blob" || kind === "external-id") {
    return { name, type: kind, required };
  }
  return { name, type: "text", required };
}

// No drawing (`notes/experiment-log.md` entry 3): one card for the whole list of fields,
// a repeating entry whose row is a field's name, its kind and whether it is required.
function subFieldsCard(doc: WorkingAppSpec, typeId: string | undefined, typeName: string, field: string): Card {
  return {
    step: "sub-fields",
    title: addingFieldTitle(typeName),
    counter: "Smaller records",
    prompt: `Each “${field}” is a small record of its own. What do you record about each one?`,
    explanation:
      "Add its fields one at a time. Use this for details that belong to the record and are edited with it. Something with a life of its own is better as a data type of its own, with a reference to it.",
    controls: [
      {
        kind: "repeat",
        key: "fields",
        listLabel: "Fields so far",
        rows: [
          {
            id: "field",
            header: "Add a field",
            fields: [
              { kind: "line", key: "name", label: "Field name" },
              { kind: "select", key: "kind", label: "Its kind", options: subKinds(doc, typeId) },
              {
                kind: "select",
                key: "required",
                label: "Required or optional",
                options: [
                  { value: "yes", label: "required" },
                  { value: "no", label: "optional" },
                ],
                start: { first: "no", later: "no" },
              },
            ],
            addLabel: "Add",
            itemNote: "",
          },
        ],
        done: { label: "No more fields", hint: "one field at least", min: 1 },
      },
    ],
    button: "Next",
    place: besideType(doc, typeId),
  };
}

export interface T9ObjectAnswer {
  /**
   * Authored by a one-level T9 recursion over T9's own menu minus `a list of …`
   * (2026-07-12 ruling) — the engine re-enters T9 per sub-field; the completed set lands
   * here. The `SubField` type enforces the exclusions by construction (no nested
   * object-list; no reserved/derived kinds — a sub-object has no record identity).
   */
  fields: SubField[];
}

/** T9-object — Author an embedded ordered sub-record (`object-list`). */
export const t9object: Template<T9ObjectAnswer> = {
  id: "T9-object",
  title: "Author an embedded ordered sub-record (object-list)",
  grounding: "grounded — decisions.md 2026-06-01 / DQ-15; sub-object kinds re-defined 2026-07-12 (finding 5)",
  trigger: (doc) => {
    const hits = [];
    for (const t of doc.dataTypes ?? []) {
      for (const f of t.fields) {
        if (f.type === "object-list" && f.fields.length === 0) hits.push({ target: `${t.id}.${f.name}` });
      }
    }
    return hits;
  },
  prompt:
    "Each <field name> is a small repeating thing with its own details. What do you record about each one? (Use this for sub-data interior to this type, edited with it — no independent identity, ordering intrinsic. For sub-data with its own lifecycle, use a reference to a separate collection instead.)",
  responseMode: "sub-flow",
  run: ({ doc, target }, sofar) => {
    const { type, field } = typeAndField(doc, target);
    const given = sofar[0]?.fields;
    if (!Array.isArray(given)) return { card: subFieldsCard(doc, type?.id, type?.name ?? "", field) };
    return { done: { fields: (given as RepeatItem[]).map(subField) } };
  },
  checks: (_doc, _session, answer) =>
    checkAnswer(answer, (a) => {
      a.each("fields", (f) => {
        f.name("name");
        f.present("type");
        f.yesNo("required");
      });
    }),
  mutate: (doc, _session, a, target) => {
    if (target === undefined) return;
    const [typeId, fieldName] = target.split(".");
    const t = (doc.dataTypes ?? []).find((dt) => dt.id === typeId);
    const f = t?.fields.find((fl): fl is ObjectListField => fl.name === fieldName && fl.type === "object-list");
    if (f) f.fields = a.fields;
  },
  queues: () => ["T9"],
  mayQueue: ["T9"],
  notes: [
    "Ordering is positional (array order) — no `order` field is added.",
    "One-level cap: `a list of …` is NOT offered inside the recursion (v0).",
  ],
};
