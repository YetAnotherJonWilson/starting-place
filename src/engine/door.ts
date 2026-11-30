/**
 * The engine's door: every change made outside a card reaches the engine here
 * (`builder/ui-spec.md` § 3 items 3 and 4, in appspec-design). The UI takes the snapshot,
 * makes one change to a copy of the document, and hands it in; or asks the engine to delete
 * one item; or asks first what either would leave incomplete. A refused change changes
 * nothing: each function checks before it writes.
 *
 * ## The functions
 *
 * - `handIn(engine, doc, { renamed? })` — the document as it now stands, from an inline
 *   form, the diagram, the data type's form or the text panel's Apply. Throws a `Refusal`
 *   (records about the document, each with its path) when the check of the whole document
 *   fails; otherwise pairs the items by id with the engine's document: a changed item is an
 *   edit (the questions asked about it are forgotten, per `forgottenByEdit`'s table in
 *   `./document-edits.ts`), a missing one is a deletion (as `remove`), a new one is for the
 *   sweep to ask about (a requirement written by hand is already worded, a data type with no
 *   origin was added by hand). `renamed` lists the fields the data type's form renamed, so
 *   the lists that name them keep pointing at them (decisions 2026-11-23, second). Then it
 *   drops the session state, pending questions and outstanding question naming a gone item
 *   or no longer called for, and runs the sweep. An edit never counts as an answer.
 * - `remove(engine, item)` — delete one item. Only the item goes, with the two cascade rules:
 *   an answer leaves every requirement it pointed at, a requirement goes with its last
 *   answer. The questions asked about the items that pointed at it are forgotten. Returns
 *   every item removed, the item first. Refuses an item that is not there, and the first
 *   answer (§ 1 item 18: it is only changed; the text panel is the one way past).
 * - `previewRemove(engine, item)` and `previewHandIn(engine, doc, { renamed? })` — the same
 *   change run on a copy: `{ removed, incomplete }`, the items that would go and the
 *   incomplete records that would be new. For the delete confirm ("Delete this answer and
 *   its 2 requirements (…)?", "Marked incomplete: …"; nothing new reads "Nothing depends on
 *   it.") and the data type form's check at Save. The engine is untouched.
 *   `previewHandIn` throws the `Refusal` `handIn` would.
 * - `incomplete(engine)` — the one incomplete list (`./incomplete.ts`): each record its
 *   item, the item's name, its case, its path, the sentence of what is missing, the fix
 *   offered, and the delete confirm's phrase. Feeds the Generate list, the map's marks and
 *   their hover text.
 * - `pendingQuestionFor(engine, item)` — the pending question that fixes an item's record,
 *   for "go to it" in the dialog workflow (`notes/experiment-log.md` entry 36).
 * - `openDocument(doc)` — a new engine from a document alone (opening a file). Throws a
 *   `Refusal` for a document that fails the check. What the document settles is taken as
 *   answered (experiment-log entry 16): an answer with no requirement was left as a note, a
 *   requirement was worded as it stands, a data type with no origin was added by hand, a
 *   list with no detail page declined one, the pages navigation covers are the ones there
 *   now. Only real holes come back as questions, so a finished document opens with none.
 *
 * Items are named `{ kind, id }`, `kind` one of answer, requirement, dataType, read,
 * method, component, view.
 */

import { askedKey, evaluateTriggers, topLevelViewIds, type TemplateId, type WorkingAppSpec } from "../templates";
import { ORDER_NOTE, orderTarget } from "../templates/t20-views";
import { Engine, ROUTE_JUSTIFIED } from "./engine";
import {
  KINDS,
  allIds,
  carryRename,
  deleteItem,
  dropSessionStateForGone,
  exists,
  forget,
  forgottenByEdit,
  itemsOf,
  sameItem,
  settle,
  settledOnArrival,
  type FieldRename,
  type ItemRef,
} from "./document-edits";
import { incompleteList, recordKey, type Incomplete } from "./incomplete";
import { Refusal } from "./problems";
import { validate } from "./validate";
import { invocationKey, type WorklistItem } from "./worklist";

export type { FieldRename, ItemKind, ItemRef } from "./document-edits";
export type { Incomplete, IncompleteCase } from "./incomplete";

/** What a change would do: the items it would remove, and the incomplete records it would add. */
export interface Preview {
  removed: ItemRef[];
  incomplete: Incomplete[];
}

export interface HandInOptions {
  /** The fields renamed, carried into the lists that name them. */
  renamed?: readonly FieldRename[];
}

