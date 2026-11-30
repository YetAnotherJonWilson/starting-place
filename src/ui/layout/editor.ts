/**
 * Editing a view's layout in the manual workflow (`builder/ui-spec.md` § 1 items 4, 12 and
 * 16, § 4 item 4 point 1, in appspec-design; drawn in `mockups/ui-04-layout-d.html`, the
 * manual knob, and `mockups/ui-29-move-tile-taps-keys.html`): the shown view drawn as its
 * tree of rows and columns at the size the toggle shows, with its slots, "+ col" and its
 * ghost column, "+ row", the slot's ×; a component moved into a view, within it or across
 * views, by drag, by taps or by keys; and the lock band over the toggle.
 *
 * A component is picked up three ways, and lands the same way: a drag with the mouse; a tap
 * by finger or pen, which selects it and shows "Place" or "Move"; or Enter on its tile or
 * its place in the view. While it is held, every place it can land is a dashed strip; the
 * arrow keys move a solid one, "lands here", across the view and on into the next; Enter or
 * a tap drops it; Esc or "Put it back" ends the move with nothing changed. Focus stays on the
 * component, and each step is read out.
 *
 * Every change is a changed copy of the document (`./edits.ts`) handed in through the
 * engine's door; the lock band is the page's alone and never in the document.
 */

import type { EngineSnapshot } from "../../engine/engine";
import {
  SIZES,
  columnAt,
  componentsIn,
  landings,
  pathOf,
  treesOf,
  type ColumnPath,
  type Landing,
  type LayoutRow,
  type LayoutSize,
  type LayoutTree,
} from "../../engine/layout-tree";
import type { WorkingAppSpec } from "../../templates";
import type { View } from "../../types/appspec";
import type { Changes } from "../changes";
import { element, newId } from "../controls/dom";
import type { LaneHooks, ViewsLane } from "../map/views";
import { pictureOf } from "../map/views";
import { moveWithin, place, slotComponents, withColumn, withRow, withoutSlot, type At } from "./edits";
import { LAYOUT, LOCK, MOVE, WHERE } from "./words";

export interface EditorOptions {
  root: HTMLElement;
  views: ViewsLane;
  changes: Changes;
  snapshot(): EngineSnapshot;
  /** Draws the page again after a change the door took. */
  changed(): void;
  /** Whether the builder is in the manual workflow. */
  manual(): boolean;
  /** Where the line naming what is held sits: above Generate. */
  lineHolder: HTMLElement;
}

interface Held {
  componentId: string;
  name: string;
  /** The view it was picked up from; none for a tile from Components. */
  fromViewId?: string;
  /** The view shown when it was picked up, for Put it back. */
  startViewId: string | undefined;
  by: "key" | "tap" | "drag";
}

interface Ghost {
  viewId: string;
  container: ColumnPath;
  row: number;
  span: number;
}

const key = (p: ColumnPath): string => JSON.stringify(p);

export class LayoutEditor implements LaneHooks {
  private lock: { from: number; to: number } | undefined;
  private held: Held | undefined;
  private places: Landing[] = [];
  private cur = -1;
  private ghost: Ghost | undefined;
  private asking: ColumnPath | undefined;
  /** The component tapped by finger or pen, which shows Place or Move. */
  private tapped: { componentId: string; inView: boolean } | undefined;
  private pointer = "mouse";
  private lockWrap: HTMLElement | undefined;
  private band: HTMLElement | undefined;
  private edge: { which: "from" | "to"; was: { from: number; to: number } } | undefined;
  private readonly said: HTMLElement;
  private readonly line: HTMLElement;
  private readonly lineText: HTMLElement;

