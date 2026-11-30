/**
 * Layout edits on the document (`builder/ui-spec.md` § 1 items 4, 12 and 16, in
 * appspec-design; `notes/experiment-log.md` entries 1 and 16): each returns a changed copy of
 * the document for the engine's door, never writing the engine's own.
 *
 * An edit is made at one screen size, and at every size the lock band joins to it, which
 * take a copy of the edited tree (as `mockups/ui-04-layout-d.html`'s `syncLock` does). A view
 * with no layout of its own is written its three trees on its first edit. Adding a component
 * to a view or taking one off changes all three sizes: where the band does not reach, a
 * component added goes in a new row at the bottom, and one taken off leaves.
 */

import type { WorkingAppSpec } from "../../templates";
import {
  SIZES,
  addColumn,
  addRow,
  componentsInSlot,
  moveTo,
  pathOf,
  putAt,
  reconcile,
  removeSlot,
  treesOf,
  type ColumnPath,
  type Landing,
  type LayoutSize,
  type LayoutTree,
} from "../../engine/layout-tree";

const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** Where an edit is made: a view, the size shown, and the other sizes the lock band joins to it. */
export interface At {
  viewId: string;
  size: LayoutSize;
  locked: readonly LayoutSize[];
}

/** The document with one tree of a view changed, the locked sizes copied, every tree holding the view's components. */
function edit(doc: WorkingAppSpec, at: At, change: (tree: LayoutTree) => LayoutTree, componentIds?: (ids: string[]) => string[]): WorkingAppSpec {
  const next = copy(doc);
  const view = next.views.find((v) => v.id === at.viewId);
  if (view === undefined) return next;
  const layout = treesOf(view);
  if (componentIds !== undefined) view.componentIds = componentIds(view.componentIds);
  layout[at.size] = change(layout[at.size]);
  for (const other of at.locked) if (other !== at.size) layout[other] = copy(layout[at.size]);
  for (const size of SIZES) layout[size] = reconcile(layout[size], view.componentIds);
  view.layout = layout;
  return next;
}

/** A component of the view moved to a landing place in it. */
export function moveWithin(doc: WorkingAppSpec, at: At, componentId: string, landing: Landing): WorkingAppSpec {
  return edit(doc, at, (tree) => moveTo(tree, componentId, landing));
}

/**
 * A component put in a view at a landing place: moved there when the view holds it already;
 * otherwise added to it, and, when `fromViewId` names another view, taken off that one.
 */
export function place(doc: WorkingAppSpec, at: At, componentId: string, landing: Landing, fromViewId?: string): WorkingAppSpec {
  const view = doc.views.find((v) => v.id === at.viewId);
  if (view === undefined) return copy(doc);
  if (view.componentIds.includes(componentId)) {
    const moved = moveWithin(doc, at, componentId, landing);
    return fromViewId !== undefined && fromViewId !== at.viewId ? takeOff(moved, fromViewId, [componentId]) : moved;
  }
  const added = edit(
    doc,
    at,
    (tree) => putAt(tree, componentId, landing),
    (ids) => [...ids, componentId],
  );
  return fromViewId !== undefined && fromViewId !== at.viewId ? takeOff(added, fromViewId, [componentId]) : added;
}

/** Components taken off a view, at all three sizes. */
export function takeOff(doc: WorkingAppSpec, viewId: string, componentIds: readonly string[]): WorkingAppSpec {
  const next = copy(doc);
  const view = next.views.find((v) => v.id === viewId);
  if (view === undefined) return next;
  const gone = new Set(componentIds);
  view.componentIds = view.componentIds.filter((id) => !gone.has(id));
  if (view.layout !== undefined) for (const size of SIZES) view.layout[size] = reconcile(view.layout[size], view.componentIds);
  return next;
}

/** An empty row added at the bottom of a container. */
export function withRow(doc: WorkingAppSpec, at: At, container: ColumnPath): WorkingAppSpec {
  return edit(doc, at, (tree) => addRow(tree, container));
}

/** An empty column added at a row's right, stretched over `span` rows. */
export function withColumn(doc: WorkingAppSpec, at: At, container: ColumnPath, row: number, span: number): WorkingAppSpec {
  return edit(doc, at, (tree) => addColumn(tree, container, row, span));
}

/** The components a slot holds at the size shown. */
export function slotComponents(doc: WorkingAppSpec, at: At, path: ColumnPath): string[] {
  const view = doc.views.find((v) => v.id === at.viewId);
  return view === undefined ? [] : componentsInSlot(treesOf(view)[at.size], path);
}

/**
 * A slot removed at the size shown (and the locked ones). A component it held leaves the
 * view, so it leaves the view at every size; it stays in the Components column.
 */
export function withoutSlot(doc: WorkingAppSpec, at: At, path: ColumnPath): WorkingAppSpec {
  const held = slotComponents(doc, at, path);
  const gone = new Set(held);
  return edit(
    doc,
    at,
    (tree) => removeSlot(tree, path),
    (ids) => ids.filter((id) => !gone.has(id)),
  );
}

/** Whether a view's tree at a size holds the component. */
export function holds(doc: WorkingAppSpec, viewId: string, size: LayoutSize, componentId: string): boolean {
  const view = doc.views.find((v) => v.id === viewId);
  return view !== undefined && pathOf(treesOf(view)[size], componentId) !== undefined;
}