const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** The incomplete list of the engine's document. */
export function incomplete(engine: Engine): Incomplete[] {
  return incompleteList(engine.doc, engine.session, engine.holes());
}

/**
 * The question the dialog will ask that fixes an item, if one is pending
 * (`notes/experiment-log.md` entry 36): the one asked now or waiting about the item itself, or,
 * for a component, the data question of a requirement it is formed from. The generation
 * gate's own questions are left out: they are what a "go to it" goes around. `undefined`
 * when the dialog will not ask about it.
 */
export function pendingQuestionFor(engine: Engine, item: { kind: string; id?: string }): WorklistItem | undefined {
  if (item.id === undefined) return undefined;
  const id = item.id;
  const waiting = [...(engine.outstanding !== undefined ? [engine.outstanding] : []), ...[...engine.pending].sort((a, b) => a.seq - b.seq)].filter(
    (i) => i.templateId !== "T19",
  );
  const own = waiting.find((i) => i.target !== undefined && i.target.split(".")[0] === id);
  if (own !== undefined || item.kind !== "component") return own;
  const requirementIds = engine.doc.components.find((c) => c.id === id)?.bindings.requirementIds ?? [];
  return waiting.find((i) => i.templateId === "T6" && i.target !== undefined && requirementIds.includes(i.target));
}

/** The records the generation gate's question fixes; the rest are fixed by the question about the item itself. */
const GATE_CASES: ReadonlySet<Incomplete["case"]> = new Set([
  "not-built",
  "not-placed",
  "not-reached",
  "unused-type",
  "type-gone",
  "read-gone",
  "requirement-gone",
]);

/**
 * A question already asked, skipped or its answer undone, that the document still calls for
 * and that fixes an item's record (`notes/experiment-log.md` entry 38), for `Engine.reask`:
 * the generation gate's question for the gate's cases, otherwise the question about the item
 * itself or, for a component, the data question of a requirement it is formed from.
 * `undefined` when none is.
 */
export function askedQuestionFor(
  engine: Engine,
  item: { kind: string; id?: string },
  recordCase?: Incomplete["case"],
): { templateId: TemplateId; target?: string } | undefined {
  if (item.id === undefined) return undefined;
  const id = item.id;
  const asked = evaluateTriggers(engine.doc, engine.session).filter((h) =>
    engine.session.asked.has(askedKey(h.templateId, h.hit.target)),
  );
  const gate = recordCase !== undefined && GATE_CASES.has(recordCase);
  const fits = asked.filter((h) => (h.templateId === "T19") === gate);
  const own = fits.find((h) => h.hit.target !== undefined && h.hit.target.split(".")[0] === id);
  const requirementIds = item.kind === "component" ? (engine.doc.components.find((c) => c.id === id)?.bindings.requirementIds ?? []) : [];
  const found = own ?? fits.find((h) => h.templateId === "T6" && h.hit.target !== undefined && requirementIds.includes(h.hit.target));
  if (found === undefined) return undefined;
  return { templateId: found.templateId, ...(found.hit.target !== undefined ? { target: found.hit.target } : {}) };
}

/** Swap the document in, dropping what names a gone item or is no longer called for. */
function commit(engine: Engine, next: WorkingAppSpec): void {
  dropSessionStateForGone(next, engine.session);
  const ids = allIds(next);
  const hits = new Set(evaluateTriggers(next, engine.session).map((h) => invocationKey(h.templateId, h.hit.target)));
  const drop = (item: WorklistItem): boolean =>
    (item.target !== undefined && !ids.has(item.target.split(".")[0]!)) ||
    (!ROUTE_JUSTIFIED.has(item.templateId) && item.routed !== true && !hits.has(invocationKey(item.templateId, item.target)));
  engine.replaceDocument(next, drop);
}

function refuseUnless(doc: unknown, engine: Engine): void {
  const wrong = validate(doc, { inlayDefinitions: engine.session.inlayDefinitions });
  if (wrong.length > 0) throw new Refusal(wrong);
}

