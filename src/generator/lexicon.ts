/**
 * A new data type's lexicon document, by the mapping in `schema/v0.md`'s "Maps to lexicon at
 * generation" comment (in appspec-design), checked against `notes/lexicon-samples/`:
 *
 * text→string; number→integer; yes-no→boolean; date→string with format datetime;
 * reference→ref to com.atproto.repo.strongRef; list-of-reference→array of those refs;
 * enum→string with knownValues; id→string; blob→blob (with accept and maxSize);
 * object-list→array of ref to `#<field>Item`; external-id, provenance and
 * record-snapshot→ref to `#<field>`. A lexicon document refuses an inline object as a
 * property or array item, so each object is a named definition in the same document.
 *
 * A collection's records are keyed by `tid`, a singleton's by `literal:self`.
 */

import type { AppSpec, DataType, Field, SubField } from "../types/appspec";
import { toPascalCase } from "../engine/names";

/** The published strong-reference document a `reference` field points at. */
export const STRONG_REF_NSID = "com.atproto.repo.strongRef";

/** `com.atproto.repo.strongRef` as published, shipped beside an app's own lexicons when one of its types refers to another record. */
export const STRONG_REF_DOC = {
  lexicon: 1,
  id: STRONG_REF_NSID,
  description: "A URI with a content-hash fingerprint.",
  defs: {
    main: {
      type: "object",
      required: ["uri", "cid"],
      properties: {
        uri: { type: "string", format: "at-uri" },
        cid: { type: "string", format: "cid" },
      },
    },
  },
} as const;

/**
 * A field the app fills itself, never shown in a form: the `id` kind (from the record key),
 * `created` (the time of the first save),
 * `provenance` (set where a record is copied in), `record-snapshot` (set at a re-pull), and
 * the `userEdited` mark a type with an edit-precedence policy carries.
 */
export function isReservedField(type: DataType, field: Field): boolean {
  if (field.type === "id" || field.type === "created" || field.type === "provenance" || field.type === "record-snapshot") return true;
  return field.name === "userEdited" && field.type === "yes-no" && type.origin?.onConflict !== undefined;
}

/** Whether a type has a field pointing at another record, and so needs the strong-reference document. */
export function usesStrongRef(type: DataType): boolean {
  const refers = (f: Field | SubField): boolean =>
    f.type === "reference" || f.type === "list-of-reference" || (f.type === "object-list" && f.fields.some(refers));
  return type.fields.some(refers);
}

type Defs = Record<string, object>;

/** A free definition name: `base`, or `base2`, `base3`... when taken. */
function freeName(defs: Defs, base: string): string {
  let name = base;
  for (let n = 2; name === "main" || name in defs; n++) name = `${base}${n}`;
  return name;
}

function objectSchema(fields: readonly (Field | SubField)[], defs: Defs, prefix: string, allOptional: boolean, spec: AppSpec): object {
  const properties: Record<string, object> = {};
  const required: string[] = [];
  for (const f of fields) {
    properties[f.name] = fieldSchema(f, defs, prefix, spec);
    if (f.required && !allOptional) required.push(f.name);
  }
  return required.length > 0 ? { type: "object", required, properties } : { type: "object", properties };
}

/** A named definition holding `schema`, under a free name; returns the `#name` reference. */
function define(defs: Defs, base: string, make: (name: string) => object): string {
  const name = freeName(defs, base);
  defs[name] = {}; // held while the definition's own nested definitions are named
  defs[name] = make(name);
  return `#${name}`;
}

function fieldSchema(field: Field | SubField, defs: Defs, prefix: string, spec: AppSpec): object {
  // Nested definitions are named after the field, under the definition that holds them.
  const base = prefix ? `${prefix}${toPascalCase(field.name)}` : field.name;
  switch (field.type) {
    case "text":
    case "id":
      return { type: "string" };
    case "number":
      return { type: "integer" };
    case "yes-no":
      return { type: "boolean" };
    case "date":
    case "created":
      return { type: "string", format: "datetime" };
    case "enum":
      return { type: "string", knownValues: [...field.values] };
    case "reference":
      return { type: "ref", ref: STRONG_REF_NSID };
    case "list-of-reference":
      return { type: "array", items: { type: "ref", ref: STRONG_REF_NSID } };
    case "blob": {
      const blob: Record<string, unknown> = { type: "blob" };
      if (field.accept && field.accept.length > 0) blob.accept = [...field.accept];
      if (field.maxSize !== undefined) blob.maxSize = field.maxSize;
      return blob;
    }
    case "object-list":
      return {
        type: "array",
        items: { type: "ref", ref: define(defs, `${base}Item`, (name) => objectSchema(field.fields, defs, name, false, spec)) },
      };
    case "external-id":
      return {
        type: "ref",
        ref: define(defs, base, () => ({
          type: "object",
          required: ["authority", "value"],
          properties: { authority: { type: "string" }, value: { type: "string" } },
        })),
      };
    case "provenance":
      return {
        type: "ref",
        ref: define(defs, base, () => ({
          type: "object",
          required: ["sourceUri", "author"],
          properties: { sourceUri: { type: "string", format: "at-uri" }, author: { type: "string", format: "did" } },
        })),
      };
    case "record-snapshot": {
      const target = (spec.dataTypes ?? []).find((t) => t.id === field.snapshotOf);
      const editable = target ? target.fields.filter((f) => !isReservedField(target, f)) : [];
      return { type: "ref", ref: define(defs, base, (name) => objectSchema(editable, defs, name, true, spec)) };
    }
  }
}

/** The lexicon document of one new data type, named `nsid`. */
export function lexiconDoc(spec: AppSpec, type: DataType, nsid: string): object {
  const defs: Defs = {};
  const record = objectSchema(type.fields, defs, "", false, spec);
  return {
    lexicon: 1,
    id: nsid,
    defs: {
      main: { type: "record", key: type.cardinality === "singleton" ? "literal:self" : "tid", record },
      ...defs,
    },
  };
}
