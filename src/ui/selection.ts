/**
 * Selecting an item on the map (`builder/ui-spec.md` § 1 items 14 and 17, § 4 item 4, in
 * appspec-design; drawn in `mockups/ui-04-layout-d.html`, the paused knob): in the paused
 * dialog and the manual workflow, a click or Enter on an answer, a requirement, a data type, a
 * component or a page selects it; the items it came from and that came from it are lit, and
 * the thin trace lines join them (`./map/traces.ts`). Esc, or a click on no item, clears it.
 *
 * Each item is a keyboard stop. Others build on this module: the inline forms and the × read
 * the selection, and the manual workflow's moves (a later task) can call `select` and `clear`
 * and listen with `onChange`. Nothing here changes the document.
 */

import { itemKey, type MapItem, type MapKind } from "./map/trace-graph";

export type { MapItem, MapKind } from "./map/trace-graph";

/** Where each kind of item sits on the page, and the attribute holding its id. */
const PLACES: { kind: MapKind; selector: string; id: string }[] = [
  { kind: "answer", selector: "#answers-list > li[data-id]", id: "id" },
  { kind: "requirement", selector: "#requirements-list > li[data-id]", id: "id" },
  { kind: "dataType", selector: "#data .map-type[data-type-id]", id: "typeId" },
  { kind: "component", selector: "#components .map-tile[data-component-id]", id: "componentId" },
  { kind: "view", selector: "#views .view-tabs [role='tab'][data-id]", id: "id" },
];

/** Every item drawn on the page, with its element. */
export function mapItems(root: ParentNode): { item: MapItem; el: HTMLElement }[] {
  return PLACES.flatMap(({ kind, selector, id }) =>
    [...root.querySelectorAll<HTMLElement>(selector)].map((el) => ({ item: { kind, id: el.dataset[id]! }, el })),
  );
}

/** The element an item is drawn as, if it is on the page. */
export function itemElement(root: ParentNode, item: MapItem): HTMLElement | undefined {
  const place = PLACES.find((p) => p.kind === item.kind)!;
  const attr = place.id.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
  return root.querySelector<HTMLElement>(place.selector.replace(/\[data-[a-z-]+\]$/, `[data-${attr}="${CSS.escape(item.id)}"]`)) ?? undefined;
}

/** The item an element stands for, the element itself or one it sits inside. */
export function itemAt(root: ParentNode, target: EventTarget | null): { item: MapItem; el: HTMLElement } | undefined {
  if (!(target instanceof Element)) return undefined;
  return mapItems(root).find(({ el }) => el === target || el.contains(target));
}

type Listener = (selected: MapItem | undefined) => void;

/** The one selected item of the map, and the classes that show it. */
export class Selection {
  private current: MapItem | undefined;
  private readonly listeners: Listener[] = [];

  constructor(private readonly root: HTMLElement) {}

  get selected(): MapItem | undefined {
    return this.current;
  }

  is(item: MapItem): boolean {
    return this.current !== undefined && itemKey(this.current) === itemKey(item);
  }

  select(item: MapItem): void {
    if (this.is(item)) return;
    this.current = item;
    this.changed();
  }

  clear(): void {
    if (this.current === undefined) return;
    this.current = undefined;
    this.changed();
  }

  /** Called with the selected item, or `undefined`, whenever the selection changes. */
  onChange(listener: Listener): void {
    this.listeners.push(listener);
  }

  /**
   * Shows the selection on the page as it is now drawn: the selected item marked (and said,
   * with `aria-current`), the items traced from it lit. An item no longer drawn clears it.
   */
  show(lit: readonly MapItem[]): void {
    const keys = new Set(lit.map(itemKey));
    let found = false;
    for (const { item, el } of mapItems(this.root)) {
      const on = this.is(item);
      found ||= on;
      el.classList.toggle("is-selected", on);
      el.classList.toggle("is-lit", keys.has(itemKey(item)));
      if (on) el.setAttribute("aria-current", "true");
      else el.removeAttribute("aria-current");
    }
    if (!found && this.current !== undefined) this.clear();
  }

  private changed(): void {
    for (const listener of this.listeners) listener(this.current);
  }
}
