/**
 * Record type names, one function for all of them (`builder/ui-spec.md` § 3 item 6 and § 1
 * item 11, in appspec-design; `notes/experiment-log.md` entry 40). The generator, the
 * breaking-records comparison and the publish route all name a type through
 * `recordTypeName`, so the three never disagree.
 *
 * - An adopted type keeps its published name, `lexicon.nsid`.
 * - A signed-in author's new type: `place.starting.<handle, labels reversed>.temp.<name>`.
 * - A signed-out person's new type: `place.starting.<placeholder>.unpublished.<name>`, the
 *   placeholder the sixteen-character segment kept in the document.
 *
 * `<name>` is the plain name the person sees, the type's name in camel case ("grocery item"
 * becomes `groceryItem`).
 */

import type { AppSpec, DataType } from "../types/appspec";
import { toCamelCase } from "../engine/names";
import { handlePrefix, WIZARD_AUTHORITY } from "../net/handle-names";
import { lexiconDoc } from "./lexicon";

/** Who names the new types: the signed-in handle, or the signed-out person's placeholder segment. */
export interface Naming {
  handle?: string;
  placeholder?: string;
}

/** The wizard's own domain, reversed: the first two segments of every new type's name. */
export const NAME_ROOT = WIZARD_AUTHORITY;

/** A name in camel case, its inner capitals kept as word breaks: "ProposedUpdate" and "proposed update" both give `proposedUpdate`. */
export function camelName(name: string): string {
  return toCamelCase(name.replace(/([a-z0-9])([A-Z])/g, "$1 $2"));
}

/** The last segment of a new type's name: its name in camel case, starting with a letter. */
export function nameSegment(name: string): string {
  const camel = camelName(name);
  // An NSID's last segment starts with a letter; a name starting with a digit gets one.
  return /^[a-zA-Z]/.test(camel) ? camel : `n${camel}`;
}

function dataTypeOf(spec: AppSpec, dataTypeId: string): DataType {
  const type = (spec.dataTypes ?? []).find((t) => t.id === dataTypeId);
  if (!type) throw new Error(`No data type with id "${dataTypeId}".`);
  return type;
}

/** The record type name (NSID) of one of the spec's data types. */
export function recordTypeName(spec: AppSpec, dataTypeId: string, naming: Naming): string {
  const type = dataTypeOf(spec, dataTypeId);
  if (type.source === "existing-lexicon") {
    if (!type.lexicon?.nsid) throw new Error(`The adopted data type "${type.name}" has no lexicon name.`);
    return type.lexicon.nsid;
  }
  const name = nameSegment(type.name);
  // The publish route checks names with the same prefix (`isUnderHandle`).
  if (naming.handle) return `${handlePrefix(naming.handle)}${name}`;
  if (naming.placeholder) return `${NAME_ROOT}.${naming.placeholder}.unpublished.${name}`;
  throw new Error(`The new data type "${type.name}" needs a handle or a placeholder to be named.`);
}

/** The lexicon documents of the spec's new data types, one each, in the spec's order. Adopted types are already published and are left out. */
export function newLexicons(spec: AppSpec, naming: Naming): { nsid: string; doc: object }[] {
  const types = spec.dataTypes ?? [];
  return types
    .filter((t) => t.source === "new")
    .map((t) => {
      const nsid = recordTypeName(spec, t.id, naming);
      return { nsid, doc: lexiconDoc(spec, t, nsid) };
    });
}