/** Hand in the document as it now stands (see the header). */
export function handIn(engine: Engine, doc: WorkingAppSpec, options: HandInOptions = {}): void {
  const next = copy(doc);
  for (const r of options.renamed ?? []) carryRename(next, r);
  refuseUnless(next, engine);
  const before = engine.doc;
  const session = engine.session;
  for (const kind of KINDS) {
    const old = new Map(itemsOf(before, kind).map((i) => [i.id, i as unknown as Record<string, unknown>]));
    const now = new Map(itemsOf(next, kind).map((i) => [i.id, i as unknown as Record<string, unknown>]));
    for (const [id, item] of now) {
      const was = old.get(id);
      if (was === undefined) settle(session, { kind, id }, settledOnArrival(kind, item));
      else if (!sameItem(was, item)) forget(session, { kind, id }, forgottenByEdit(kind, was, item));
    }
    for (const id of old.keys()) if (!now.has(id)) deleteItem(next, session, { kind, id });
  }
  // A page changed on the map is ordered there: its order question is settled for the parts
  // it now holds (experiment-log entry 32), and asked again only when a part joins it later.
  for (const view of next.views) {
    const was = before.views.find((v) => v.id === view.id);
    if (was !== undefined && sameItem(was.componentIds, view.componentIds) && sameItem(was.layout, view.layout)) continue;
    const target = orderTarget(next, session, view);
    if (target !== undefined) session.asked.add(askedKey("T20", target));
  }
  commit(engine, next);
}

/** Delete one item (see the header). */
export function remove(engine: Engine, item: ItemRef): ItemRef[] {
  if (!exists(engine.doc, item)) {
    throw new Refusal([{ where: "answer", path: ["id"], sentence: `There is no ${item.kind} ${item.id} to delete.` }]);
  }
  if (item.kind === "answer" && engine.doc.answers[0]?.id === item.id) {
    throw new Refusal([{ where: "answer", path: ["id"], sentence: "The first answer can be changed, not deleted." }]);
  }
  const next = copy(engine.doc);
  const removed = deleteItem(next, engine.session, item);
  commit(engine, next);
  return removed;
}

/** The records in `after` that `before` does not hold. */
function added(before: readonly Incomplete[], after: readonly Incomplete[]): Incomplete[] {
  const had = new Set(before.map(recordKey));
  return after.filter((r) => !had.has(recordKey(r)));
}

/** What deleting the item would remove and leave incomplete (see the header). */
export function previewRemove(engine: Engine, item: ItemRef): Preview {
  const trial = Engine.load(engine.save());
  const before = incomplete(trial);
  const removed = remove(trial, item);
  return { removed, incomplete: added(before, incomplete(trial)) };
}

/** What handing in the document would remove and leave incomplete (see the header). */
export function previewHandIn(engine: Engine, doc: WorkingAppSpec, options: HandInOptions = {}): Preview {
  const trial = Engine.load(engine.save());
  const before = incomplete(trial);
  const ids = (d: WorkingAppSpec): ItemRef[] => KINDS.flatMap((kind) => itemsOf(d, kind).map((i) => ({ kind, id: i.id })));
  const had = ids(trial.doc);
  handIn(trial, doc, options);
  const left = new Set(ids(trial.doc).map((r) => `${r.kind}:${r.id}`));
  return { removed: had.filter((r) => !left.has(`${r.kind}:${r.id}`)), incomplete: added(before, incomplete(trial)) };
}

/**
 * The questions whose answer leaves no trace in the document: opening a document takes the
 * document as their answer (experiment-log entry 16). T3: an answer with no requirement was
 * left as a note. T4, T5: a requirement is worded as it stands. T10: navigation covers the
 * pages there now. T11: a list with no detail page declined one. T17: a data type with no
 * origin was added by hand. T20's order question: each page's parts sit in the document's
 * order (experiment-log entry 32). Every other question fills a hole the document shows.
 */
const SETTLED_BY_THE_DOCUMENT: ReadonlySet<TemplateId> = new Set(["T3", "T4", "T5", "T10", "T11", "T17", "T20"]);

/** A new engine from a document alone (see the header). */
export function openDocument(doc: unknown): Engine {
  const engine = Engine.start();
  refuseUnless(doc, engine);
  const opened = copy(doc) as WorkingAppSpec;
  const session = engine.session;
  for (const { templateId, hit } of evaluateTriggers(opened, session)) {
    if (!SETTLED_BY_THE_DOCUMENT.has(templateId)) continue;
    if (templateId === "T3" && hit.target !== undefined) session.answerZero.add(hit.target);
    else if (templateId === "T10") for (const id of topLevelViewIds(opened)) session.navViewSet.add(id);
    else if (templateId === "T20" && hit.note !== ORDER_NOTE) continue;
    else session.asked.add(`${templateId}:${hit.target ?? ""}`);
  }
  // The fresh session's T0 and T1 were queued for the empty document: drop all and sweep.
  engine.replaceDocument(opened, () => true);
  return engine;
}
