/**
 * The document-level half of the engine's door (`./door.ts`): deleting an item with § 1
 * item 18's two cascade rules, forgetting the questions asked about an item, dropping
 * session state that names a gone item, and carrying a renamed field into the lists that
 * name it (`builder/ui-spec.md` § 3 item 3, in appspec-design). Every function here works
 * on a document and a session handed to it, never on an engine, so the generation gate's
 * "remove it" (T19) can use the same deletion the door does.
 */

import type { TypedInput } from "../types/appspec";
import { askedKey, returnedTypeIds, type SessionState, type TemplateId, type WorkingAppSpec } from "../templates/support";

/** The kinds of item a person can point at, change or delete. */
export type ItemKind = "answer" | "requirement" | "dataType" | "read" | "method" | "component" | "view";

/** One item of the document, by kind and id. */
export interface ItemRef {
  kind: ItemKind;
  id: string;
}

/** The document's list for each kind. */
export const LIST_OF: Record<ItemKind, "answers" | "requirements" | "dataTypes" | "reads" | "methods" | "components" | "views"> = {
  answer: "answers",
  requirement: "requirements",
  dataType: "dataTypes",
  read: "reads",
  method: "methods",
  component: "components",
  view: "views",
};

export const KINDS: readonly ItemKind[] = ["answer", "requirement", "dataType", "read", "method", "component", "view"];

/** The items of one kind (absent lists read as empty). */
export function itemsOf(doc: WorkingAppSpec, kind: ItemKind): { id: string }[] {
  return ((doc as unknown as Record<string, unknown>)[LIST_OF[kind]] as { id: string }[] | undefined) ?? [];
}

export function exists(doc: WorkingAppSpec, ref: ItemRef): boolean {
  return itemsOf(doc, ref.kind).some((i) => i.id === ref.id);
}

/** Every id in the document, of any kind. */
export function allIds(doc: WorkingAppSpec): Set<string> {
  const ids = new Set<string>();
  for (const kind of KINDS) for (const i of itemsOf(doc, kind)) ids.add(i.id);
  return ids;
}

// ---------------------------------------------------------------------------
// Forgetting (§ 3 item 3, "Below a changed item, nothing")
// ---------------------------------------------------------------------------

/**
 * The questions asked about an item of each kind: the templates whose ledger key targets
 * it (a data type's fields are targeted `${typeId}.${field}`, and count as the type's).
 */
export const ASKED_ABOUT: Record<ItemKind, readonly TemplateId[]> = {
  answer: ["T3", "T3.5"],
  requirement: ["T4", "T5", "T6", "T7", "T8", "T13", "T15", "T16", "T19"],
  dataType: ["T9", "T9-enum", "T9-object", "T9-external-id", "T9-media", "T14", "T17", "T18", "T19"],
  read: ["T16", "T19"],
  method: [],
  component: ["T11", "T12", "T20", "T19"],
  view: ["T19"],
};

/**
 * Forget the named questions asked about one item: their ledger keys go, and so do the two
 * ledger-like marks the session keeps for them, an answer classified to nothing (T3's) and
 * a requirement whose data was skipped (T6's).
 */
export function forget(session: SessionState, ref: ItemRef, templates: readonly TemplateId[]): void {
  const which = new Set(templates);
  for (const key of [...session.asked]) {
    const colon = key.indexOf(":");
    const templateId = key.slice(0, colon) as TemplateId;
    const target = key.slice(colon + 1);
    if (!which.has(templateId)) continue;
    if (target === ref.id || target.startsWith(`${ref.id}.`)) session.asked.delete(key);
  }
  if (which.has("T3")) session.answerZero.delete(ref.id);
}

/** Mark the named questions about an item as asked: the document already settles them. */
export function settle(session: SessionState, ref: ItemRef, templates: readonly TemplateId[]): void {
  for (const t of templates) session.asked.add(askedKey(t, ref.id));
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
function sorted(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sorted);
  if (typeof v === "object" && v !== null) {
    return Object.fromEntries(
      Object.keys(v)
        .filter((k) => (v as Record<string, unknown>)[k] !== undefined)
        .sort()
        .map((k) => [k, sorted((v as Record<string, unknown>)[k])]),
    );
  }
  return v;
}