  constructor(private readonly o: EditorOptions) {
    this.said = element("p", "visually-hidden layout-said");
    this.said.setAttribute("aria-live", "assertive");
    o.root.append(this.said);
    this.line = element("div", "movebar");
    this.line.hidden = true;
    this.lineText = element("span", "movebar-text");
    const back = element("button", "button movebar-cancel", MOVE.putBack);
    back.type = "button";
    back.tabIndex = -1;
    back.addEventListener("click", () => this.putBack());
    this.line.append(this.lineText, back);
    o.lineHolder.prepend(this.line);

    document.addEventListener("keydown", (e) => this.heldKey(e), true);
    o.root.addEventListener("pointerdown", (e) => {
      this.pointer = e.pointerType;
    }, true);
    o.root.addEventListener("keydown", (e) => this.pickKey(e));
    o.root.addEventListener("click", (e) => this.click(e));
    o.root.addEventListener("dragstart", (e) => this.dragStart(e));
    o.root.addEventListener("dragover", (e) => {
      if (this.held !== undefined && (e.target as Element | null)?.closest(".land") != null) e.preventDefault();
    });
    o.root.addEventListener("drop", (e) => {
      const strip = (e.target as Element | null)?.closest<HTMLElement>(".land");
      if (this.held === undefined || strip == null) return;
      e.preventDefault();
      this.drop(Number(strip.dataset.place));
    });
    o.root.addEventListener("dragend", () => {
      if (this.held?.by === "drag") this.putBack(false);
    });
  }

  // -------------------------------------------------------------------------
  // The lane's hooks
  // -------------------------------------------------------------------------

  manual(): boolean {
    return this.o.manual();
  }

  /** The sizes an edit at `size` reaches: those in the lock band with it, or itself alone. */
  lockedWith(size: LayoutSize): LayoutSize[] {
    const i = SIZES.indexOf(size);
    if (this.lock === undefined || i < this.lock.from || i > this.lock.to) return [size];
    return SIZES.slice(this.lock.from, this.lock.to + 1);
  }

  sizeNote(size: LayoutSize): string {
    const others = this.lockedWith(size).filter((s) => s !== size);
    return others.length > 0 ? LOCK.lockedWith(others) : LOCK.ownLayout;
  }

  bar(_bar: HTMLElement, toggle: HTMLElement): void {
    if (this.lockWrap === undefined) {
      const wrap = element("div", "lockwrap");
      toggle.replaceWith(wrap);
      const lock = element("button", "button lockbtn", "\u{1F512}");
      lock.type = "button";
      lock.title = LOCK.title;
      lock.setAttribute("aria-label", LOCK.label);
      lock.addEventListener("click", () => {
        this.lock = this.lock === undefined ? { from: 0, to: 2 } : undefined;
        this.o.views.refresh();
        lock.focus();
      });
      const band = element("div", "band");
      for (const which of ["from", "to"] as const) {
        const grip = element("button", `band-grip ${which === "from" ? "is-left" : "is-right"}`);
        grip.type = "button";
        grip.dataset.edge = which;
        grip.setAttribute("aria-label", which === "from" ? LOCK.leftEdge : LOCK.rightEdge);
        grip.title = LOCK.edgeHelp;
        grip.addEventListener("keydown", (e) => this.edgeKey(e, which, grip));
        grip.addEventListener("pointerdown", (e) => this.edgeDrag(e, which));
        band.append(grip);
      }
      wrap.append(lock, toggle, band);
      this.lockWrap = wrap;
      this.band = band;
      window.addEventListener("resize", () => this.placeBand());
    }
    const lock = this.lockWrap.querySelector<HTMLButtonElement>(".lockbtn")!;
    lock.classList.toggle("on", this.lock !== undefined);
    lock.setAttribute("aria-pressed", this.lock !== undefined ? "true" : "false");
    this.band!.hidden = this.lock === undefined;
    requestAnimationFrame(() => this.placeBand());
    this.placeBand();
  }

