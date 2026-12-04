/**
 * From a fetched lexicon's record schema to the wizard's field kinds and the type's
 * cardinality, for T12's lexicon field pick (`LexiconFieldPick` in
 * `src/templates/t12-realization.ts`). The person picks from `fields`; `unmapped` lists the
 * properties no wizard field kind can hold, with the reason, so the card can show them.
 *
 * Cardinality is read from the record key, never asked: `literal:self` means one record per
 * person ("singleton"), any other key "collection".
 *
 * Mappings marked UNSURE below are guesses a ruling may change.
 */

import type { Field, SubField } from "../../types/appspec";
import { isPlainObject } from "./fetch";
import type { LexiconDoc } from "./lexicon-garden";

export interface UnmappedProperty {
  name: string;
  /** The lexicon's own type name, e.g. "ref", "union", "array of string". */
  lexiconType: string;
  reason: string;
}

export interface LexiconRecordFields {
  cardinality: "collection" | "singleton";
  fields: Field[];
  unmapped: UnmappedProperty[];
}

/** The record type's fields, or null when the lexicon's main definition is not a record. */
export function lexiconRecordFields(doc: LexiconDoc): LexiconRecordFields | null {
  const main = doc.defs.main;
  if (!main || main.type !== "record") return null;
  const cardinality = main.key === "literal:self" ? "singleton" : "collection";
  const record = main.record;
  const required = new Set(Array.isArray(record?.required) ? record.required : []);
  const fields: Field[] = [];
  const unmapped: UnmappedProperty[] = [];
  for (const [name, prop] of Object.entries(record?.properties ?? {})) {
    const mapped = mapProperty(name, prop, required.has(name), true);
    if ("reason" in mapped) unmapped.push(mapped);
    else fields.push(mapped);
  }
  return { cardinality, fields, unmapped };
}

function mapProperty(
  name: string,
  prop: Record<string, unknown>,
  required: boolean,
  topLevel: boolean,
): Field | UnmappedProperty {
  const type = typeof prop.type === "string" ? prop.type : "unknown";
  const skip = (reason: string, lexiconType = type): UnmappedProperty => ({ name, lexiconType, reason });

  switch (type) {
    case "boolean":
      return { name, required, type: "yes-no" };
    case "integer":
      // UNSURE: an integer with `enum` stays a number; the wizard's enum holds strings only.
      return { name, required, type: "number" };
    case "string":
      if (Array.isArray(prop.enum) && prop.enum.every((v) => typeof v === "string") && prop.enum.length > 0) {
        return { name, required, type: "enum", values: prop.enum as string[] };
      }
      // UNSURE: `datetime` becomes the wizard's date, though it carries a time too.
      if (prop.format === "datetime") return { name, required, type: "date" };
      // UNSURE: `knownValues` is an open set, so it stays text rather than a closed enum;
      // `at-uri` stays text, since a reference needs a target data type the lexicon cannot name.
      return { name, required, type: "text" };
    case "blob": {
      const field: Field = { name, required, type: "blob" };
      if (Array.isArray(prop.accept) && prop.accept.every((v) => typeof v === "string")) {
        field.accept = prop.accept as string[];
      }
      if (typeof prop.maxSize === "number") field.maxSize = prop.maxSize;
      return field;
    }
    case "array": {
      const items = isPlainObject(prop.items) ? prop.items : {};
      const itemType = typeof items.type === "string" ? items.type : "unknown";
      // An inline object per item becomes a list of sub-objects, one level deep only.
      if (itemType === "object" && topLevel) {
        const itemRequired = new Set(Array.isArray(items.required) ? (items.required as string[]) : []);
        const props = isPlainObject(items.properties) ? items.properties : {};
        const subFields: SubField[] = [];
        for (const [subName, subProp] of Object.entries(props)) {
          if (!isPlainObject(subProp)) continue;
          const sub = mapProperty(subName, subProp, itemRequired.has(subName), false);
          // UNSURE: sub-properties no kind can hold are dropped silently, not listed.
          if (!("reason" in sub) && isSubField(sub)) subFields.push(sub);
        }
        if (subFields.length > 0) return { name, required, type: "object-list", fields: subFields };
        return skip("no item property maps to a wizard field kind", "array of object");
      }
      // UNSURE: an array of refs (e.g. strongRef) could be a list of references, but the
      // wizard's needs a target data type the lexicon cannot name.
      return skip("the wizard has no list kind for these items", `array of ${itemType}`);
    }
    case "ref":
      // UNSURE: a `com.atproto.repo.strongRef` could be a reference, but the wizard's needs
      // a target data type the lexicon cannot name; other refs point at an object definition.
      return skip("a reference's target data type is not known from the lexicon");
    case "object":
      return skip("a nested object is not a wizard field kind");
    default:
      // union, bytes, cid-link, unknown, null, token.
      return skip("no wizard field kind holds this lexicon type");
  }
}

function isSubField(field: Field): field is SubField {
  return field.type !== "object-list" && field.type !== "id" && field.type !== "created" && field.type !== "provenance" && field.type !== "record-snapshot";
}
