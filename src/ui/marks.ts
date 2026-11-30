/**
 * The incomplete marks a deletion leaves, and their hover text (`builder/ui-spec.md` § 1
 * item 18, in appspec-design; drawn in `mockups/ui-04-layout-d.html`, `dangle`): whatever
 * pointed at a deleted item carries the mark, a dot and a border in the warning color, and
 * its hover text says what is missing and the fix: "Incomplete", then the record's sentence,
 * then its fix line, all from the engine's incomplete list. The hover text also shows on
 * focus and is read out with the item (§ 4 item 4 point 2).
 *
 * Every record of the one incomplete list is marked (§ 1 item 4), not only the cases a deletion
 * makes (`MARKED`, all of them). A read or a method is marked on the card of the data type it
 * reads or takes; a page on its tab, whose note is its title, so the tab's name stays the page's
 * name; a record about the app as a whole has no item to mark.
 */

import type { EngineSnapshot } from "../engine/engine";
import type { Incomplete, IncompleteCase } from "../engine/door";
import { returnedTypeIds } from "../templates";
import { MARK_HEADING } from "./forms/words";
import { itemElement, type MapKind } from "./selection";
import { element, newId } from "./controls/dom";

/** The cases marked: every case of the incomplete list. */
export const MARKED: ReadonlySet<IncompleteCase> = new Set<IncompleteCase>([
  "no-name",
  "no-kind",
  "no-cardinality",
  "no-identity",
  "no-realization",
  "no-choices",
  "no-sub-fields",
  "no-input-chosen",
  "open-not-accepted",
  "no-data",
  "no-fields",
  "no-review",
  "no-checklist-roles",
  "empty-page",
  "no-answers",
  "not-built",
  "not-placed",
  "not-reached",
  "unused-type",
  "type-gone",
  "read-gone",
  "requirement-gone",
  "slot-gone",
  "page-gone",
  "not-a-requirement",
  "reference-gone",
  "field-gone",
]);

const MAP_KINDS: ReadonlySet<string> = new Set<MapKind>(["answer", "requirement", "dataType", "component", "view"]);

/**
 * The map item a record is marked on: the item itself, or for a read or a method the data type
 * it reads or takes. `undefined` for the app as a whole.
 */
export function markedItem(doc: EngineSnapshot["doc"], item: Incomplete["item"]): { kind: MapKind; id: string } | undefined {
  if (item.id === undefined) return undefined;
  if (MAP_KINDS.has(item.kind)) return { kind: item.kind as MapKind, id: item.id };
  const typeId =
    item.kind === "read"
      ? returnedTypeIds((doc.reads ?? []).find((r) => r.id === item.id)?.returns)[0]
      : item.kind === "method"
        ? (doc.methods ?? []).find((m) => m.id === item.id)?.input.dataTypeId
        : undefined;
  return typeId === undefined ? undefined : { kind: "dataType", id: typeId };
}

/** Draws the marks of the records given on the items they are about; takes the others away. */
export function drawMarks(root: HTMLElement, records: readonly Incomplete[], doc: EngineSnapshot["doc"]): void {
  const byItem = new Map<HTMLElement, Incomplete[]>();
  for (const r of records) {
    const item = MARKED.has(r.case) ? markedItem(doc, r.item) : undefined;
    const el = item === undefined ? undefined : itemElement(root, item);
    if (el === undefined) continue;
    byItem.set(el, [...(byItem.get(el) ?? []), r]);
  }
  for (const el of root.querySelectorAll<HTMLElement>(".is-dangling")) {
    if (byItem.has(el)) continue;
    el.classList.remove("is-dangling");
    el.querySelector(":scope > .mark-dot")?.remove();
    if (el.dataset.markTitle !== undefined) {
      el.removeAttribute("title");
      delete el.dataset.markTitle;
    }
    const tip = el.querySelector<HTMLElement>(":scope > .mark-tip");
    if (tip !== null) {
      unlink(el, tip.id);
      tip.remove();
    }
  }
  for (const [el, list] of byItem) {
    if (!el.classList.contains("is-dangling")) el.classList.add("is-dangling");
    if (el.querySelector(":scope > .mark-dot") === null) {
      const dot = element("span", "mark-dot");
      dot.setAttribute("aria-hidden", "true");
      el.append(dot);
    }
    if (el.getAttribute("role") === "tab") {
      // A tab's name is its page's name: its note is its title, and no note inside it.
      const title = [MARK_HEADING, ...list.flatMap((r) => [r.sentence, r.fix])].join("\n");
      if (el.title !== title) {
        el.title = title;
        el.dataset.markTitle = "";
      }
      continue;
    }
    let tip = el.querySelector<HTMLElement>(":scope > .mark-tip");
    if (tip === null) {
      tip = element("span", "mark-tip");
      tip.id = newId("mark-tip");
      tip.setAttribute("role", "tooltip");
      el.append(tip);
      link(el, tip.id);
    }
    const said = list.map((r) => `${r.sentence}\u0000${r.fix}`).join("\u0001");
    if (tip.dataset.said === said) continue;
    tip.dataset.said = said;
    tip.replaceChildren(element("b", undefined, MARK_HEADING));
    for (const r of list) tip.append(element("span", "mark-tip-sentence", r.sentence), element("span", "mark-tip-fix", r.fix));
  }
}

/** Adds an id to the element's descriptions, dropping any whose element is gone (a redrawn tile). */
export function link(el: HTMLElement, id: string): void {
  const ids = (el.getAttribute("aria-describedby") ?? "").split(" ").filter((x) => x !== "" && document.getElementById(x) !== null);
  if (!ids.includes(id)) el.setAttribute("aria-describedby", [...ids, id].join(" "));
}

function unlink(el: HTMLElement, id: string): void {
  const ids = (el.getAttribute("aria-describedby") ?? "").split(" ").filter((x) => x !== "" && x !== id);
  if (ids.length > 0) el.setAttribute("aria-describedby", ids.join(" "));
  else el.removeAttribute("aria-describedby");
}
