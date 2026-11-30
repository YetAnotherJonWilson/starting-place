import { article } from "../engine/names";
import { checkAnswer } from "../engine/answer-checks";
import { rowsFor, type Card, type CardAnswer } from "./cards";
import { addingFieldTitle, besideType, fieldNameRefused, typeLine } from "./data-cards";
import {
  isReservedField,
  offeredValueProblems,
  type Choice,
  type Template,
  type WorkingAppSpec,
  type WorkingDataType,
} from "./support";

/**
 * The T9-selectable menu (OQ-flow-2's accreted closed set). Routers sub-flow rather than
 * writing a field kind directly: `file-media` → T9-media (blob vs external-link text),
 * `object-list` → T9-object, `external-id` → T9-external-id. Reserved/derived kinds
 * (`id` / `provenance` / `record-snapshot`) are NEVER offered — record-level machinery,
 * auto-added by T14/T17 or introduced whole by T18. `list-of-reference` (DQ-71, ruled
 * 2026-09-03) is `reference`'s list-valued sibling — same `refTarget`, no sub-flow.
 */
export type T9Choice =
  | { fieldName: string; required: boolean; fieldType: "text" | "number" | "yes-no" | "date" }
  | { fieldName: string; required: boolean; fieldType: "reference" | "list-of-reference"; refTarget: string }
  | { fieldName: string; required: boolean; fieldType: "enum" | "file-media" | "object-list" | "external-id" };

export type T9Answer = T9Choice | { done: true };

/**
 * The field kinds offered: ten fixed rows, the eight kinds and the two reference kinds
 * with no type in them (`builder/ui-spec.md` § 1 item 15, "The two menus that grow",
 * drawn as scenario E). Which type a reference points to is asked on a card of its own,
 * listing every modeled type, the one being edited included (DQ-71, 2026-09-03): a record
 * may point at another of its own kind.
 */
const T9_KINDS: { fieldType: T9Choice["fieldType"]; label: string; secondLine?: string }[] = [
  { fieldType: "text", label: "Text" },
  { fieldType: "number", label: "Number" },
  { fieldType: "yes-no", label: "Yes or no" },
  { fieldType: "date", label: "Date" },
  { fieldType: "enum", label: "One of a fixed set of values", secondLine: "a status, a category" },
  { fieldType: "file-media", label: "A file or picture", secondLine: "uploaded, or a link" },
  { fieldType: "object-list", label: "A list of smaller records", secondLine: "each with its own fields" },
  { fieldType: "external-id", label: "A reference to an outside catalog", secondLine: "a book, a film, a place" },
  { fieldType: "reference", label: "A reference to another data type", secondLine: "one record of another kind, or of this kind" },
  { fieldType: "list-of-reference", label: "A list of references to another data type", secondLine: "several such records" },
];

const T9_CHOICES: Choice[] = T9_KINDS.map((k) => ({
  value: { fieldType: k.fieldType },
  label: k.label,
  ...(k.secondLine !== undefined ? { secondLine: k.secondLine } : {}),
}));

const isReferenceKind = (fieldType: unknown): fieldType is "reference" | "list-of-reference" =>
  fieldType === "reference" || fieldType === "list-of-reference";

// The four cards of scenario E (`mockups/ui-09-question-cards.html`; § 1 item 15), beside
// the data type: the field's name with "No more fields", the ten kinds, which type for the
// two reference kinds, required or optional.
function nameCard(doc: WorkingAppSpec, t: WorkingDataType): Card {
  const shown = t.fields.filter((f) => !isReservedField(f)).map((f) => f.name);
  return {
    step: "field-name",
    title: addingFieldTitle(t.name),
    counter: "Field name",
    prompt: `What’s something you’d record about ${article(t.name)} ${t.name}?`,
    explanation:
      shown.length > 0 ? `One field at a time. A ${t.name} already has ${listed(shown)}.` : "One field at a time, starting with the first.",
    controls: [
      { kind: "line", key: "fieldName", label: "Field name", required: true, refuse: fieldNameRefused(t.fields.map((f) => f.name)) },
      ...(shown.length > 0 ? [{ kind: "way-out" as const, label: "No more fields", value: { done: true } }] : []),
    ],
    button: "Next",
    place: besideType(doc, t.id),
  };
}

