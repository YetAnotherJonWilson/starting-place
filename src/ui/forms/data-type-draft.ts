/**
 * The data type's form as data (`builder/ui-spec.md` § 1 item 17, in appspec-design; drawn in
 * `mockups/ui-30-data-type-form.html`): a draft taken from the type when the form opens, the
 * name checks that keep Save off, the type written back from the draft, and the fields the
 * draft renamed. Pure, so the form's rules are tested without a page; the drawing is
 * `./data-type-form.ts`. Nothing reaches the app until Save hands the document in through the
 * engine's door.
 *
 * Left off, per `notes/experiment-log.md` entry 16: the Private switch, which has no field in
 * the schema yet.
 */

import { sameName } from "../../engine/names";
import { fieldNameRefused } from "../../templates/data-cards";
import { clientMergedTypeIds, type WorkingAppSpec, type WorkingDataType } from "../../templates";
import type { Field, SubField } from "../../types/appspec";
import type { FieldRename } from "../changes";
import { NAME_SENTENCES } from "./words";

/** The ten kinds a person picks for a field (ui-09 scenario E, T9's menu), in the menu's order. */
export type FormKind =
  | "text"
  | "number"
  | "yes-no"
  | "date"
  | "enum"
  | "file"
  | "object-list"
  | "external-id"
  | "reference"
  | "list-of-reference";

/** The kind menu's rows: T9's labels (`src/templates/t9-field.ts`). */
export const FORM_KINDS: { kind: FormKind; label: string }[] = [
  { kind: "text", label: "Text" },
  { kind: "number", label: "Number" },
  { kind: "yes-no", label: "Yes or no" },
  { kind: "date", label: "Date" },
  { kind: "enum", label: "One of a fixed set of values" },
  { kind: "file", label: "A file or picture" },
  { kind: "object-list", label: "A list of smaller records" },
  { kind: "external-id", label: "A reference to an outside catalog" },
  { kind: "reference", label: "A reference to another data type" },
  { kind: "list-of-reference", label: "A list of references to another data type" },
];

/** One field row of the draft. */
export interface FieldDraft {
  /** Stable while the form is open, for the row's controls. */
  key: string;
  /** The field's name when the form opened; absent for a field added in the form. */
  was?: string;
  name: string;
  kind: FormKind;
  required: boolean;
  refTarget: string;
  values: string[];
  authorities: string[];
  store: "upload" | "link";
  details: FieldDraft[];
  /** A field the app keeps for itself (id, where a record came from): shown, never changed. */
  locked?: Field;
  /** What the form does not show of the field, kept as it was (a file's accepted kinds). */
  kept: Partial<Field>;
}

/** The whole draft. */
export interface TypeDraft {
  id: string;
  name: string;
  adopted: boolean;
  nsid?: string;
  cardinality?: "collection" | "singleton";
  /** Shown only when the app reads the type from other people's repos. */
  together: boolean;
  mergeIdentity?: "per-record" | "system-id";
  fields: FieldDraft[];
}

let keys = 0;
const nextKey = (): string => `f${++keys}`;

function fieldDraft(f: Field | SubField): FieldDraft {
  const base: FieldDraft = { key: nextKey(), was: f.name, name: f.name, kind: "text", required: f.required, refTarget: "", values: [], authorities: [], store: "upload", details: [], kept: {} };
  switch (f.type) {
    case "text":
    case "number":
    case "yes-no":
    case "date":
      return { ...base, kind: f.type };
    case "enum":
      return { ...base, kind: "enum", values: [...f.values], kept: f.tombstoneValue !== undefined ? { tombstoneValue: f.tombstoneValue } as Partial<Field> : {} };
    case "blob":
      return { ...base, kind: "file", kept: { ...(f.accept !== undefined ? { accept: f.accept } : {}), ...(f.maxSize !== undefined ? { maxSize: f.maxSize } : {}) } as Partial<Field> };
    case "object-list":
      return { ...base, kind: "object-list", details: f.fields.map(fieldDraft) };
    case "external-id":
      return { ...base, kind: "external-id", authorities: [...(f.authorities ?? [])] };
    case "reference":
    case "list-of-reference":
      return { ...base, kind: f.type, refTarget: f.refTarget };
    default:
      return { ...base, locked: f };
  }
}

/** The draft of a type, as the form opens on it. */
export function draftOf(doc: WorkingAppSpec, type: WorkingDataType): TypeDraft {
  const adopted = type.source === "existing-lexicon";
  return {
    id: type.id,
    name: type.name,
    adopted,
    ...(type.lexicon?.nsid !== undefined ? { nsid: type.lexicon.nsid } : {}),
    ...(type.cardinality !== undefined ? { cardinality: type.cardinality } : {}),
    together: !adopted && clientMergedTypeIds(doc).has(type.id),
    ...(type.mergeIdentity !== undefined ? { mergeIdentity: type.mergeIdentity } : {}),
    fields: type.fields.map(fieldDraft),
  };
}

/** A new, empty field row (a detail when `detail`). */
export function newField(draft: TypeDraft): FieldDraft {
  return { key: nextKey(), name: "", kind: "text", required: false, refTarget: draft.id, values: [], authorities: [], store: "upload", details: [], kept: {} };
}