/** Whether two versions of an item hold the same thing, key order aside. */
export function sameItem(a: unknown, b: unknown): boolean {
  return same(a, b);
}

/**
 * The questions an edit of an item forgets: the table § 5 item 10 point 3 asks for, drafted
 * here. `before` and `after` are the two versions of the same item.
 *
 * | Item | What changed | Forgotten |
 * |---|---|---|
 * | answer | anything (its text) | T3, T3.5, the classified-to-nothing mark |
 * | requirement | its kind | T4, T5, T6, the skipped-data mark |
 * | requirement | its data or reads | T6, T13, T16, the skipped-data mark |
 * | requirement | covered by the app as a whole | T19 |
 * | requirement | its wording or its answers | nothing (the edit is the wording) |
 * | data type | anything | every question about it and its fields but T17 |
 * | data type | where its records come from | T17 as well |
 * | read | anything | T16, T19 |
 * | component | anything but its name | T11, T12, T20, T19 |
 * | view | anything but its name | T19 |
 * | method, the app's name or kind | anything | nothing |
 */
export function forgottenByEdit(kind: ItemKind, before: Record<string, unknown>, after: Record<string, unknown>): TemplateId[] {
  const changed = (key: string): boolean => !same(before[key], after[key]);
  const others = (...keys: string[]): boolean =>
    [...new Set([...Object.keys(before), ...Object.keys(after)])].some((k) => !keys.includes(k) && changed(k));
  switch (kind) {
    case "answer":
      return ["T3", "T3.5"];
    case "requirement": {
      const out = new Set<TemplateId>();
      if (changed("type")) for (const t of ["T4", "T5", "T6"] as const) out.add(t);
      if (changed("dataTypeIds") || changed("readIds")) for (const t of ["T6", "T13", "T16"] as const) out.add(t);
      if (changed("realization")) out.add("T19");
      return [...out];
    }
    case "dataType":
      return ASKED_ABOUT.dataType.filter((t) => t !== "T17" || changed("origin"));
    case "read":
      return ["T16", "T19"];
    case "component":
      return others("name") ? ["T11", "T12", "T20", "T19"] : [];
    case "view":
      return others("name") ? ["T19"] : [];
    case "method":
      return [];
  }
}

/** The questions forgotten on an item that pointed at a deleted one: its pointer changed. */
const FORGOTTEN_AS_POINTER: Record<ItemKind, readonly TemplateId[]> = {
  answer: ["T3", "T3.5"],
  requirement: ["T6", "T13", "T16"],
  dataType: ASKED_ABOUT.dataType.filter((t) => t !== "T17"),
  read: ["T16", "T19"],
  method: [],
  component: ["T11", "T12", "T20", "T19"],
  view: ["T19"],
};

/**
 * Questions a new item's document already settles, when the item arrives through the door
 * rather than an answer: a requirement written by hand is already worded (T4, T5, as a
 * piece is, T3.5), and a data type with no origin was added by hand (T17; build-log
 * entry 16).
 */
export function settledOnArrival(kind: ItemKind, item: Record<string, unknown>): TemplateId[] {
  if (kind === "requirement") return ["T4", "T5"];
  if (kind === "dataType" && item.origin === undefined) return ["T17"];
  return [];
}

// ---------------------------------------------------------------------------
// Who points at whom
// ---------------------------------------------------------------------------

function inputsNaming(inputs: readonly TypedInput[] | undefined, typeId: string): boolean {
  return (inputs ?? []).some(
    (i) =>
      ("dataTypeId" in i.type && i.type.dataTypeId === typeId) ||
      ("field" in i.type && i.type.field.dataTypeId === typeId) ||
      (i.startsFrom !== undefined && "dataTypeId" in i.startsFrom && i.startsFrom.dataTypeId === typeId),
  );
}

/** The ids a component points at as views (a bare drill-down edge, its nav). */
export function viewIdsNamedBy(c: WorkingAppSpec["components"][number]): string[] {
  const out: string[] = [];
  if (typeof c.parameterizes === "string") out.push(c.parameterizes);
  out.push(...(c.bindings.viewIds ?? []));
  const nav = c.bindings.nav;
  if (nav !== undefined) {
    if (nav.landingViewId !== undefined) out.push(nav.landingViewId);
    if (nav.navControlType === "menu") {
      out.push(...nav.items.map((i) => i.viewId), ...(nav.menuVisibleOn ?? []));
    } else if (nav.navControlType === "forward-back") {
      out.push(...nav.pageOrder);
    } else {
      for (const l of nav.links) out.push(l.fromViewId, l.toViewId);
    }
  }
  return out;
}

