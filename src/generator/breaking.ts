/**
 * The comparison (`builder/ui-spec.md` § 3 item 7 *The comparison*, § 1 item 11, in
 * appspec-design; what breaks is `notes/build-log.md` entry 40 point 7): a pure function
 * over the AppSpec about to be generated and the last one generated, run in the browser
 * before the confirm. It lists each change that breaks records people have already written,
 * each with a sentence saying the change and what it does to those records, in the words of
 * the warning drawn in `mockups/ui-02-incomplete.html`.
 *
 * Types are paired by id, fields by name. It breaks: a type removed, or its record type name
 * changed (a handle change, or signing in after a placeholder); a field removed; a field's
 * kind changed; a field made required; a choice removed from a field's list. It doesn't: a
 * type or optional field added, a field made optional, a choice added, any change to
 * components, views or reads. Fields are compared only on a type the app defines in both, new
 * in both: an adopted type's records follow their own lexicon, whatever this app shows of them.
 * A list of smaller records is compared field by field the same way.
 */

import type { AppSpec, DataType, Field } from "../types/appspec";
import { recordTypeName, type Naming } from "./names";

export interface Breaking {
  dataTypeId: string;
  field?: string;
  change: "type-removed" | "renamed" | "field-removed" | "kind-changed" | "made-required" | "choice-removed";
  sentence: string;
}

/** A field's kind as the sentences say it: "changed from text to a number". */
const KIND: Record<Field["type"], string> = {
  text: "text",
  number: "a number",
  "yes-no": "a yes or no",
  date: "a date",
  enum: "one of a fixed set of values",
  blob: "a file or picture",
  "object-list": "a list of smaller records",
  "external-id": "a reference to an outside catalog",
  reference: "a reference to another data type",
  "list-of-reference": "a list of references to another data type",
  id: "an id",
  created: "the time it was made",
  provenance: "a source",
  "record-snapshot": "a copy of another record",
};

/**
 * Every change from `last` to `next` that breaks records already written. `naming` names
 * `next`'s types; `lastNaming`, what the last build was named from, `last`'s (the same by
 * default).
 */
export function breakingChanges(next: AppSpec, last: AppSpec, naming: Naming, lastNaming: Naming = naming): Breaking[] {
  const out: Breaking[] = [];
  const nextTypes = new Map((next.dataTypes ?? []).map((t) => [t.id, t]));
  for (const before of last.dataTypes ?? []) {
    const after = nextTypes.get(before.id);
    const records = `${before.name} records`;
    if (after === undefined) {
      out.push({
        dataTypeId: before.id,
        change: "type-removed",
        sentence: `The data type ${before.name} was removed. ${records} already written will no longer show in the updated app.`,
      });
      continue;
    }
    if (nameOf(last, before.id, lastNaming) !== nameOf(next, after.id, naming)) {
      out.push({
        dataTypeId: before.id,
        change: "renamed",
        sentence: `${after.name} records are now stored under a new name. Records already written under the old name are left behind and will not show in the updated app.`,
      });
      continue;
    }
    if (before.source === "new" && after.source === "new") compareFields(before.fields, after.fields, after, [], out);
  }
  return out;
}

/** A name, or `undefined` where the spec has nothing to name the type from. */
function nameOf(spec: AppSpec, id: string, naming: Naming): string | undefined {
  try {
    return recordTypeName(spec, id, naming);
  } catch {
    return undefined;
  }
}

function compareFields(before: readonly Field[], after: readonly Field[], type: DataType, within: string[], out: Breaking[]): void {
  const afterByName = new Map(after.map((f) => [f.name, f]));
  const records = `${type.name} records`;
  for (const old of before) {
    const path = [...within, old.name];
    const field = path.join(".");
    // "quantity", or "quantity in items" for a field of a list of smaller records.
    const called = [...path].reverse().join(" in ");
    const at = `The field ${called} on ${type.name}`;
    const now = afterByName.get(old.name);
    if (now === undefined) {
      out.push({
        dataTypeId: type.id,
        field,
        change: "field-removed",
        sentence: `${at} was removed. What ${records} already written hold in that field will no longer show in the updated app.`,
      });
      continue;
    }
    if (now.type !== old.type) {
      out.push({
        dataTypeId: type.id,
        field,
        change: "kind-changed",
        sentence: `${at} changed from ${KIND[old.type]} to ${KIND[now.type]}. ${records} already written with ${KIND[old.type]} in that field will not load in the updated app.`,
      });
      continue;
    }
    if (now.required && !old.required) {
      out.push({
        dataTypeId: type.id,
        field,
        change: "made-required",
        sentence: `${at} is now required. ${records} already written without it will not load in the updated app.`,
      });
    }
    if (old.type === "enum" && now.type === "enum") {
      const kept = new Set(now.values);
      for (const value of old.values) {
        if (kept.has(value)) continue;
        out.push({
          dataTypeId: type.id,
          field,
          change: "choice-removed",
          sentence: `The choice ${value} was taken out of ${at.charAt(0).toLowerCase()}${at.slice(1)}. ${records} already written with ${value} in that field will not load in the updated app.`,
        });
      }
    }
    if (old.type === "object-list" && now.type === "object-list") compareFields(old.fields, now.fields, type, path, out);
  }
}