function kindCard(doc: WorkingAppSpec, t: WorkingDataType, fieldName: string): Card {
  return {
    step: "field-kind",
    title: addingFieldTitle(t.name),
    counter: "Field kind",
    prompt: `What kind of thing is “${fieldName}”?`,
    explanation: "Ten kinds. The last two link this record to another; the next card asks which type.",
    controls: [{ kind: "choice", key: "fieldType", sections: [{ options: rowsFor(T9_CHOICES, "fieldType") }] }],
    button: "Next",
    place: besideType(doc, t.id),
  };
}

function whichTypeCard(doc: WorkingAppSpec, t: WorkingDataType, fieldName: string, list: boolean): Card {
  return {
    step: "which-type",
    title: addingFieldTitle(t.name),
    counter: "Which type",
    prompt: `Which type does “${fieldName}” point to?`,
    explanation: list
      ? "Several records of that type. A record can point to others of its own kind."
      : "One record of that type. A record can point to another of its own kind.",
    controls: [
      {
        kind: "choice",
        key: "refTarget",
        sections: [
          {
            options: (doc.dataTypes ?? []).map((other) => ({
              label: other.name,
              secondLine: other.id === t.id ? "another one of these" : typeLine(other),
              value: other.id,
            })),
          },
        ],
      },
    ],
    button: "Next",
    place: besideType(doc, t.id),
  };
}

function requiredCard(doc: WorkingAppSpec, t: WorkingDataType, fieldName: string): Card {
  return {
    step: "required",
    title: addingFieldTitle(t.name),
    counter: "Required",
    prompt: `Must every ${t.name} have ${article(fieldName)} “${fieldName}”, or is it optional?`,
    explanation: "Required fields have to be filled in before a record is saved.",
    controls: [
      {
        kind: "choice",
        key: "required",
        sections: [{ options: [{ label: "Every one must have it", value: true }, { label: "Optional", value: false }] }],
      },
    ],
    button: "Next",
    place: besideType(doc, t.id),
  };
}

