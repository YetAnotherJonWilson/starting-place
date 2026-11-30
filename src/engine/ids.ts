/**
 * The ids the engine makes (`schema/v0.md` § Validity, *Ids*, in appspec-design; ruled in
 * `builder/ui-spec.md` § 3 item 8, the ids amendment, 2026-11-24). When an answer carries
 * no id for an item it creates, the engine makes one: the kind's letters followed by one
 * more than the highest number those letters carry anywhere in the snapshot, the document
 * and the session ledger both, counting an item's own id and every reference to one; with
 * none, 1. Ids that have left the document in this session (`session.retiredIds`) count
 * too, so an id is never made twice in a session, even after its item is deleted. An id
 * counts only when it is exactly the letters followed by digits, so
 * `dt-event` counts for nothing and `read1` is not an `r`. No id is made from a name.
 *
 * An answer may still carry an id of any spelling, and it is used; it is refused when it
 * already appears in the snapshot, as an item's id or as a reference to one.
 */

import type { SessionState, WorkingAppSpec } from "../templates/support";
import type { Problem } from "./problems";

/** The kinds of item the engine makes ids for. */
export type IdKind = "answer" | "requirement" | "dataType" | "read" | "method" | "component" | "view";

/** Each kind's letters (`schema/v0.md` § Validity, *Ids*). */
export const ID_LETTERS: Record<IdKind, string> = {
  answer: "a",
  requirement: "r",
  dataType: "dt",
  read: "read",
  method: "m",
  component: "c",
  view: "v",
};

/** What the engine makes an id from: the working document and the session. */
export interface IdSnapshot {
  doc: WorkingAppSpec;
  session: SessionState;
}

/**
 * Whether a key of the document holds an item's id or a reference to one: `id`, every key
 * ending in `Id` or `Ids`, and the reference slots named otherwise. A name, a text, a field
 * name or a value of a field is not an id and is not counted.
 */
function holdsIds(key: string): boolean {
  return (
    key === "id" ||
    key.endsWith("Id") ||
    key.endsWith("Ids") ||
    key === "parameterizes" ||
    key === "target" ||
    key === "refTarget" ||
    key === "snapshotOf" ||
    key === "pageOrder" ||
    key === "menuVisibleOn" ||
    key === "derivesFrom"
  );
}

/** Every string a value holds under an id-holding key, at any depth. */
function collect(value: unknown, idKey: boolean, out: Set<string>): void {
  if (typeof value === "string") {
    if (idKey) out.add(value);
    return;
  }
  if (Array.isArray(value)) {
    for (const entry of value) collect(entry, idKey, out);
    return;
  }
  if (typeof value === "object" && value !== null) {
    for (const [key, inner] of Object.entries(value)) collect(inner, holdsIds(key), out);
  }
}

/**
 * Every id the snapshot holds: each item's own id and every reference to one, in the
 * document and in the session ledger (the asked ledger's targets, the classifications
 * awaiting requirements, the declined and skipped sets, the navigation offer, the draft
 * type's requirement and the pending field's type).
 */
export function idsInSnapshot(snapshot: IdSnapshot): Set<string> {
  const out = new Set<string>();
  collect(snapshot.doc, false, out);
  const s = snapshot.session;
  for (const key of s.asked) {
    const target = key.slice(key.indexOf(":") + 1);
    if (target.length === 0) continue;
    // A field's target is `${typeId}.${field}`: the part before the dot is the type's id.
    out.add(target);
    const dot = target.indexOf(".");
    if (dot > 0) out.add(target.slice(0, dot));
  }
  for (const id of s.pendingClassifications.keys()) out.add(id);
  for (const id of s.answerZero) out.add(id);
  for (const id of s.namedPieces) out.add(id);
  for (const id of s.derivedReads) out.add(id);
  for (const id of s.publishedTypes.keys()) out.add(id);
  for (const id of s.navViewSet) out.add(id);
  if (s.draftDataType !== undefined) out.add(s.draftDataType.forRequirementId);
  if (s.pendingField !== undefined) out.add(s.pendingField.dataTypeId);
  return out;
}

/** Every id the document holds: each item's own id and every reference to one. */
export function idsInDocument(doc: WorkingAppSpec): Set<string> {
  const out = new Set<string>();
  collect(doc, false, out);
  return out;
}

/** Note in the session every id of `before` that the document `after` no longer holds. */
export function retireGone(session: SessionState, before: ReadonlySet<string>, after: WorkingAppSpec): void {
  const now = idsInDocument(after);
  for (const id of before) if (!now.has(id)) session.retiredIds.add(id);
}

function escape(letters: string): string {
  return letters.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Make the id of a new item of `kind`: its letters, then one more than the highest number
 * those letters carry in the snapshot; with none, 1. `alsoTaken` counts ids not yet in the
 * snapshot, such as the ids an answer supplies for the other items it creates.
 */
export function newId(snapshot: IdSnapshot, kind: IdKind, alsoTaken: Iterable<string | undefined> = []): string {
  const letters = ID_LETTERS[kind];
  const form = new RegExp(`^${escape(letters)}([0-9]+)$`);
  let highest = 0;
  const seen = (id: string | undefined): void => {
    if (id === undefined) return;
    const m = form.exec(id);
    if (m !== null) highest = Math.max(highest, Number(m[1]));
  };
  for (const id of idsInSnapshot(snapshot)) seen(id);
  for (const id of snapshot.session.retiredIds) seen(id);
  for (const id of alsoTaken) seen(id);
  return `${letters}${highest + 1}`;
}

/**
 * A maker of ids for one answer that creates several items: each id it makes counts the
 * ids the answer supplies and the ids it made before, so no two collide.
 */
export function idMaker(snapshot: IdSnapshot, supplied: Iterable<string | undefined>): (kind: IdKind, given?: string) => string {
  const taken: string[] = [...supplied].filter((id): id is string => id !== undefined);
  return (kind, given) => {
    if (given !== undefined) return given;
    const id = newId(snapshot, kind, taken);
    taken.push(id);
    return id;
  };
}

/** The value at a path inside an answer, read loosely; undefined when the path leads nowhere. */
function valueAt(answer: unknown, path: readonly (string | number)[]): unknown {
  let at: unknown = answer;
  for (const step of path) {
    if (typeof at !== "object" || at === null) return undefined;
    at = (at as Record<string | number, unknown>)[step];
  }
  return at;
}

/**
 * The record refusing the id an answer supplies, at `path`, for a new item, when that id
 * already appears in the snapshot as an item's id or as a reference to one; none when it
 * does not, or when nothing usable is there (the question's other checks say so).
 * `existing` lists the ids of items the key may also name (an existing view, for a question
 * that places on a view or makes one): naming one of those is not making a new item.
 */
export function takenIdProblems(
  snapshot: IdSnapshot,
  answer: unknown,
  path: (string | number)[],
  existing: Iterable<string> = [],
): Problem[] {
  const id = valueAt(answer, path);
  if (typeof id !== "string" || id.length === 0) return [];
  if (new Set(existing).has(id)) return [];
  if (!idsInSnapshot(snapshot).has(id)) return [];
  return [{ where: "answer", path, sentence: `The id “${id}” is already in use in this app. Choose another, or leave it out.` }];
}

/** The entries of a list inside an answer, read loosely; none when it is not a list. */
export function entriesAt(answer: unknown, key: string): unknown[] {
  const list = valueAt(answer, [key]);
  return Array.isArray(list) ? list : [];
}
