/**
 * What the cards that build a data type share (T7 to T9's sub-templates, T14, T17, T18;
 * `builder/ui-spec.md` § 1 item 15, in appspec-design, and `notes/build-log.md` entry 3
 * there: cards with no drawing take their words and look from the ruled patterns).
 *
 * The names a line refuses, with the validator's sentences (`notes/wizard-flow.md`, T8 and
 * T9, "Name already in use" and "Names the wizard keeps"), so a name the engine would refuse
 * is caught under the box before Next, and a data type's line as the cards list it.
 */

import { sameName } from "../engine/names";
import type { Place } from "./cards";
import type { WorkingAppSpec, WorkingDataType } from "./support";

const quote = (text: string): string => `“${text}”`;

/** The field names the wizard keeps for fields of its own (wizard-flow T9, ruled 2026-11-25). */
const KEPT_FIELD_NAMES = ["createdAt", "id", "importedFrom", "userEdited"];

/** The sentence for a data type's name another data type already has, or `undefined`. */
export function typeNameInUse(doc: WorkingAppSpec): (typed: string) => string | undefined {
  const names = (doc.dataTypes ?? []).map((t) => t.name);
  return (typed) =>
    names.some((n) => sameName(n, typed)) ? `Another data type is already called ${quote(typed)}. Choose a different name.` : undefined;
}

/**
 * The sentence for a field's name the wizard keeps, or the type (or the list of sub-fields)
 * already has, or `undefined`.
 */
export function fieldNameRefused(taken: readonly string[]): (typed: string) => string | undefined {
  return (typed) => {
    if (KEPT_FIELD_NAMES.some((kept) => sameName(kept, typed))) {
      return `The app builder uses the name ${quote(typed)} for a field of its own. Choose another.`;
    }
    if (taken.some((n) => sameName(n, typed))) return `This data type already has a field called ${quote(typed)}.`;
    return undefined;
  };
}

/** A data type's line on a card: its kind and field count, or its published name. */
export function typeLine(t: WorkingDataType): string {
  if (t.source === "existing-lexicon" && t.lexicon?.nsid !== undefined) return t.lexicon.nsid;
  const n = t.fields.length;
  return `record · ${n} ${n === 1 ? "field" : "fields"}`;
}

/** Beside the data type on the map, or beside Data when the type is not there. */
export function besideType(doc: WorkingAppSpec, typeId: string | undefined): Place {
  return typeId !== undefined && (doc.dataTypes ?? []).some((t) => t.id === typeId)
    ? { beside: "data", item: typeId }
    : { beside: "data" };
}

/** A target of the form `<type id>.<field name>`, split. */
export function typeAndField(doc: WorkingAppSpec, target: string | undefined): { type?: WorkingDataType; field: string } {
  const dot = (target ?? "").indexOf(".");
  const typeId = dot < 0 ? target : target!.slice(0, dot);
  const field = dot < 0 ? "" : target!.slice(dot + 1);
  const type = (doc.dataTypes ?? []).find((t) => t.id === typeId);
  return { ...(type !== undefined ? { type } : {}), field };
}

/** The card title of every question about a field of a type (scenario E's "Adding a field to Grocery item"). */
export function addingFieldTitle(typeName: string): string {
  return `Adding a field to ${typeName}`;
}
