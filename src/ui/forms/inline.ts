/**
 * The inline forms (`builder/ui-spec.md` § 1 item 17, in appspec-design; experiment-log entry
 * 16): a selected answer or requirement is changed in place in the left box, its words in a
 * box and, for a requirement, its kind; a selected component or page is renamed in place, and
 * a component's look is changed by opening its realization card again (`./look.ts`). No
 * drawing gives these forms; they take the add forms' plain shape from `mockups/ui-04-layout-d.html`
 * (a box and a button) with Save and Cancel, as the data type's form has.
 *
 * Save hands the changed document in through the engine's door; a refusal's sentences show
 * under the box and the form stays open. Esc and Cancel close it with nothing changed.
 */

import type { WorkingAppSpec } from "../../templates";
import type { RequirementType } from "../../types/appspec";
import type { ChangeContext } from "../changing";
import { element, newId } from "../controls/dom";
import { itemElement, type MapItem } from "../selection";
import { INLINE, REQUIREMENT_KINDS } from "./words";

const DATA_KINDS: ReadonlySet<RequirementType> = new Set(["do-data", "read"]);

/** The document with one item changed: an answer's or requirement's words, a requirement's kind, a name. */
export function changedDocument(doc: WorkingAppSpec, item: MapItem, text: string, kind?: RequirementType): WorkingAppSpec {
  const next = JSON.parse(JSON.stringify(doc)) as WorkingAppSpec;
  const words = text.trim();
  if (item.kind === "answer") {
    const a = next.answers.find((x) => x.id === item.id);
    if (a !== undefined) a.text = words;
  } else if (item.kind === "requirement") {
    const r = next.requirements.find((x) => x.id === item.id);
    if (r !== undefined) {
      r.description = words;
      if (kind !== undefined && kind !== r.type) {
        r.type = kind;
        // Only a kind that keeps saved information carries data (`Requirement.dataTypeIds`).
        if (!DATA_KINDS.has(kind)) {
          delete r.dataTypeIds;
          delete r.readIds;
        }
      }
    }
  } else if (item.kind === "component") {
    const c = next.components.find((x) => x.id === item.id);
    if (c !== undefined) c.name = words;
  } else if (item.kind === "view") {
    const v = next.views.find((x) => x.id === item.id);
    if (v !== undefined) v.name = words;
  }
  return next;
}

/** The buttons under a selected item, and the form one of them opens. */
export class InlineForms {
  private editing: { item: MapItem; holder: HTMLElement } | undefined;

  constructor(
    private readonly ctx: ChangeContext,
    private readonly changeLook: (componentId: string, from: HTMLElement) => void,
  ) {}

  get open(): boolean {
    return this.editing !== undefined;
  }

  /** Draws the selected item's buttons, and takes away any other item's. */
  decorate(): void {
    const selected = this.ctx.selection.selected;
    if (this.editing !== undefined && (selected === undefined || selected.id !== this.editing.item.id || !this.editing.holder.isConnected)) {
      this.close(false);
    }
    for (const row of this.ctx.root.querySelectorAll<HTMLElement>(".item-actions")) {
      if (selected === undefined || row.dataset.for !== `${selected.kind}:${selected.id}`) row.remove();
    }
    if (selected === undefined || selected.kind === "dataType" || this.editing !== undefined) return;
    const holder = this.holderOf(selected);
    const key = `${selected.kind}:${selected.id}`;
    if (holder === undefined || [...this.ctx.root.querySelectorAll<HTMLElement>(".item-actions")].some((r) => r.dataset.for === key)) return;
    const row = element("div", "item-actions");
    row.dataset.for = key;
    const button = (label: string, act: (b: HTMLButtonElement) => void): void => {
      const b = element("button", "button", label);
      b.type = "button";
      b.addEventListener("click", (event) => {
        event.stopPropagation();
        act(b);
      });
      row.append(b);
    };
    if (selected.kind === "answer" || selected.kind === "requirement") button(INLINE.change, () => this.edit(selected));
    else {
      button(INLINE.rename, () => this.edit(selected));
      if (selected.kind === "component") button(INLINE.changeLook, (b) => this.changeLook(selected.id, b));
    }
    row.addEventListener("keydown", (event) => event.stopPropagation());
    if (selected.kind === "view") holder.after(row);
    else holder.append(row);
  }

