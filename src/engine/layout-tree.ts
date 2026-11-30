/**
 * A view's layout trees (`notes/experiment-log.md` entries 1 and 16, in appspec-design): the
 * operations the manual workflow's layout editing makes on one tree, and the rule that keeps a
 * view's three trees holding exactly its components, each once.
 *
 * A tree is a list of rows; a row a list of columns; a column holds one component, more
 * rows, or nothing (an empty slot), with an optional width weight. A column is named by its
 * path: the [row, column] pairs from the top, one pair per level. A container is the top
 * (path `[]`) or a column holding rows.
 *
 * Every operation returns a new tree, normalized (`builder/ui-spec.md` § 1 item 4): a row
 * with no columns goes; a full-width slot cannot hold rows, so a row whose one column holds
 * rows gives way to those rows; a column holding one row of one column becomes that column;
 * a column holding no rows becomes an empty slot.
 *
 * The rule across sizes: with the lock off a person moves and resizes within one size;
 * adding or removing a component changes all three (`reconcile`, used by the engine after
 * any template writes a view's components, and by the UI after a move between views).
 */

import type { LayoutColumn, LayoutRow, LayoutTree, View, ViewLayout } from "../types/appspec";

export type { LayoutColumn, LayoutRow, LayoutTree, ViewLayout } from "../types/appspec";

/** A column's place: the [row, column] pairs from the top. */
export type ColumnPath = readonly (readonly [number, number])[];

export const SIZES = ["desktop", "tablet", "mobile"] as const;
export type LayoutSize = (typeof SIZES)[number];

/**
 * Where a component can land (§ 1 item 12's strips): before row `before` of a container (a
 * new full-width row there; `before` may be the container's length, after its last row);
 * into an empty slot; or beside a component in a column of a row with columns, above or
 * below it (the column then holds two rows).
 */
export type Landing =
  | { container: ColumnPath; before: number }
  | { into: ColumnPath }
  | { beside: ColumnPath; side: "above" | "below" };

const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** One full-width row per component, in order: a new view's layout at every size (§ 6 item 14). */
export function stack(componentIds: readonly string[]): LayoutTree {
  return componentIds.map((id) => [{ componentId: id }]);
}

/** A view's three trees: its own, or the stack of its components at every size. */
export function treesOf(view: Pick<View, "componentIds" | "layout">): ViewLayout {
  if (view.layout !== undefined) return copy(view.layout);
  return { desktop: stack(view.componentIds), tablet: stack(view.componentIds), mobile: stack(view.componentIds) };
}

/** The component ids of a tree, in reading order: row by row, column by column, depth first. */
export function componentsIn(tree: LayoutTree): string[] {
  const out: string[] = [];
  const walk = (rows: readonly LayoutRow[]): void => {
    for (const row of rows) {
      for (const col of row) {
        if (col.componentId !== undefined) out.push(col.componentId);
        if (col.rows !== undefined) walk(col.rows);
      }
    }
  };
  walk(tree);
  return out;
}

/** The column at a path, or undefined. */
export function columnAt(tree: LayoutTree, path: ColumnPath): LayoutColumn | undefined {
  let rows: LayoutRow[] | undefined = tree;
  let col: LayoutColumn | undefined;
  for (const [r, c] of path) {
    col = rows?.[r]?.[c];
    if (col === undefined) return undefined;
    rows = col.rows;
  }
  return col;
}

/** The path of the column holding a component, or undefined. */
export function pathOf(tree: LayoutTree, componentId: string): ColumnPath | undefined {
  const walk = (rows: readonly LayoutRow[], at: ColumnPath): ColumnPath | undefined => {
    for (const [r, row] of rows.entries()) {
      for (const [c, col] of row.entries()) {
        const here: ColumnPath = [...at, [r, c]];
        if (col.componentId === componentId) return here;
        if (col.rows !== undefined) {
          const found = walk(col.rows, here);
          if (found !== undefined) return found;
        }
      }
    }
    return undefined;
  };
  return walk(tree, []);
}

/** The tree tidied (see the header). */
export function normalize(tree: LayoutTree): LayoutTree {
  const rows = (list: readonly LayoutRow[]): LayoutRow[] => {
    const out: LayoutRow[] = [];
    for (const row of list) {
      const cols = row.map(column);
      if (cols.length === 0) continue;
      const only = cols[0]!;
      // A full-width slot cannot hold rows: they move up in its place.
      if (cols.length === 1 && only.rows !== undefined) out.push(...only.rows);
      else out.push(cols);
    }
    return out;
  };
  const column = (col: LayoutColumn): LayoutColumn => {
    if (col.rows === undefined) return { ...col };
    const inner = rows(col.rows);
    const width = col.width !== undefined ? { width: col.width } : {};
    if (inner.length === 0) return { ...width };
    if (inner.length === 1 && inner[0]!.length === 1) {
      const { width: _drop, ...only } = inner[0]![0]!;
      return { ...width, ...only };
    }
    return { ...width, rows: inner };
  };
  return rows(tree);
}