/** Names joined as a sentence lists them: “A”, “A and B”, “A, B and C”. */
function listed(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]!}`;
}

/**
 * T9 — Add a field.
 *
 * The `required` flag: elicited as T9's third beat — name → type → required-or-optional, a
 * closed choice per field (finding 17, ratified 2026-07-21). Applies inside T9-object's
 * recursion by construction (the finding-5 by-reference ruling).
 */
export const t9: Template<T9Answer> = {
  id: "T9",
  title: "Add a field",
  grounding:
    "extrapolated for the slot; field-type list and reference framing grounded — verbatim in decisions.md; enum DQ-10; media DQ-16; object-list DQ-15; external-id DQ-25; list-of-reference + self-reference DQ-71 (2026-09-03)",
  trigger: (doc) =>
    (doc.dataTypes ?? [])
      .filter(
        (t) =>
          t.source === "new" &&
          t.fields.filter((f) => !isReservedField(f)).length === 0,
      )
      .map((t) => ({ target: t.id })),
  prompt:
    "What's something you'd record about a <type name>? (field name, then field type, then: must every <type name> have this, or is it optional?)",
  responseMode: ["select-from-prior-text", "free-text", "closed-choice"],
  options: {
    kind: "computed",
    describe:
      "ten fixed rows: text / number / yes-no / date / enum / file-media / a list of … / a reference to an external catalog / a reference to another data type / a list of references to another data type; which type a reference points to — any DataType, the type being edited INCLUDED (a self-reference, DQ-71: #24's Request.mergedInto / mergedFrom) — is the answer's refTarget",
    choices: () => T9_CHOICES,
  },
  run: ({ doc, target }, sofar) => {
    const t = (doc.dataTypes ?? []).find((dt) => dt.id === target);
    // The type is always there when T9 is asked; without it there is nothing to add to.
    if (t === undefined) return { done: { done: true } };
    const [first, second, third, fourth] = sofar as (CardAnswer | undefined)[];
    if (first === undefined) return { card: nameCard(doc, t) };
    if (first.done === true) return { done: { done: true } };
    const fieldName = String(first.fieldName ?? "").trim();
    if (second === undefined) return { card: kindCard(doc, t, fieldName) };
    const fieldType = second.fieldType as T9Choice["fieldType"];
    if (isReferenceKind(fieldType)) {
      if (third === undefined) return { card: whichTypeCard(doc, t, fieldName, fieldType === "list-of-reference") };
      if (fourth === undefined) return { card: requiredCard(doc, t, fieldName) };
      return { done: { fieldName, fieldType, refTarget: String(third.refTarget), required: fourth.required === true } };
    }
    if (third === undefined) return { card: requiredCard(doc, t, fieldName) };
    return { done: { fieldName, fieldType, required: third.required === true } as T9Choice };
  },
  // The field's name is a name, and not one the wizard keeps for a field of its own
  // (`notes/wizard-flow.md`, T9, "Names the wizard keeps"). The loop's end, `{ done: true }`,
  // is an exit and not a choice: it carries nothing else and passes.
  // A reference's `refTarget` names a data type of the app.
  checks: (doc, _session, answer) => {
    let done = false;
    const problems = checkAnswer(answer, (a) => {
      if (a.has("done")) {
        done = true;
        return;
      }
      a.fieldName("fieldName");
      a.yesNo("required");
      if (isReferenceKind(a.value("fieldType"))) a.existing("refTarget", (doc.dataTypes ?? []).map((t) => t.id), "data type");
    });
    return done ? problems : [...problems, ...offeredValueProblems(answer, T9_CHOICES)];
  },
  mutate: (doc, session, a, target) => {
    if ("done" in a || target === undefined) return;
    const t = (doc.dataTypes ?? []).find((dt) => dt.id === target);
    if (!t) return;
    switch (a.fieldType) {
      case "text":
      case "number":
      case "yes-no":
      case "date":
        t.fields.push({ name: a.fieldName, type: a.fieldType, required: a.required });
        break;
      case "reference":
        t.fields.push({ name: a.fieldName, type: "reference", refTarget: a.refTarget, required: a.required });
        break;
      case "list-of-reference":
        // Typed like reference, list-valued (DQ-71): no sub-flow — the target is the answer.
        t.fields.push({ name: a.fieldName, type: "list-of-reference", refTarget: a.refTarget, required: a.required });
        break;
      case "enum":
        // Values authored by the T9-enum sub-flow (its trigger: an enum with empty values).
        t.fields.push({ name: a.fieldName, type: "enum", values: [], required: a.required });
        break;
      case "object-list":
        // Sub-fields authored by the T9-object one-level recursion.
        t.fields.push({ name: a.fieldName, type: "object-list", fields: [], required: a.required });
        break;
      case "external-id":
        // Authorities (optional) authored by T9-external-id.
        t.fields.push({ name: a.fieldName, type: "external-id", required: a.required });
        break;
      case "file-media":
        // No field kind exists until T9-media picks upload (blob) vs external link (text).
        session.pendingField = { dataTypeId: target, name: a.fieldName, required: a.required };
        break;
    }
  },
  queues: (_doc, _session, a) => {
    if ("done" in a) return [];
    switch (a.fieldType) {
      case "enum":
        return ["T9-enum", "T9"];
      case "file-media":
        return ["T9-media"];
      case "object-list":
        return ["T9-object", "T9"];
      case "external-id":
        return ["T9-external-id", "T9"];
      default:
        return ["T9"];
    }
  },
  mayQueue: ["T9", "T9-enum", "T9-media", "T9-object", "T9-external-id"],
  notes: [
    "Skipped/deferred for source:'existing-lexicon' types (DQ-19) — the field set is a declared projection accreted at T12.",
    "The trigger covers the no-fields state only (reserved auto-added fields excluded); 'add another' firings are the T9 self-queue.",
    "Self-reference (DQ-71, 2026-09-03): the which-type card lists the type being edited as “another one of these” — a record may link to others of its own kind (#24's Request.mergedInto and mergedFrom).",
    "The menu is ten fixed rows (`builder/ui-spec.md` § 1 item 15, ruled 2026-09-19; scenario E): the two reference rows carry no type, and the which-type card asks for `refTarget`.",
    "`list-of-reference` (DQ-71): the closed field-kind set grows by one (DQ-16's precedent) — an array of references to `refTarget`, NOT an object-list wrapping one reference sub-field (that reading was ruled a reading, not the shape). No sub-flow; the list is authored in one beat like a reference.",
  ],
};