/** The component ids a component points at (slot fills, an edge to a component). */
export function componentIdsNamedBy(c: WorkingAppSpec["components"][number]): string[] {
  const out: string[] = [];
  for (const fill of Object.values(c.bindings.slots ?? {})) if ("componentIds" in fill) out.push(...fill.componentIds);
  if (typeof c.parameterizes === "object") out.push(c.parameterizes.target);
  else if (typeof c.parameterizes === "string") out.push(c.parameterizes);
  return out;
}

/** The data type ids a read names. */
export function typeIdsNamedByRead(r: NonNullable<WorkingAppSpec["reads"]>[number]): string[] {
  const out = [...returnedTypeIds(r.returns)];
  for (const d of r.derivesFrom ?? []) out.push(d.dataTypeId);
  if (r.rowFacet !== undefined) out.push(r.rowFacet.dataTypeId);
  if (r.scope !== undefined) out.push(r.scope.in.dataTypeId);
  for (const i of r.inputs ?? []) {
    if ("dataTypeId" in i.type) out.push(i.type.dataTypeId);
    if ("field" in i.type) out.push(i.type.field.dataTypeId);
    if (i.startsFrom !== undefined && "dataTypeId" in i.startsFrom) out.push(i.startsFrom.dataTypeId);
  }
  return out;
}

/** The data type ids a data type names (references, snapshots, its origin's corpus). */
export function typeIdsNamedByType(t: NonNullable<WorkingAppSpec["dataTypes"]>[number]): string[] {
  const out: string[] = [];
  const walk = (fields: readonly { type: string; refTarget?: string; snapshotOf?: string; fields?: unknown }[]): void => {
    for (const f of fields) {
      if (f.refTarget !== undefined) out.push(f.refTarget);
      if (f.snapshotOf !== undefined) out.push(f.snapshotOf);
      if (Array.isArray(f.fields)) walk(f.fields as never);
    }
  };
  walk(t.fields as never);
  const origin = t.origin as { derivesFrom?: string[] } | undefined;
  out.push(...(origin?.derivesFrom ?? []));
  return out;
}