  /** Closes the open form; `refocus` puts the focus back on its item. */
  close(refocus = true): void {
    const open = this.editing;
    if (open === undefined) return;
    this.editing = undefined;
    open.holder.querySelector(":scope > .inline-form")?.remove();
    this.ctx.root.querySelector("#views > .inline-form")?.remove();
    open.holder.classList.remove("is-editing");
    if (refocus) itemElement(this.ctx.root, open.item)?.focus();
  }

  /** Where an item's buttons and form go: inside its card or tile, or after a page's tab bar. */
  private holderOf(item: MapItem): HTMLElement | undefined {
    if (item.kind === "view") return this.ctx.root.querySelector<HTMLElement>("#views .viewbar") ?? undefined;
    return itemElement(this.ctx.root, item);
  }

  private edit(item: MapItem): void {
    const holder = this.holderOf(item);
    if (holder === undefined) return;
    const doc = this.ctx.snapshot().doc;
    const form = element("form", "inline-form");
    form.noValidate = true;
    const id = newId("inline");
    let box: HTMLTextAreaElement | HTMLInputElement;
    let select: HTMLSelectElement | undefined;
    if (item.kind === "answer" || item.kind === "requirement") {
      const label = element("label", "inline-label", item.kind === "answer" ? INLINE.answer : INLINE.requirement);
      label.htmlFor = id;
      box = element("textarea", "inline-box");
      box.rows = 2;
      box.value =
        item.kind === "answer" ? (doc.answers.find((a) => a.id === item.id)?.text ?? "") : (doc.requirements.find((r) => r.id === item.id)?.description ?? "");
      form.append(label, box);
      if (item.kind === "requirement") {
        const kindId = newId("inline-kind");
        const kindLabel = element("label", "inline-label", INLINE.kind);
        kindLabel.htmlFor = kindId;
        select = element("select", "inline-select");
        select.id = kindId;
        const now = doc.requirements.find((r) => r.id === item.id)?.type;
        for (const k of REQUIREMENT_KINDS) {
          const option = element("option", undefined, k.label);
          option.value = k.value;
          option.selected = k.value === now;
          select.append(option);
        }
        form.append(kindLabel, select);
      }
    } else {
      const label = element("label", "inline-label", INLINE.name);
      label.htmlFor = id;
      box = element("input", "inline-box");
      box.type = "text";
      box.value = item.kind === "component" ? (doc.components.find((c) => c.id === item.id)?.name ?? "") : (doc.views.find((v) => v.id === item.id)?.name ?? "");
      form.append(label, box);
    }
    box.id = id;
    const fail = element("p", "inline-fail");
    fail.id = newId("inline-fail");
    fail.hidden = true;
    fail.setAttribute("aria-live", "polite");
    box.setAttribute("aria-describedby", fail.id);
    const buttons = element("div", "inline-buttons");
    const save = element("button", "button primary", INLINE.save);
    save.type = "submit";
    const cancel = element("button", "button", INLINE.cancel);
    cancel.type = "button";
    buttons.append(save, cancel);
    form.append(fail, buttons);
    const update = (): void => {
      save.disabled = box.value.trim() === "";
    };
    box.addEventListener("input", update);
    update();
    cancel.addEventListener("click", () => this.close());
    form.addEventListener("click", (event) => event.stopPropagation());
    form.addEventListener("keydown", (event) => {
      event.stopPropagation();
      if (event.key === "Escape") {
        event.preventDefault();
        this.close();
      } else if (event.key === "Enter" && box instanceof HTMLTextAreaElement && event.target === box && !event.shiftKey) {
        // A sentence has no line breaks: Enter saves, as in the box of a card.
        event.preventDefault();
        form.requestSubmit();
      }
    });
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (save.disabled) return;
      const next = changedDocument(this.ctx.snapshot().doc, item, box.value, select?.value as RequirementType | undefined);
      const result = this.ctx.changes.handIn(next);
      if (!result.accepted) {
        fail.textContent = result.problems.map((p) => p.sentence).join(" ");
        fail.hidden = false;
        box.focus();
        return;
      }
      this.close(false);
      this.ctx.changed(item);
    });
    holder.querySelector(":scope > .item-actions")?.remove();
    this.ctx.root.querySelector("#views > .item-actions")?.remove();
    if (item.kind === "view") holder.after(form);
    else holder.append(form);
    holder.classList.add("is-editing");
    this.editing = { item, holder };
    box.focus();
    box.select();
  }
}
