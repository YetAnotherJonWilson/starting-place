/**
 * Deleting an item (`builder/ui-spec.md` § 1 item 18, in appspec-design; drawn in
 * `mockups/ui-04-layout-d.html`, the × and `askDelete`): in the paused dialog and the manual
 * workflow, a small × on each answer and requirement card, data type card and component tile,
 * shown on hover or focus and always on a screen without hover, and on the page tab shown.
 * The first answer has none. The × asks inline before anything goes, Remove / Keep, naming
 * what the deletion takes with it and what it leaves incomplete, from the engine's trial run
 * (`previewRemove`); Remove hands the deletion to the engine's door.
 *
 * The confirm sits in flow under the item (ui-04 puts it so in the left box and the data
 * boxes; here the tile and the page do the same, chosen), and Keep has the focus, so a stray
 * Enter removes nothing.
 */

import type { ChangeContext } from "./changing";
import { element, newId } from "./controls/dom";
import { DELETE } from "./forms/words";
import { nameOfItem } from "./map/trace-graph";
import { itemElement, mapItems, type MapItem } from "./selection";

/** The words of the confirm, from the engine's trial run of the deletion. */
export function confirmWords(
  doc: Parameters<typeof nameOfItem>[0],
  item: MapItem,
  preview: { removed: { kind: string; id: string }[]; incomplete: { name: string; soon: string }[] },
): { ask: string; line: string } {
  const takenRequirements = preview.removed.filter((r) => r.kind === "requirement" && !(item.kind === "requirement" && r.id === item.id));
  const ask =
    item.kind === "answer" && takenRequirements.length > 0
      ? DELETE.askWithRequirements(takenRequirements.map((r) => nameOfItem(doc, { kind: "requirement", id: r.id })))
      : DELETE.ask(item.kind, nameOfItem(doc, item));
  const phrases = [...new Set(preview.incomplete.map((r) => `“${r.name}” ${r.soon}`))];
  return { ask, line: phrases.length > 0 ? DELETE.marked(phrases) : DELETE.nothing };
}

export class DeleteControls {
  private viewX: HTMLButtonElement | undefined;
  private open: { item: MapItem; box: HTMLElement; from: HTMLElement } | undefined;

  constructor(private readonly ctx: ChangeContext) {}

  /** Puts a × on every item that takes one, as the page is now drawn. */
  decorate(): void {
    const first = this.ctx.snapshot().doc.answers[0]?.id;
    for (const { item, el } of mapItems(this.ctx.root)) {
      if (item.kind === "view") continue;
      const has = el.querySelector<HTMLButtonElement>(":scope > .del-x");
      if (item.kind === "answer" && item.id === first) {
        has?.remove();
        continue;
      }
      if (has !== null) continue;
      const x = this.button(item.kind);
      x.addEventListener("click", (event) => {
        event.stopPropagation();
        this.ask(item, x);
      });
      el.append(x);
    }
    this.decorateView();
  }

  /** Keeps the view's × at the corner of the tab shown. */
  place(): void {
    const x = this.viewX;
    const tab = this.ctx.root.querySelector<HTMLElement>("#views .view-tabs [role='tab'][aria-selected='true']");
    if (x === undefined) return;
    x.hidden = tab === null;
    if (tab === null) return;
    const bar = x.parentElement!.getBoundingClientRect();
    const t = tab.getBoundingClientRect();
    x.style.setProperty("inset-inline-start", `${t.right - bar.left}px`);
    x.style.setProperty("inset-block-start", `${t.top - bar.top}px`);
  }

  /** The confirm is open. */
  get asking(): boolean {
    return this.open !== undefined;
  }

  /** Takes the confirm away, as Keep does, with the focus back on the × it came from. */
  keep(): void {
    const open = this.open;
    if (open === undefined) return;
    this.open = undefined;
    // The × shows only while its item has the focus: it takes the focus before the confirm goes.
    if (open.from.isConnected) open.from.focus();
    open.box.remove();
  }

  private decorateView(): void {
    const bar = this.ctx.root.querySelector<HTMLElement>("#views .viewbar");
    if (bar === null) return;
    if (this.viewX === undefined || !bar.contains(this.viewX)) {
      const x = this.button("view");
      x.classList.add("is-view");
      x.addEventListener("click", () => {
        const tab = this.ctx.root.querySelector<HTMLElement>("#views .view-tabs [role='tab'][aria-selected='true']");
        if (tab?.dataset.id !== undefined) this.ask({ kind: "view", id: tab.dataset.id }, x);
      });
      bar.querySelector(".view-tabs")!.after(x);
      this.viewX = x;
    }
    this.place();
  }

  private button(kind: MapItem["kind"]): HTMLButtonElement {
    const x = element("button", "del-x", "×");
    x.type = "button";
    x.title = DELETE.title(kind);
    x.setAttribute("aria-label", DELETE.title(kind));
    return x;
  }

  /** The inline confirm, under the item. */
  private ask(item: MapItem, from: HTMLElement): void {
    this.keep();
    const result = this.ctx.changes.previewRemove(item);
    const doc = this.ctx.snapshot().doc;
    const box = element("div", "del-confirm");
    box.setAttribute("role", "group");
    const head = element("p", "del-confirm-ask");
    head.id = newId("del-ask");
    box.setAttribute("aria-labelledby", head.id);
    box.append(head);
    const line = element("p", "del-confirm-line");
    head.after(line);
    if ("problems" in result) {
      head.textContent = DELETE.ask(item.kind, nameOfItem(doc, item));
      line.textContent = result.problems.map((p) => p.sentence).join(" ");
    } else {
      const words = confirmWords(doc, item, result.preview);
      head.textContent = words.ask;
      line.textContent = words.line;
      line.id = newId("del-line");
      box.setAttribute("aria-describedby", line.id);
    }
    const buttons = element("div", "del-confirm-buttons");
    const remove = element("button", "button warn", DELETE.remove);
    remove.type = "button";
    remove.disabled = "problems" in result;
    const keep = element("button", "button", DELETE.keep);
    keep.type = "button";
    buttons.append(remove, keep);
    box.append(buttons);
    box.addEventListener("click", (event) => event.stopPropagation());
    box.addEventListener("keydown", (event) => {
      event.stopPropagation();
      if (event.key === "Escape") {
        event.preventDefault();
        this.keep();
      }
    });
    keep.addEventListener("click", () => this.keep());
    remove.addEventListener("click", () => this.remove(item, line));
    if (item.kind === "view") this.ctx.root.querySelector("#views .viewbar")!.after(box);
    else itemElement(this.ctx.root, item)!.append(box);
    this.open = { item, box, from };
    keep.focus();
  }

  private remove(item: MapItem, line: HTMLElement): void {
    // The item to move to once this one is gone: the next in its list, or the one before.
    const all = mapItems(this.ctx.root).filter((m) => m.item.kind === item.kind);
    const at = all.findIndex((m) => m.item.id === item.id);
    const then = all[at + 1]?.item ?? all[at - 1]?.item;
    const result = this.ctx.changes.remove(item);
    if (!result.accepted) {
      line.textContent = result.problems.map((p) => p.sentence).join(" ");
      return;
    }
    this.open?.box.remove();
    this.open = undefined;
    this.ctx.changed(then, item.kind);
  }
}