/** The items that point at a deleted item, with the deletion's own cascade left out. */
function pointersTo(doc: WorkingAppSpec, ref: ItemRef): ItemRef[] {
  const out: ItemRef[] = [];
  const add = (kind: ItemKind, id: string): void => {
    if (!out.some((r) => r.kind === kind && r.id === id)) out.push({ kind, id });
  };
  const id = ref.id;
  switch (ref.kind) {
    case "requirement":
      for (const c of doc.components) if ((c.bindings.requirementIds ?? []).includes(id)) add("component", c.id);
      break;
    case "dataType":
      for (const r of doc.requirements) if ((r.dataTypeIds ?? []).includes(id)) add("requirement", r.id);
      for (const c of doc.components) {
        if ((c.bindings.dataTypeIds ?? []).includes(id) || (c.bindings.union?.memberTypeIds ?? []).includes(id) || inputsNaming(c.inputs, id)) {
          add("component", c.id);
        }
      }
      for (const r of doc.reads ?? []) if (typeIdsNamedByRead(r).includes(id)) add("read", r.id);
      for (const t of doc.dataTypes ?? []) if (typeIdsNamedByType(t).includes(id)) add("dataType", t.id);
      for (const v of doc.views) if (inputsNaming(v.inputs, id)) add("view", v.id);
      break;
    case "read":
      for (const r of doc.requirements) if ((r.readIds ?? []).includes(id)) add("requirement", r.id);
      for (const c of doc.components) if ((c.bindings.readIds ?? []).includes(id)) add("component", c.id);
      break;
    case "component":
      for (const c of doc.components) if (componentIdsNamedBy(c).includes(id)) add("component", c.id);
      for (const v of doc.views) if (v.componentIds.includes(id)) add("view", v.id);
      break;
    case "view":
      for (const c of doc.components) if (viewIdsNamedBy(c).includes(id)) add("component", c.id);
      break;
    case "answer":
    case "method":
      break;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Deletion (§ 3 item 3, "Deletion"; § 1 item 18)
// ---------------------------------------------------------------------------

/**
 * Delete one item from the document, in place. Only the item goes, with § 1 item 18's two
 * cascade rules: an answer leaves every requirement it pointed at, and a requirement goes
 * with its last answer. Everything else that pointed at the item stays, with its reference
 * left in place for the incomplete list to report, with three exceptions that are the
 * item's own placement or attachment rather than a reference to it:
 *
 * - a deleted component leaves every view's list, and a view's layout keeps its column as
 *   an empty slot (the empty slot of `notes/wizard-flow.md` T19, legal working state);
 * - a deleted data type or read leaves the requirements it was attached to, so the
 *   requirement's "what data does this involve" comes back (§ 3 item 3's own example);
 * - an emptied list of an answer's requirements brings back T2 when no answer is left.
 *
 * The questions asked about the items that pointed at the deleted one are forgotten, and so
 * are the session's marks naming it. Works whether or not the item is still in the
 * document (the door also uses it for an item a hand-in left out). Returns every item
 * removed, the item first, then the requirements that went with an answer.
 */
export function deleteItem(doc: WorkingAppSpec, session: SessionState, ref: ItemRef): ItemRef[] {
  const removed: ItemRef[] = [ref];
  const list = LIST_OF[ref.kind];
  const record = doc as unknown as Record<string, { id: string }[] | undefined>;
  const gone = itemsOf(doc, ref.kind).find((i) => i.id === ref.id) as Record<string, unknown> | undefined;
  if (record[list] !== undefined) record[list] = record[list]!.filter((i) => i.id !== ref.id);

  for (const p of pointersTo(doc, ref)) forget(session, p, FORGOTTEN_AS_POINTER[p.kind]);

  switch (ref.kind) {
    case "answer": {
      for (const r of [...doc.requirements]) {
        if (!r.answerIds.includes(ref.id)) continue;
        r.answerIds = r.answerIds.filter((a) => a !== ref.id);
        if (r.answerIds.length === 0) removed.push(...deleteItem(doc, session, { kind: "requirement", id: r.id }));
      }
      if (doc.answers.length === 0) session.asked.delete(askedKey("T2"));
      break;
    }
    case "requirement": {
      // The answers it was said from: their classification comes back if it was their last.
      const answerIds = (gone?.answerIds as string[] | undefined) ?? [];
      for (const a of answerIds) forget(session, { kind: "answer", id: a }, FORGOTTEN_AS_POINTER.answer);
      break;
    }
    case "dataType":
      for (const r of doc.requirements) {
        if (r.dataTypeIds === undefined || !r.dataTypeIds.includes(ref.id)) continue;
        r.dataTypeIds = r.dataTypeIds.filter((id) => id !== ref.id);
        if (r.dataTypeIds.length === 0) delete r.dataTypeIds;
      }
      break;
    case "read":
      for (const r of doc.requirements) {
        if (r.readIds === undefined || !r.readIds.includes(ref.id)) continue;
        r.readIds = r.readIds.filter((id) => id !== ref.id);
        if (r.readIds.length === 0) delete r.readIds;
      }
      break;
    case "component":
      for (const v of doc.views) {
        v.componentIds = v.componentIds.filter((id) => id !== ref.id);
        if (v.layout !== undefined) {
          for (const tree of [v.layout.desktop, v.layout.tablet, v.layout.mobile]) emptySlotOf(tree, ref.id);
        }
      }
      break;
    case "view":
    case "method":
      break;
  }
  dropSessionStateForGone(doc, session);
  return removed;
}

function emptySlotOf(rows: { componentId?: string; rows?: unknown }[][], componentId: string): void {
  for (const row of rows) {
    for (const col of row) {
      if (col.componentId === componentId) delete col.componentId;
      if (Array.isArray(col.rows)) emptySlotOf(col.rows as never, componentId);
    }
  }
}

/**
 * Drop the session state naming an item no longer in the document (§ 3 item 3, "One
 * door"): the marks kept per answer, requirement, type and view, the data-modeling draft
 * and the field mid-routing, and ledger keys whose target is gone.
 */
export function dropSessionStateForGone(doc: WorkingAppSpec, session: SessionState): void {
  const ids = allIds(doc);
  for (const id of [...session.pendingClassifications.keys()]) if (!ids.has(id)) session.pendingClassifications.delete(id);
  for (const set of [session.answerZero, session.namedPieces, session.derivedReads, session.navViewSet]) {
    for (const id of [...set]) if (!ids.has(id)) set.delete(id);
  }
  for (const id of [...session.publishedTypes.keys()]) if (!ids.has(id)) session.publishedTypes.delete(id);
  if (session.draftDataType !== undefined && !ids.has(session.draftDataType.forRequirementId)) delete session.draftDataType;
  if (session.pendingField !== undefined && !ids.has(session.pendingField.dataTypeId)) delete session.pendingField;
  for (const key of [...session.asked]) {
    const target = key.slice(key.indexOf(":") + 1);
    if (target !== "" && !ids.has(target.split(".")[0]!)) session.asked.delete(key);
  }
}

// ---------------------------------------------------------------------------
// A renamed field, carried into the lists that name it (decisions 2026-11-23, second)
// ---------------------------------------------------------------------------

/** One renamed field of a data type. */
export interface FieldRename {
  dataTypeId: string;
  from: string;
  to: string;
}

/**
 * Carry a field's new name into every place that names the field by name: a read's sort,
 * its scope, its people-from-a-field set, its follow, a typed input's type and starting
 * value (on a read, a component or a view), a checklist's two roles, an image's or gallery's picture and
 * caption fields, a calendar's date and label fields, and a merged list's shared field. In place.
 */
export function carryRename(doc: WorkingAppSpec, rename: FieldRename): void {
  const { dataTypeId, from, to } = rename;
  const fix = (name: string): string => (name === from ? to : name);
  const inputs = (list: TypedInput[] | undefined): void => {
    for (const i of list ?? []) {
      if ("field" in i.type && i.type.field.dataTypeId === dataTypeId) i.type.field.field = fix(i.type.field.field)!;
      if (i.startsFrom !== undefined && "dataTypeId" in i.startsFrom && i.startsFrom.dataTypeId === dataTypeId) {
        i.startsFrom.field = fix(i.startsFrom.field)!;
      }
    }
  };
  for (const r of doc.reads ?? []) {
    const returns = returnedTypeIds(r.returns).includes(dataTypeId);
    if (returns && r.orderBy !== undefined) r.orderBy.field = fix(r.orderBy.field)!;
    if (r.scope !== undefined) {
      if (returns && typeof r.scope.by === "object") r.scope.by.field = fix(r.scope.by.field)!;
      if (r.scope.in.dataTypeId === dataTypeId && r.scope.in.field !== undefined) r.scope.in.field = fix(r.scope.in.field);
    }
    if (returns && r.inputFollows !== undefined) {
      r.inputFollows.field = fix(r.inputFollows.field)!;
      if (r.inputFollows.reciprocal !== undefined) r.inputFollows.reciprocal = fix(r.inputFollows.reciprocal);
      if (typeof r.inputFollows.dedupeBy === "object") r.inputFollows.dedupeBy.field = fix(r.inputFollows.dedupeBy.field)!;
    }
    if (typeof r.from === "object" && r.from !== null && typeof r.from.set === "object" && !Array.isArray(r.from.set)) {
      const set = r.from.set;
      const records = (r.inputs ?? []).filter((i) => "dataTypeId" in i.type);
      const chosen = set.input !== undefined ? records.find((i) => i.name === set.input) : records[0];
      if (chosen !== undefined && "dataTypeId" in chosen.type && chosen.type.dataTypeId === dataTypeId) set.field = fix(set.field)!;
    }
    inputs(r.inputs);
  }
  for (const c of doc.components) {
    inputs(c.inputs);
    if ((c.bindings.dataTypeIds ?? []).includes(dataTypeId) && c.componentConfig !== undefined) {
      for (const key of ["labelField", "checkedField", "snapshotField", "imageField", "captionField", "dateField"] as const) {
        const v = c.componentConfig[key];
        if (typeof v === "string") c.componentConfig[key] = fix(v);
      }
    }
    const union = c.bindings.union;
    if (union !== undefined && union.memberTypeIds.includes(dataTypeId)) union.renderBy = fix(union.renderBy)!;
  }
  for (const v of doc.views) inputs(v.inputs);
}