  /** Draws the view's layout; false leaves the lane its plain stack (no layout, not manual, nothing held). */
  layout(pic: HTMLElement, doc: WorkingAppSpec, view: View, size: LayoutSize): boolean {
    const manual = this.manual();
    if (!manual && view.layout === undefined && this.held === undefined) {
      this.lineOff();
      return false;
    }
    pic.classList.toggle("is-manual", manual);
    pic.classList.toggle("holding", this.held !== undefined);
    const tree = treesOf(view)[size];
    if (view.componentIds.length === 0) {
      const empty = element("div", "void");
      empty.append(element("b", undefined, LAYOUT.voidHead), document.createTextNode(LAYOUT.voidLine));
      pic.append(empty);
    }
    if (this.held !== undefined) {
      const moving = pathOf(tree, this.held.componentId) !== undefined ? this.held.componentId : undefined;
      this.places = landings(tree, moving).landings;
    } else this.places = [];
    const keys = new Map(this.places.map((l, i) => [JSON.stringify(l), i]));
    const strip = (landing: Landing, whole = false): HTMLElement | undefined => {
      const i = keys.get(JSON.stringify(landing));
      if (i === undefined) return undefined;
      const b = element("button", whole ? "land whole" : "land");
      b.type = "button";
      b.tabIndex = -1;
      b.dataset.place = String(i);
      const on = i === this.cur;
      b.classList.toggle("cur", on);
      b.textContent = on ? MOVE.landsHere : whole ? MOVE.here : "";
      b.setAttribute("aria-label", this.where(doc, view, tree, landing));
      return b;
    };
    const named = (id: string): string => doc.components.find((c) => c.id === id)?.name ?? id;

    const container = (rows: readonly LayoutRow[], at: ColumnPath, top: boolean): HTMLElement => {
      const box = element("div", "rows");
      rows.forEach((row, r) => {
        const before = strip({ container: at, before: r });
        if (before !== undefined) box.append(before);
        const rowEl = element("div", "row");
        const slots = element("div", row.length > 1 ? "slots multi" : "slots");
        row.forEach((col, c) => {
          const here: ColumnPath = [...at, [r, c]];
          const slot = element("div", "slot");
          slot.dataset.path = key(here);
          slot.style.flexGrow = String(col.width ?? 1);
          if (col.componentId !== undefined) {
            const above = row.length > 1 ? strip({ beside: here, side: "above" }) : undefined;
            if (above !== undefined) slot.append(above);
            slot.append(this.instance(col.componentId, named(col.componentId), view, manual));
            const below = row.length > 1 ? strip({ beside: here, side: "below" }) : undefined;
            if (below !== undefined) slot.append(below);
          } else if (col.rows !== undefined) slot.append(container(col.rows, here, false));
          else {
            const into = strip({ into: here }, true);
            if (into !== undefined) slot.append(into);
            else {
              slot.classList.add("empty");
              if (manual) slot.append(element("span", "hint", LAYOUT.hint));
            }
          }
          if (manual && this.held === undefined) {
            const x = element("button", "slot-x", "×");
            x.type = "button";
            x.title = LAYOUT.removeSlot;
            x.setAttribute("aria-label", LAYOUT.removeSlot);
            x.addEventListener("click", (e) => {
              e.stopPropagation();
              this.askRemove(here);
            });
            slot.append(x);
            if (row.length > 1) slot.append(this.addRowButton(here, true));
          }
          if (this.asking !== undefined && key(this.asking) === key(here)) slot.append(this.confirm(doc, view, size, here));
          slots.append(slot);
        });
        const g = this.ghost;
        if (g !== undefined && g.viewId === view.id && key(g.container) === key(at) && g.row === r) slots.append(this.ghostColumn(g, rows.length - r));
        if (g !== undefined && g.viewId === view.id && key(g.container) === key(at) && r > g.row && r < g.row + g.span) rowEl.classList.add("is-spanned");
        rowEl.append(slots);
        if (manual) {
          const col = element("button", "colh", LAYOUT.addColumn);
          col.type = "button";
          col.setAttribute("aria-label", LAYOUT.addColumnLabel);
          if (this.held !== undefined) col.setAttribute("aria-disabled", "true");
          col.addEventListener("click", (e) => {
            e.stopPropagation();
            if (this.held !== undefined) return;
            this.ghost = { viewId: view.id, container: at, row: r, span: 1 };
            this.asking = undefined;
            this.o.views.refresh();
            this.o.root.querySelector<HTMLElement>("#views .spanh")?.focus();
          });
          rowEl.append(col);
        }
        box.append(rowEl);
      });
      const end = strip({ container: at, before: rows.length }, rows.length === 0);
      if (end !== undefined) box.append(end);
      if (top && manual) box.append(this.addRowButton([], false));
      return box;
    };
    const layout = container(tree, [], true);
    layout.classList.add("layout");
    layout.setAttribute("aria-label", `${view.name}, ${size}`);
    pic.append(layout);
    this.showLine();
    this.markTiles();
    return true;
  }

  /** Called after each drawing of the map: the tiles' drag and taps, and focus kept on what is held. */
  drawn(): void {
    const manual = this.manual();
    for (const tile of this.o.root.querySelectorAll<HTMLElement>("#components .map-tile")) tile.draggable = manual;
    this.markTiles();
  }

  // -------------------------------------------------------------------------
  // Drawing parts
  // -------------------------------------------------------------------------