/**
 * The tree with a component taken out: its row goes when it was alone in the row; in a row
 * with columns its column stays, as an empty slot.
 */
export function takeOut(tree: LayoutTree, componentId: string): LayoutTree {
  return normalize(takeOutRaw(tree, componentId));
}

/** The tree with a component put at a landing place (the landing named in this tree). */
export function putAt(tree: LayoutTree, componentId: string, landing: Landing): LayoutTree {
  return normalize(putAtRaw(tree, componentId, landing));
}

/**
 * The tree with a component moved to a landing place named in the tree as it is now, before
 * the move: put there first, then taken from where it was.
 */
export function moveTo(tree: LayoutTree, componentId: string, landing: Landing): LayoutTree {
  const marker = "\u0000moving";
  const placed = putAtRaw(tree, marker, landing);
  const out = takeOutRaw(placed, componentId);
  const rename = (rows: LayoutRow[]): void => {
    for (const row of rows) for (const col of row) {
      if (col.componentId === marker) col.componentId = componentId;
      if (col.rows !== undefined) rename(col.rows);
    }
  };
  rename(out);
  return normalize(out);
}

// The two without normalizing, so a path named before the move still holds while it runs.
function putAtRaw(tree: LayoutTree, componentId: string, landing: Landing): LayoutTree {
  const next = copy(tree);
  if ("container" in landing) {
    if (landing.container.length === 0) next.splice(landing.before, 0, [{ componentId }]);
    else {
      const col = columnAt(next, landing.container);
      if (col !== undefined) {
        const had: LayoutRow[] = col.rows ?? (col.componentId !== undefined ? [[{ componentId: col.componentId }]] : []);
        delete col.componentId;
        had.splice(landing.before, 0, [{ componentId }]);
        col.rows = had;
      }
    }
  } else if ("into" in landing) {
    const col = columnAt(next, landing.into);
    if (col !== undefined) col.componentId = componentId;
  } else {
    const col = columnAt(next, landing.beside);
    if (col?.componentId !== undefined) {
      const there = col.componentId;
      delete col.componentId;
      col.rows = landing.side === "above" ? [[{ componentId }], [{ componentId: there }]] : [[{ componentId: there }], [{ componentId }]];
    }
  }
  return next;
}

function takeOutRaw(tree: LayoutTree, componentId: string): LayoutTree {
  const next = copy(tree);
  const path = pathOf(next, componentId);
  if (path === undefined) return next;
  const [r, c] = path[path.length - 1]!;
  const parent = path.slice(0, -1);
  const rows = parent.length === 0 ? next : columnAt(next, parent)!.rows!;
  const row = rows[r]!;
  // Emptied in place, so every other path stays as it was; the normalizing after takes the
  // row away when it was the component's alone.
  delete row[c]!.componentId;
  if (row.length === 1) (row[c] as LayoutColumn & { gone?: true }).gone = true;
  return dropGone(next);
}

function dropGone(rows: LayoutRow[]): LayoutRow[] {
  for (const row of rows) for (const col of row) if (col.rows !== undefined) col.rows = dropGone(col.rows);
  return rows.filter((row) => !(row.length === 1 && (row[0] as { gone?: true }).gone === true));
}

/**
 * Every place a component can land in a tree, in reading order (§ 1 item 12, § 4 item 4
 * point 1): before each component's row and after a container's last, into each empty slot,
 * and above and below a component in a column of a row with columns. With `moving`, the
 * places that would leave it where it is are left out, and `after` is the index of the first
 * place after the component's own (the keys' mark starts there).
 */
export function landings(tree: LayoutTree, moving?: string): { landings: Landing[]; after: number } {
  const all: Landing[] = [];
  let after = -1;
  const walk = (rows: readonly LayoutRow[], at: ColumnPath): void => {
    for (const [r, row] of rows.entries()) {
      const fullWidth = row.length === 1;
      const only = row[0]!;
      if (fullWidth && only.componentId !== undefined) all.push({ container: at, before: r });
      for (const [c, col] of row.entries()) {
        const here: ColumnPath = [...at, [r, c]];
        if (col.componentId !== undefined) {
          if (!fullWidth) all.push({ beside: here, side: "above" });
          if (col.componentId === moving) after = all.length;
          if (!fullWidth) all.push({ beside: here, side: "below" });
        } else if (col.rows !== undefined) walk(col.rows, here);
        else all.push({ into: here });
      }
    }
    const last = rows[rows.length - 1];
    const endsInSlot = last !== undefined && last.length === 1 && last[0]!.componentId === undefined && last[0]!.rows === undefined;
    if (!endsInSlot) all.push({ container: at, before: rows.length });
  };
  walk(tree, []);
  if (moving === undefined || pathOf(tree, moving) === undefined) return { landings: all, after: 0 };
  const now = JSON.stringify(normalize(tree));
  const kept: Landing[] = [];
  let afterKept = -1;
  for (const [i, landing] of all.entries()) {
    if (i >= after && afterKept < 0) afterKept = kept.length;
    if (JSON.stringify(moveTo(tree, moving, landing)) !== now) kept.push(landing);
  }
  return { landings: kept, after: afterKept < 0 ? kept.length - 1 : Math.min(afterKept, kept.length - 1) };
}