/** A row's kind changed: the second line it needs starts filled. */
export function setKind(draft: TypeDraft, field: FieldDraft, kind: FormKind): void {
  field.kind = kind;
  if ((kind === "reference" || kind === "list-of-reference") && field.refTarget === "") field.refTarget = draft.id;
  if (kind === "object-list" && field.details.length === 0) field.details.push(newField(draft));
}

/** "The same ones" adds the field the app fills in, id; "Each their own" takes it away (ui-30's `syncId`). */
export function setTogether(draft: TypeDraft, value: "per-record" | "system-id"): void {
  draft.mergeIdentity = value;
  draft.fields = draft.fields.filter((f) => f.locked?.type !== "id");
  if (value === "system-id") draft.fields.push(fieldDraft({ name: "id", type: "id", required: true }));
}

/** What keeps Save off: the sentences under the boxes, by the box, and whether Save is off. */
export interface DraftCheck {
  name?: string;
  /** A row's sentence by its key; a row whose name is still empty blocks Save with none. */
  fields: Map<string, string>;
  blocked: boolean;
}

/** The name checks (§ 3 item 8's rule, § 1 item 17's sentences). */
export function checkDraft(doc: WorkingAppSpec, draft: TypeDraft): DraftCheck {
  const fields = new Map<string, string>();
  let blocked = false;
  const noLetter = (s: string): boolean => s.trim() !== "" && !/[\p{L}\p{N}]/u.test(s);
  let name: string | undefined;
  const other = (doc.dataTypes ?? []).find((t) => t.id !== draft.id && sameName(t.name, draft.name));
  if (draft.name.trim() === "" || noLetter(draft.name)) name = NAME_SENTENCES.noLetter;
  else if (other !== undefined) name = NAME_SENTENCES.typeTaken(other.name);
  if (name !== undefined) blocked = true;
  const rows = (list: FieldDraft[], detail: boolean): void => {
    list.forEach((f, i) => {
      if (f.locked !== undefined) return;
      if (f.name.trim() === "") {
        blocked = true;
      } else if (noLetter(f.name)) {
        fields.set(f.key, NAME_SENTENCES.noLetter);
      } else {
        const earlier = list.slice(0, i).find((g) => g.locked === undefined && sameName(g.name, f.name));
        const said = detail
          ? earlier !== undefined
            ? NAME_SENTENCES.detailTaken(earlier.name)
            : undefined
          : fieldNameRefused(earlier !== undefined ? [earlier.name] : [])(f.name);
        // A field kept under a name the app keeps for itself is the person's own, from before.
        if (said !== undefined && !(earlier === undefined && f.was !== undefined && sameName(f.was, f.name))) fields.set(f.key, said);
      }
      if (f.kind === "object-list") rows(f.details, true);
    });
  };
  if (!draft.adopted) rows(draft.fields, false);
  return { ...(name !== undefined ? { name } : {}), fields, blocked: blocked || fields.size > 0 };
}

function fieldOf(f: FieldDraft): Field {
  if (f.locked !== undefined) return f.locked;
  const base = { name: f.name.trim(), required: f.required };
  switch (f.kind) {
    case "text":
    case "number":
    case "yes-no":
    case "date":
      return { ...base, type: f.kind };
    case "enum":
      return {
        ...base,
        type: "enum",
        values: [...f.values],
        ...("tombstoneValue" in f.kept && f.values.includes(String(f.kept.tombstoneValue)) ? { tombstoneValue: String(f.kept.tombstoneValue) } : {}),
      };
    case "file":
      // A link is kept as a web address, a text field (T9's media question writes the same).
      return f.store === "link" ? { ...base, type: "text" } : { ...base, type: "blob", ...(f.kept as object) };
    case "object-list":
      return { ...base, type: "object-list", fields: f.details.map((d) => fieldOf(d) as SubField) };
    case "external-id":
      return { ...base, type: "external-id", ...(f.authorities.length > 0 ? { authorities: [...f.authorities] } : {}) };
    case "reference":
    case "list-of-reference":
      return { ...base, type: f.kind, refTarget: f.refTarget };
  }
}

/** The type written back from the draft, everything the form does not show kept as it was. */
export function typeOf(type: WorkingDataType, draft: TypeDraft): WorkingDataType {
  const out: WorkingDataType = { ...JSON.parse(JSON.stringify(type)), name: draft.name.trim() };
  if (draft.adopted) return out;
  if (draft.cardinality !== undefined) out.cardinality = draft.cardinality;
  if (draft.mergeIdentity !== undefined) out.mergeIdentity = draft.mergeIdentity;
  out.fields = draft.fields.map(fieldOf);
  return out;
}

/** The document with the type as the draft has it. */
export function documentWith(doc: WorkingAppSpec, draft: TypeDraft): WorkingAppSpec {
  const next = JSON.parse(JSON.stringify(doc)) as WorkingAppSpec;
  next.dataTypes = (next.dataTypes ?? []).map((t) => (t.id === draft.id ? typeOf(t, draft) : t));
  return next;
}

/** The top-level fields the draft renamed: Save carries each new name into the lists that name it. */
export function renamesOf(draft: TypeDraft): FieldRename[] {
  return draft.fields
    .filter((f) => f.locked === undefined && f.was !== undefined && f.was !== f.name.trim() && f.name.trim() !== "")
    .map((f) => ({ dataTypeId: draft.id, from: f.was!, to: f.name.trim() }));
}