  private instance(id: string, name: string, view: View, manual: boolean): HTMLElement {
    const doc = this.o.snapshot().doc;
    const inst = element("div", "inst");
    inst.dataset.c = id;
    inst.append(pictureOf(doc.components.find((c) => c.id === id), id));
    if (manual) {
      inst.tabIndex = 0;
      inst.setAttribute("role", "button");
      inst.setAttribute("aria-label", LAYOUT.inView(name, view.name));
      inst.draggable = true;
    }
    if (this.held?.componentId === id && this.held.fromViewId === view.id) {
      inst.classList.add("held");
      inst.dataset.held = MOVE.pickedUp;
    }
    if (this.tapped?.inView === true && this.tapped.componentId === id && this.held === undefined) {
      inst.classList.add("sel");
      // Holding its Move button, it is a group, not a button: a button may not hold another.
      if (manual) inst.setAttribute("role", "group");
      inst.append(this.pickButton(MOVE.move, () => this.pickUp(id, view.id, "tap")));
    }
    return inst;
  }

  private pickButton(label: string, act: () => void): HTMLButtonElement {
    const b = element("button", "mv", label);
    b.type = "button";
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      act();
    });
    return b;
  }

  private addRowButton(container: ColumnPath, small: boolean): HTMLButtonElement {
    const b = element("button", small ? "rowh small" : "rowh", LAYOUT.addRow);
    b.type = "button";
    b.setAttribute("aria-label", small ? LAYOUT.addRowInSlotLabel : LAYOUT.addRowLabel);
    if (this.held !== undefined) b.setAttribute("aria-disabled", "true");
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      if (this.held !== undefined) return;
      const at = this.at();
      if (at === undefined) return;
      this.hand(withRow(this.o.snapshot().doc, at, container), () => {
        const rows = this.o.root.querySelectorAll<HTMLElement>(small ? `#views .slot[data-path='${key(container)}'] .rowh.small` : "#views .layout > .rowh");
        rows[rows.length - 1]?.focus();
      });
    });
    return b;
  }

  private ghostColumn(g: Ghost, rowsLeft: number): HTMLElement {
    const slot = element("div", "slot ghost");
    slot.append(document.createTextNode(LAYOUT.ghost), element("small", undefined, LAYOUT.ghostHelp));
    const handle = element("button", "spanh");
    handle.type = "button";
    handle.title = LAYOUT.ghostHandle;
    handle.setAttribute("aria-label", LAYOUT.ghostKeys(g.span));
    handle.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown" || e.key === "ArrowRight") g.span = Math.min(rowsLeft, g.span + 1);
      else if (e.key === "ArrowUp" || e.key === "ArrowLeft") g.span = Math.max(1, g.span - 1);
      else if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        e.stopPropagation();
        this.commitGhost();
        return;
      } else if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        this.cancelGhost();
        return;
      } else return;
      e.preventDefault();
      e.stopPropagation();
      this.o.views.refresh();
      this.o.root.querySelector<HTMLElement>("#views .spanh")?.focus();
      this.say(LAYOUT.ghostKeys(g.span));
    });
    handle.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      const rowsEl = slot.closest(".rows");
      const rows = rowsEl === null ? [] : [...rowsEl.querySelectorAll<HTMLElement>(":scope > .row")];
      const below = rows.slice(g.row + 1);
      const move = (ev: PointerEvent): void => {
        const span = 1 + below.filter((r) => {
          const b = r.getBoundingClientRect();
          return b.top + b.height / 2 < ev.clientY;
        }).length;
        if (span === g.span) return;
        g.span = span;
        for (const [i, r] of below.entries()) r.classList.toggle("is-spanned", i < span - 1);
      };
      const up = (): void => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        this.commitGhost();
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
    });
    slot.addEventListener("click", (e) => {
      e.stopPropagation();
      this.commitGhost();
    });
    slot.append(handle);
    return slot;
  }

  private commitGhost(): void {
    const g = this.ghost;
    const at = this.at();
    this.ghost = undefined;
    if (g === undefined || at === undefined) return;
    this.hand(withColumn(this.o.snapshot().doc, at, g.container, g.row, g.span), () => this.focusFirst("#views .slot-x"));
  }

  private cancelGhost(): void {
    if (this.ghost === undefined) return;
    this.ghost = undefined;
    this.o.views.refresh();
    this.focusFirst("#views .colh");
  }

  private confirm(doc: WorkingAppSpec, view: View, size: LayoutSize, path: ColumnPath): HTMLElement {
    const col = columnAt(treesOf(view)[size], path) ?? {};
    const n = slotComponents(doc, { viewId: view.id, size, locked: [] }, path).length;
    const box = element("div", "del-confirm");
    box.setAttribute("role", "group");
    const ask = element("p", undefined, LAYOUT.askRemove(n, col.rows !== undefined));
    ask.id = newId("slot-ask");
    box.setAttribute("aria-labelledby", ask.id);
    const buttons = element("div", "del-confirm-buttons");
    const remove = element("button", "button warn", LAYOUT.remove);
    remove.type = "button";
    const keep = element("button", "button", LAYOUT.keep);
    keep.type = "button";
    remove.addEventListener("click", (e) => {
      e.stopPropagation();
      this.asking = undefined;
      this.removeSlot(path);
    });
    keep.addEventListener("click", (e) => {
      e.stopPropagation();
      this.keep();
    });
    box.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      this.keep();
    });
    buttons.append(remove, keep);
    box.append(ask, element("p", "del-confirm-line", LAYOUT.removeNote), buttons);
    return box;
  }

  private keep(): void {
    const path = this.asking;
    this.asking = undefined;
    this.o.views.refresh();
    if (path !== undefined) this.o.root.querySelector<HTMLElement>(`#views .slot[data-path='${key(path)}'] > .slot-x`)?.focus();
  }

  private askRemove(path: ColumnPath): void {
    const at = this.at();
    if (at === undefined) return;
    const doc = this.o.snapshot().doc;
    const view = doc.views.find((v) => v.id === at.viewId)!;
    const col = columnAt(treesOf(view)[at.size], path);
    if (slotComponents(doc, at, path).length === 0 && col?.rows === undefined) {
      this.removeSlot(path);
      return;
    }
    this.asking = path;
    this.o.views.refresh();
    this.o.root.querySelector<HTMLElement>("#views .del-confirm .button:not(.warn)")?.focus();
  }

  private removeSlot(path: ColumnPath): void {
    const at = this.at();
    if (at === undefined) return;
    this.hand(withoutSlot(this.o.snapshot().doc, at, path), () => this.focusFirst("#views .rowh:not(.small)"));
  }

  // -------------------------------------------------------------------------
  // Moving a component
  // -------------------------------------------------------------------------

  /** The keys while nothing is held: Enter on a tile or a component in the view picks it up. */
  private pickKey(e: KeyboardEvent): void {
    if (this.held !== undefined || !this.manual() || !this.free() || e.key !== "Enter") return;
    const target = e.target as HTMLElement | null;
    const tile = target?.matches("#components .map-tile") === true ? target : null;
    const inst = target?.matches("#views .inst") === true ? target : null;
    if (tile === null && inst === null) return;
    e.preventDefault();
    e.stopPropagation();
    if (tile !== null) this.pickUp(tile.dataset.componentId!, undefined, "key");
    else this.pickUp(inst!.dataset.c!, this.o.views.shownId, "key");
  }

  private click(e: MouseEvent): void {
    const target = e.target as Element | null;
    if (target === null || !this.manual() || !this.free()) return;
    const strip = target.closest<HTMLElement>(".land");
    if (strip !== null && this.held !== undefined) {
      e.stopPropagation();
      this.drop(Number(strip.dataset.place));
      return;
    }
    if (this.held !== undefined) return;
    const touch = this.pointer === "touch" || this.pointer === "pen";
    const tile = target.closest<HTMLElement>("#components .map-tile");
    const inst = target.closest<HTMLElement>("#views .inst");
    if (target.closest(".mv") !== null) return;
    const was = this.tapped;
    this.tapped = touch && tile !== null ? { componentId: tile.dataset.componentId!, inView: false } : touch && inst !== null ? { componentId: inst.dataset.c!, inView: true } : undefined;
    if (was !== undefined || this.tapped !== undefined) {
      this.o.views.refresh();
      this.markTiles();
    }
  }

  private dragStart(e: DragEvent): void {
    if (!this.manual() || !this.free()) return;
    const target = e.target as HTMLElement | null;
    const tile = target?.closest<HTMLElement>("#components .map-tile");
    const inst = target?.closest<HTMLElement>("#views .inst");
    if (tile == null && inst == null) return;
    const id = tile?.dataset.componentId ?? inst!.dataset.c!;
    e.dataTransfer?.setData("text/plain", id);
    if (e.dataTransfer !== null) e.dataTransfer.effectAllowed = "move";
    const from = inst != null ? this.o.views.shownId : undefined;
    // The strips are drawn once the drag has begun, so the drag keeps its picture.
    setTimeout(() => this.pickUp(id, from, "drag"), 0);
  }

  private pickUp(componentId: string, fromViewId: string | undefined, by: Held["by"]): void {
    const doc = this.o.snapshot().doc;
    const name = doc.components.find((c) => c.id === componentId)?.name ?? componentId;
    this.tapped = undefined;
    this.ghost = undefined;
    this.asking = undefined;
    this.held = { componentId, name, ...(fromViewId !== undefined ? { fromViewId } : {}), startViewId: this.o.views.shownId, by };
    if (this.o.views.shownId === undefined && doc.views[0] !== undefined) this.o.views.showView(doc.views[0].id);
    this.cur = -1;
    this.o.views.refresh();
    const view = this.shownView();
    if (by === "key") {
      if (fromViewId === undefined) {
        const empty = this.places.findIndex((l) => "into" in l || ("container" in l && this.isEmptyContainer(l)));
        this.cur = Math.max(empty, 0);
      } else {
        const tree = view !== undefined ? treesOf(view)[this.o.views.size] : [];
        this.cur = landings(tree, componentId).after;
      }
      if (this.places.length === 0) this.cur = -1;
      this.o.views.refresh();
    }
    this.markTiles();
    this.focusHeld();
    const viewName = view?.name ?? "";
    this.say(MOVE.saidPickedUp(name, this.places.length, viewName) + (by === "key" && this.cur >= 0 ? ` ${MOVE.saidAt(this.whereNow())}` : ""));
  }

  private isEmptyContainer(l: { container: ColumnPath; before: number }): boolean {
    const view = this.shownView();
    if (view === undefined) return false;
    return l.container.length === 0 && treesOf(view)[this.o.views.size].length === 0;
  }

  /** The keys while a component is held: the arrows, Enter or Space to drop, Esc to put it back. */
  private heldKey(e: KeyboardEvent): void {
    if (this.held === undefined) return;
    if (e.key === "ArrowDown" || e.key === "ArrowRight") this.step(1);
    else if (e.key === "ArrowUp" || e.key === "ArrowLeft") this.step(-1);
    else if (e.key === "Enter" || e.key === " ") {
      if (this.cur >= 0) this.drop(this.cur);
    } else if (e.key === "Escape") this.putBack();
    else return;
    e.preventDefault();
    e.stopPropagation();
  }

  private step(d: 1 | -1): void {
    const doc = this.o.snapshot().doc;
    if (this.held === undefined || doc.views.length === 0) return;
    let n = this.cur + d;
    let guard = doc.views.length + 1;
    while ((n < 0 || n >= this.places.length) && guard-- > 0) {
      // Past the end of this view: on into the next, whose tab opens; from the last round to the first.
      const at = doc.views.findIndex((v) => v.id === this.o.views.shownId);
      const next = doc.views[(at + d + doc.views.length) % doc.views.length]!;
      this.cur = -1;
      this.o.views.showView(next.id);
      n = d > 0 ? 0 : this.places.length - 1;
    }
    if (n < 0 || n >= this.places.length) return;
    this.cur = n;
    this.o.views.refresh();
    this.focusHeld();
    this.say(MOVE.saidAt(this.whereNow()));
  }

  private drop(n: number): void {
    const held = this.held;
    const at = this.at();
    const landing = this.places[n];
    if (held === undefined || at === undefined || landing === undefined) return;
    const doc = this.o.snapshot().doc;
    const view = doc.views.find((v) => v.id === at.viewId)!;
    const words = MOVE.saidPut(held.name, this.where(doc, view, treesOf(view)[at.size], landing));
    const moving = pathOf(treesOf(view)[at.size], held.componentId) !== undefined;
    const next = moving && (held.fromViewId === undefined || held.fromViewId === at.viewId)
      ? moveWithin(doc, at, held.componentId, landing)
      : place(doc, at, held.componentId, landing, held.fromViewId);
    this.held = undefined;
    this.cur = -1;
    this.places = [];
    const result = this.o.changes.handIn(next);
    if (!result.accepted) {
      this.say(result.problems.map((p) => p.sentence).join(" "));
      this.o.views.refresh();
      this.markTiles();
      return;
    }
    this.o.changed();
    this.markTiles();
    this.o.root.querySelector<HTMLElement>(`#views .inst[data-c='${CSS.escape(held.componentId)}']`)?.focus();
    this.say(words);
  }

  private putBack(refocus = true): void {
    const held = this.held;
    if (held === undefined) return;
    this.held = undefined;
    this.cur = -1;
    this.places = [];
    if (held.startViewId !== undefined && held.startViewId !== this.o.views.shownId) this.o.views.showView(held.startViewId);
    else this.o.views.refresh();
    this.markTiles();
    if (refocus) this.focusHeldElement(held);
    this.say(MOVE.saidPutBack(held.name));
  }

  private focusHeld(): void {
    if (this.held !== undefined) this.focusHeldElement(this.held);
  }

  private focusHeldElement(held: Held): void {
    const inView = held.fromViewId !== undefined ? this.o.root.querySelector<HTMLElement>(`#views .inst[data-c='${CSS.escape(held.componentId)}']`) : null;
    const tile = this.o.root.querySelector<HTMLElement>(`#components .map-tile[data-component-id='${CSS.escape(held.componentId)}']`);
    const el = inView ?? (held.fromViewId === undefined ? tile : null);
    if (el !== null) {
      if (document.activeElement !== el) el.focus();
      return;
    }
    // Held from a view that is not shown: the lane keeps the focus.
    const lane = this.o.views.element;
    lane.tabIndex = -1;
    lane.focus();
  }

  /** The tiles' looks: the one held, and the one tapped with its Place button. */
  private markTiles(): void {
    for (const tile of this.o.root.querySelectorAll<HTMLElement>("#components .map-tile")) {
      const id = tile.dataset.componentId;
      const held = this.held !== undefined && this.held.fromViewId === undefined && this.held.componentId === id;
      tile.classList.toggle("held", held);
      if (held) tile.dataset.held = MOVE.pickedUp;
      else delete tile.dataset.held;
      const tapped = this.held === undefined && this.tapped?.inView === false && this.tapped.componentId === id;
      const button = tile.querySelector(":scope > .mv");
      if (tapped && button === null) tile.append(this.pickButton(MOVE.place, () => this.pickUp(id!, undefined, "tap")));
      if (!tapped) button?.remove();
    }
  }

  private showLine(): void {
    const held = this.held;
    if (held === undefined) {
      this.lineOff();
      return;
    }
    this.line.hidden = false;
    this.lineText.replaceChildren(element("b", undefined, held.name), document.createTextNode(` ${MOVE.pickedUp}. ${held.by === "key" ? MOVE.lineKeys : held.by === "tap" ? MOVE.lineTaps : MOVE.lineDrag}`));
  }

  private lineOff(): void {
    if (this.held === undefined) this.line.hidden = true;
  }

  // -------------------------------------------------------------------------
  // The lock band
  // -------------------------------------------------------------------------

  private placeBand(): void {
    const band = this.band;
    const wrap = this.lockWrap;
    if (band === undefined || wrap === undefined || this.lock === undefined) return;
    const buttons = [...wrap.querySelectorAll<HTMLElement>(".devtoggle button")];
    const a = buttons[this.lock.from]?.getBoundingClientRect();
    const b = buttons[this.lock.to]?.getBoundingClientRect();
    const w = wrap.getBoundingClientRect();
    if (a === undefined || b === undefined) return;
    band.style.insetInlineStart = `${a.left - w.left - 3}px`;
    band.style.inlineSize = `${b.right - a.left + 6}px`;
  }

  private moveEdge(which: "from" | "to", to: number): void {
    const lock = this.lock;
    if (lock === undefined) return;
    if (which === "from") lock.from = Math.max(0, Math.min(lock.to - 1, to));
    else lock.to = Math.min(SIZES.length - 1, Math.max(lock.from + 1, to));
    this.o.views.refresh();
  }

  private edgeKey(e: KeyboardEvent, which: "from" | "to", grip: HTMLElement): void {
    const lock = this.lock;
    if (lock === undefined) return;
    const picked = this.edge !== undefined && this.edge.which === which;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      if (picked) {
        this.edge = undefined;
        grip.removeAttribute("aria-pressed");
      } else {
        this.edge = { which, was: { ...lock } };
        grip.setAttribute("aria-pressed", "true");
      }
      return;
    }
    if (!picked) return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      this.lock = { ...this.edge!.was };
      this.edge = undefined;
      grip.removeAttribute("aria-pressed");
      this.o.views.refresh();
      grip.focus();
      this.say(LOCK.saidBand(SIZES.slice(this.lock.from, this.lock.to + 1)));
      return;
    }
    const d = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (d === 0) return;
    e.preventDefault();
    this.moveEdge(which, lock[which] + d);
    grip.focus();
    this.say(LOCK.saidBand(SIZES.slice(this.lock!.from, this.lock!.to + 1)));
  }

  private edgeDrag(e: PointerEvent, which: "from" | "to"): void {
    const wrap = this.lockWrap;
    if (wrap === undefined || this.lock === undefined) return;
    e.preventDefault();
    const buttons = [...wrap.querySelectorAll<HTMLElement>(".devtoggle button")];
    const move = (ev: PointerEvent): void => {
      const mids = buttons.map((b) => {
        const r = b.getBoundingClientRect();
        return r.left + r.width / 2;
      });
      const nearest = mids.reduce((best, m, i) => (Math.abs(m - ev.clientX) < Math.abs(mids[best]! - ev.clientX) ? i : best), 0);
      this.moveEdge(which, nearest);
    };
    const up = (): void => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  // -------------------------------------------------------------------------
  // Helpers
  // -------------------------------------------------------------------------

  /** Whether the map is in reach: no card, no form open. */
  private free(): boolean {
    return this.o.root.dataset.card === undefined && this.o.root.dataset.form === undefined;
  }

  private shownView(): View | undefined {
    return this.o.snapshot().doc.views.find((v) => v.id === this.o.views.shownId);
  }

  private at(): At | undefined {
    const viewId = this.o.views.shownId;
    if (viewId === undefined) return undefined;
    const size = this.o.views.size;
    return { viewId, size, locked: this.lockedWith(size) };
  }

  private hand(doc: WorkingAppSpec, then: () => void): void {
    const result = this.o.changes.handIn(doc);
    if (!result.accepted) {
      this.say(result.problems.map((p) => p.sentence).join(" "));
      return;
    }
    this.o.changed();
    then();
  }

  private focusFirst(selector: string): void {
    this.o.root.querySelector<HTMLElement>(selector)?.focus();
  }

  private whereNow(): string {
    const view = this.shownView();
    const landing = this.places[this.cur];
    if (view === undefined || landing === undefined) return "";
    return this.where(this.o.snapshot().doc, view, treesOf(view)[this.o.views.size], landing);
  }

  /** A landing place in words (ui-29's `where`). */
  private where(doc: WorkingAppSpec, view: View, tree: LayoutTree, landing: Landing): string {
    const name = (id: string | undefined): string => doc.components.find((c) => c.id === id)?.name ?? id ?? "";
    const rowsAt = (path: ColumnPath): readonly LayoutRow[] => {
      let rows: readonly LayoutRow[] = tree;
      for (const [r, c] of path) rows = rows[r]?.[c]?.rows ?? [];
      return rows;
    };
    if ("into" in landing) return WHERE.emptySlot(view.name);
    if ("beside" in landing) {
      let rows: readonly LayoutRow[] = tree;
      let id: string | undefined;
      for (const [r, c] of landing.beside) {
        const col = rows[r]?.[c];
        id = col?.componentId;
        rows = col?.rows ?? [];
      }
      return landing.side === "above" ? WHERE.above(name(id), view.name) : WHERE.below(name(id), view.name);
    }
    const rows = rowsAt(landing.container);
    if (landing.before < rows.length) {
      const first = componentsIn([rows[landing.before]!])[0];
      if (first !== undefined) return WHERE.above(name(first), view.name);
    }
    const all = componentsIn([...rows]);
    const last = all[all.length - 1];
    return last === undefined ? WHERE.emptySlot(view.name) : WHERE.below(name(last), view.name);
  }

  private say(text: string): void {
    // Set at once, not from a timer: the same words twice are read out once, which a
    // repeated step never needs.
    this.said.textContent = text;
  }
}