/** The tree with an empty full-width row added at the bottom of a container. */
export function addRow(tree: LayoutTree, container: ColumnPath): LayoutTree {
  const next = copy(tree);
  if (container.length === 0) next.push([{}]);
  else {
    const col = columnAt(next, container);
    if (col === undefined) return next;
    const had: LayoutRow[] = col.rows ?? [[col.componentId !== undefined ? { componentId: col.componentId } : {}]];
    delete col.componentId;
    had.push([{}]);
    col.rows = had;
  }
  return normalize(next);
}

/**
 * The tree with an empty column added at the right of row `row` of a container, stretched
 * over `span` rows (at least 1): the rows it spans become the rows of one column beside it.
 */
export function addColumn(tree: LayoutTree, container: ColumnPath, row: number, span = 1): LayoutTree {
  const next = copy(tree);
  const rows = container.length === 0 ? next : columnAt(next, container)?.rows;
  if (rows === undefined || rows[row] === undefined) return next;
  const k = Math.max(1, Math.min(span, rows.length - row));
  if (k === 1) rows[row]!.push({});
  else {
    const spanned = rows.splice(row, k);
    rows.splice(row, 0, [{ rows: spanned }, {}]);
  }
  return normalize(next);
}

/** The components a slot holds, itself or in its rows. */
export function componentsInSlot(tree: LayoutTree, path: ColumnPath): string[] {
  const col = columnAt(tree, path);
  if (col === undefined) return [];
  return componentsIn([[col]]);
}

/**
 * The tree with a slot removed (§ 1 item 4): its row goes with its last slot; a row with
 * columns left with one becomes full-width, and rows nested in it move up beside it.
 */
export function removeSlot(tree: LayoutTree, path: ColumnPath): LayoutTree {
  const next = copy(tree);
  if (path.length === 0) return next;
  const [r, c] = path[path.length - 1]!;
  const parent = path.slice(0, -1);
  const rows = parent.length === 0 ? next : columnAt(next, parent)?.rows;
  const row = rows?.[r];
  if (row === undefined || row[c] === undefined) return next;
  row.splice(c, 1);
  return normalize(next);
}

/** The tree holding exactly `componentIds`: others taken out, missing ones each a new row at the bottom. */
export function reconcile(tree: LayoutTree, componentIds: readonly string[]): LayoutTree {
  let next = normalize(tree);
  const wanted = new Set(componentIds);
  const seen = new Set<string>();
  for (const id of componentsIn(next)) {
    if (!wanted.has(id) || seen.has(id)) next = takeOut(next, id);
    seen.add(id);
  }
  const have = new Set(componentsIn(next));
  for (const id of componentIds) if (!have.has(id)) next.push([{ componentId: id }]);
  return next;
}

/**
 * The tree with the components of `order` put in that order, read row by row: the places
 * they fill stay where they are, and each takes the next component of `order` in reading
 * order. Components not in `order` stay where they are.
 */
export function reorderIn(tree: LayoutTree, order: readonly string[]): LayoutTree {
  const moving = new Set(order);
  const next = copy(tree);
  let i = 0;
  const walk = (rows: LayoutRow[]): void => {
    for (const row of rows) for (const col of row) {
      if (col.componentId !== undefined && moving.has(col.componentId)) col.componentId = order[i++]!;
      if (col.rows !== undefined) walk(col.rows);
    }
  };
  walk(next);
  return next;
}

/** A tree with one component's id changed to another's in its place. */
export function renameIn(tree: LayoutTree, from: string, to: string): LayoutTree {
  const next = copy(tree);
  const walk = (rows: LayoutRow[]): void => {
    for (const row of rows) for (const col of row) {
      if (col.componentId === from) col.componentId = to;
      if (col.rows !== undefined) walk(col.rows);
    }
  };
  walk(next);
  return next;
}

/**
 * Every view with a layout made to hold exactly its components at all three sizes, after
 * something changed which components a view holds (the engine's templates add and remove
 * them; `deleteItem` leaves a deleted one's slot empty itself).
 */
export function reconcileLayouts(views: View[]): void {
  for (const v of views) {
    if (v.layout === undefined) continue;
    for (const size of SIZES) v.layout[size] = reconcile(v.layout[size], v.componentIds);
  }
}
