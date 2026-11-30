/**
 * The data type's form (`builder/ui-spec.md` § 1 items 17 and 18, in appspec-design; drawn
 * in `mockups/ui-30-data-type-form.html`, ruled as drawn 2026-11-23): a click on a data type's
 * card in the paused dialog or the manual workflow opens it as a panel beside the card with
 * an arrow on the card, in the dialog card's frame, 480px wide; everything else is dimmed and
 * cannot be clicked until it closes. Nothing changes in the app until Save; Cancel, Esc and
 * the × in the corner close it and drop what was not saved, without asking.
 *
 * At Save the builder asks the engine first what the changed type would leave incomplete
 * (`previewHandIn`): a list sorted by, filtered by or started from a removed field takes the
 * bottom row's place with "Save anyway" and "Go back". Delete, in the bottom row, asks with
 * the inline confirm in the bottom row's place. The draft and its rules are
 * `./data-type-draft.ts`; the Private switch is left off (experiment-log entry 16).
 */

import type { WorkingAppSpec } from "../../templates";
import { holdFocus } from "../card";
import type { ChangeContext } from "../changing";
import { element, newId } from "../controls/dom";
import { confirmWords } from "../delete";
import { itemElement } from "../selection";
import {
  FORM_KINDS,
  checkDraft,
  documentWith,
  draftOf,
  newField,
  renamesOf,
  setKind,
  setTogether,
  type FieldDraft,
  type FormKind,
  type TypeDraft,
} from "./data-type-draft";
import { DELETE, TYPE_FORM } from "./words";

/** The kind of a published type's field, in words, for its locked row. */
const FIELD_KIND_WORDS: Record<string, string> = {
  text: "text",
  number: "number",
  "yes-no": "yes or no",
  date: "date",
  enum: "one of a fixed set of values",
  blob: "a file or picture",
  "object-list": "a list of smaller records",
  "external-id": "a reference to an outside catalog",
  reference: "a reference to another data type",
  "list-of-reference": "a list of references to another data type",
};

type Bottom = { kind: "buttons" } | { kind: "delete" } | { kind: "warn"; sentences: string[] };

export class DataTypeForm {
  private readonly panel: HTMLElement;
  private readonly body: HTMLElement;
  private readonly arrow: HTMLElement;
  private draft: TypeDraft | undefined;
  private bottom: Bottom = { kind: "buttons" };
  private failure: string | undefined;

  constructor(
    private readonly ctx: ChangeContext,
    private readonly behind: readonly HTMLElement[],
  ) {
    this.panel = element("div", "type-form");
    this.panel.setAttribute("role", "dialog");
    this.panel.setAttribute("aria-modal", "true");
    this.panel.tabIndex = -1;
    this.panel.hidden = true;
    this.arrow = element("div", "card-arrow");
    this.body = element("div", "type-form-body");
    this.panel.append(this.arrow, this.body);
    ctx.root.append(this.panel);
    holdFocus(this.panel);
    this.panel.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        this.close();
      }
    });
    window.addEventListener("resize", () => this.place());
  }

  get open(): boolean {
    return this.draft !== undefined;
  }

  /** Opens the form on a data type. */
  start(typeId: string): void {
    const doc = this.ctx.snapshot().doc;
    const type = (doc.dataTypes ?? []).find((t) => t.id === typeId);
    if (type === undefined) return;
    this.draft = draftOf(doc, type);
    this.bottom = { kind: "buttons" };
    this.failure = undefined;
    this.ctx.root.dataset.form = "";
    for (const el of this.behind) el.inert = true;
    itemElement(this.ctx.root, { kind: "dataType", id: typeId })?.classList.add("is-editing");
    this.panel.hidden = false;
    this.render();
    this.place();
    this.body.querySelector<HTMLElement>("[data-focus='name']")?.focus();
  }

  /** Closes the form, dropping what was not saved. */
  close(): void {
    const draft = this.draft;
    if (draft === undefined) return;
    this.draft = undefined;
    this.panel.hidden = true;
    this.body.replaceChildren();
    delete this.ctx.root.dataset.form;
    for (const el of this.behind) el.inert = false;
    const card = itemElement(this.ctx.root, { kind: "dataType", id: draft.id });
    card?.classList.remove("is-editing");
    card?.focus();
  }

  // -------------------------------------------------------------------------
  // Drawing
  // -------------------------------------------------------------------------

  /** Draws the form from the draft, the focus kept on the control that had it. */
  private render(): void {
    const draft = this.draft!;
    const focused = (document.activeElement as HTMLElement | null)?.dataset?.focus;
    this.body.replaceChildren();
    const top = element("div", "type-form-top");
    const cap = element("p", "type-form-cap", TYPE_FORM.top);
    cap.id = newId("type-form-cap");
    this.panel.setAttribute("aria-labelledby", cap.id);
    const x = this.button("del-x is-close", "×", () => this.close());
    x.title = TYPE_FORM.close;
    x.setAttribute("aria-label", TYPE_FORM.close);
    x.dataset.focus = "close";
    top.append(cap, x);
    this.body.append(top);

    // The name.
    const nameSec = element("div", "type-form-sec is-first");
    const nameId = newId("type-name");
    const nameLabel = element("label", "type-form-lab", TYPE_FORM.name);
    nameLabel.htmlFor = nameId;
    const name = element("input", "type-form-name");
    name.type = "text";
    name.id = nameId;
    name.value = draft.name;
    name.dataset.focus = "name";
    name.dataset.check = "name";
    name.addEventListener("input", () => {
      draft.name = name.value;
      this.check();
    });
    const nameErr = element("p", "type-form-err");
    nameErr.id = newId("type-name-err");
    nameErr.dataset.err = "name";
    name.setAttribute("aria-describedby", nameErr.id);
    nameSec.append(nameLabel, name, nameErr);
    if (draft.adopted && draft.nsid !== undefined) {
      const pub = element("p", "type-form-pub", `${TYPE_FORM.publishedAs} `);
      pub.append(element("code", undefined, draft.nsid));
      nameSec.append(pub);
    }
    this.body.append(nameSec);

    if (draft.adopted) this.renderAdopted(draft);
    else this.renderOwn(draft);

    if (this.failure !== undefined) {
      const fail = element("p", "type-form-fail", this.failure);
      fail.setAttribute("role", "alert");
      this.body.append(fail);
    }
    this.body.append(this.renderBottom(draft));
    this.check();
    if (focused !== undefined) this.body.querySelector<HTMLElement>(`[data-focus="${CSS.escape(focused)}"]`)?.focus();
  }

  private renderAdopted(draft: TypeDraft): void {
    const doc = this.ctx.snapshot().doc;
    const type = (doc.dataTypes ?? []).find((t) => t.id === draft.id)!;
    const sec = element("div", "type-form-sec");
    sec.append(element("p", "type-form-lab", TYPE_FORM.fields), element("p", "type-form-hint", TYPE_FORM.setByDefinition));
    const rows = element("ul", "type-form-fixed");
    for (const f of type.fields) {
      const row = element("li", "type-form-row is-fixed");
      row.append(
        element("span", "type-form-fn", f.name),
        element("span", "type-form-fk", FIELD_KIND_WORDS[f.type] ?? TYPE_FORM.filledIn),
        element("span", "type-form-fr", f.required ? TYPE_FORM.required : TYPE_FORM.optional),
      );
      rows.append(row);
    }
    sec.append(rows);
    this.body.append(sec);
    const keeps = element("div", "type-form-sec");
    const line = element("p", "type-form-line");
    line.append(element("span", "type-form-k", TYPE_FORM.keeps), element("span", "type-form-v", draft.cardinality === "singleton" ? TYPE_FORM.onePerPerson : TYPE_FORM.severalPerPerson));
    keeps.append(line);
    this.body.append(keeps);
  }

  private renderOwn(draft: TypeDraft): void {
    // Several or one.
    const keeps = element("div", "type-form-sec");
    keeps.append(
      this.segment(TYPE_FORM.keeps, "keeps", draft.cardinality, [
        ["collection", TYPE_FORM.several],
        ["singleton", TYPE_FORM.justOne],
      ], (v) => {
        draft.cardinality = v as "collection" | "singleton";
      }),
    );
    this.body.append(keeps);

    // The fields.
    const fields = element("div", "type-form-sec");
    const lab = element("p", "type-form-lab", TYPE_FORM.fields);
    lab.id = newId("type-fields");
    const rows = element("div", "type-form-rows");
    rows.setAttribute("role", "group");
    rows.setAttribute("aria-labelledby", lab.id);
    for (const f of draft.fields) rows.append(this.fieldRow(draft, f, draft.fields, false));
    const add = this.button("type-form-add", TYPE_FORM.addField, () => {
      const f = newField(draft);
      draft.fields.push(f);
      this.render();
      this.focus(`${f.key}.name`);
    });
    add.dataset.focus = "add-field";
    fields.append(lab, rows, add);
    this.body.append(fields);

    // Working together, only when the app reads the type from other people's repos.
    if (draft.together) {
      const sec = element("div", "type-form-sec");
      sec.append(
        this.segment(TYPE_FORM.together, "together", draft.mergeIdentity, [
          ["system-id", TYPE_FORM.sameOnes],
          ["per-record", TYPE_FORM.eachOwn],
        ], (v) => setTogether(draft, v as "system-id" | "per-record")),
        element("p", "type-form-hint is-under", TYPE_FORM.togetherHint(draft.name, draft.mergeIdentity)),
      );
      this.body.append(sec);
    }
  }

  /** Two options side by side, one chosen; unset, in the warning color with "not chosen yet". */
  private segment(label: string, key: string, value: string | undefined, options: [string, string][], set: (v: string) => void): HTMLElement {
    const line = element("div", "type-form-line");
    const k = element("span", "type-form-k", label);
    k.id = newId("type-form-k");
    const seg = element("span", value === undefined ? "type-form-seg is-unset" : "type-form-seg");
    seg.setAttribute("role", "group");
    seg.setAttribute("aria-labelledby", k.id);
    for (const [v, words] of options) {
      const b = this.button(v === value ? "is-on" : "", words, () => {
        set(v);
        this.render();
      });
      b.setAttribute("aria-pressed", v === value ? "true" : "false");
      b.dataset.focus = `${key}.${v}`;
      seg.append(b);
    }
    line.append(k, seg);
    if (value === undefined) line.append(element("span", "type-form-unset", TYPE_FORM.notChosen));
    return line;
  }

  private fieldRow(draft: TypeDraft, f: FieldDraft, list: FieldDraft[], detail: boolean): HTMLElement {
    if (f.locked !== undefined) {
      const row = element("div", "type-form-row is-fixed");
      row.append(element("span", "type-form-fn", f.name), element("span", "type-form-fk", TYPE_FORM.filledIn), element("span", "type-form-fr", TYPE_FORM.required));
      return row;
    }
    const row = element("div", "type-form-row");
    const name = element("input", "type-form-fname");
    name.type = "text";
    name.value = f.name;
    name.placeholder = detail ? TYPE_FORM.detailName : TYPE_FORM.fieldName;
    name.setAttribute("aria-label", detail ? TYPE_FORM.detailName : TYPE_FORM.fieldName);
    name.dataset.focus = `${f.key}.name`;
    name.dataset.check = f.key;
    name.addEventListener("input", () => {
      f.name = name.value;
      this.check();
    });
    const err = element("p", "type-form-err");
    err.id = newId("field-err");
    err.dataset.err = f.key;
    name.setAttribute("aria-describedby", err.id);
    const kind = element("select", "type-form-kind");
    kind.setAttribute("aria-label", TYPE_FORM.kindLabel);
    kind.dataset.focus = `${f.key}.kind`;
    for (const k of FORM_KINDS) {
      if (detail && k.kind === "object-list") continue;
      const option = element("option", undefined, k.label);
      option.value = k.kind;
      option.selected = k.kind === f.kind;
      kind.append(option);
    }
    kind.addEventListener("change", () => {
      setKind(draft, f, kind.value as FormKind);
      this.render();
    });
    const req = element("label", "type-form-req");
    const tick = element("input");
    tick.type = "checkbox";
    tick.checked = f.required;
    tick.dataset.focus = `${f.key}.req`;
    tick.addEventListener("change", () => {
      f.required = tick.checked;
    });
    req.append(tick, document.createTextNode(TYPE_FORM.required));
    const x = this.button("del-x", "×", () => {
      list.splice(list.indexOf(f), 1);
      this.render();
      this.focus(detail ? "add-detail" : "add-field");
    });
    const title = detail ? TYPE_FORM.removeDetail : TYPE_FORM.removeField;
    x.title = title;
    x.setAttribute("aria-label", `${title}${f.name.trim() !== "" ? `, “${f.name.trim()}”` : ""}`);
    row.append(name, kind, req, x, err);
    const more = this.more(draft, f);
    if (more !== undefined) row.append(more);
    return row;
  }

  /** A kind's second line: which type a reference points to, the values, the storage, the catalogs, the details. */
  private more(draft: TypeDraft, f: FieldDraft): HTMLElement | undefined {
    const line = element("div", "type-form-more");
    if (f.kind === "reference" || f.kind === "list-of-reference") {
      const id = newId("points-to");
      const lab = element("label", undefined, TYPE_FORM.pointsTo);
      lab.htmlFor = id;
      const select = element("select", "type-form-kind");
      select.id = id;
      select.dataset.focus = `${f.key}.target`;
      for (const t of this.ctx.snapshot().doc.dataTypes ?? []) {
        const self = t.id === draft.id;
        const option = element("option", undefined, self ? `${draft.name} (${TYPE_FORM.anotherOne})` : t.name);
        option.value = t.id;
        option.selected = t.id === f.refTarget;
        select.append(option);
      }
      select.addEventListener("change", () => {
        f.refTarget = select.value;
      });
      line.append(lab, select);
      return line;
    }
    if (f.kind === "enum") return this.chips(line, f, "values", TYPE_FORM.values, TYPE_FORM.addValue, undefined);
    if (f.kind === "external-id") return this.chips(line, f, "authorities", TYPE_FORM.catalogs, TYPE_FORM.addCatalog, TYPE_FORM.anyCatalog);
    if (f.kind === "file") {
      line.append(
        this.segment(TYPE_FORM.storedAs, `${f.key}.store`, f.store, [
          ["upload", TYPE_FORM.uploaded],
          ["link", TYPE_FORM.link],
        ], (v) => {
          f.store = v as "upload" | "link";
        }),
      );
      return line;
    }
    if (f.kind === "object-list") {
      line.classList.add("is-details");
      const lab = element("p", "type-form-lab", TYPE_FORM.eachHas);
      lab.id = newId("each-has");
      const rows = element("div", "type-form-rows");
      rows.setAttribute("role", "group");
      rows.setAttribute("aria-labelledby", lab.id);
      for (const d of f.details) rows.append(this.fieldRow(draft, d, f.details, true));
      const add = this.button("type-form-add", TYPE_FORM.addDetail, () => {
        const d = newField(draft);
        f.details.push(d);
        this.render();
        this.focus(`${d.key}.name`);
      });
      add.dataset.focus = "add-detail";
      line.append(lab, rows, add);
      return line;
    }
    return undefined;
  }

  /** A chip per value with its ×, and a line to add one (Enter adds). */
  private chips(line: HTMLElement, f: FieldDraft, key: "values" | "authorities", label: string, hint: string, empty: string | undefined): HTMLElement {
    const id = newId("chips");
    const lab = element("label", undefined, label);
    lab.htmlFor = id;
    line.append(lab);
    const list = f[key];
    list.forEach((v, i) => {
      const chip = element("span", "type-form-chip", v);
      const x = this.button("", "×", () => {
        list.splice(i, 1);
        this.render();
        this.focus(`${f.key}.${key}.new`);
      });
      x.title = TYPE_FORM.removeOne;
      x.setAttribute("aria-label", `${TYPE_FORM.removeOne}, “${v}”`);
      chip.append(x);
      line.append(chip);
    });
    if (list.length === 0 && empty !== undefined) line.append(element("span", "type-form-none", empty));
    const input = element("input", "type-form-chip-new");
    input.type = "text";
    input.id = id;
    input.placeholder = hint;
    input.dataset.focus = `${f.key}.${key}.new`;
    input.addEventListener("keydown", (event) => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      const v = input.value.trim();
      if (v === "") return;
      if (!list.includes(v)) list.push(v);
      this.render();
      this.focus(`${f.key}.${key}.new`);
    });
    line.append(input);
    return line;
  }

  /** The bottom row: Save, Cancel and Delete; or a confirm in its place. */
  private renderBottom(draft: TypeDraft): HTMLElement {
    const foot = element("div", "type-form-foot");
    if (this.bottom.kind === "buttons") {
      const save = this.button("button primary", TYPE_FORM.save, () => this.save(false));
      save.dataset.focus = "save";
      save.dataset.role = "save";
      const cancel = this.button("button", TYPE_FORM.cancel, () => this.close());
      cancel.dataset.focus = "cancel";
      const del = this.button("button warn", TYPE_FORM.delete, () => {
        this.bottom = { kind: "delete" };
        this.render();
        this.focus("keep");
      });
      del.title = TYPE_FORM.deleteTitle;
      del.dataset.focus = "delete";
      foot.append(save, cancel, element("span", "type-form-gap"), del);
      return foot;
    }
    const box = element("div", "del-confirm");
    box.setAttribute("role", "group");
    const ask = element("p", "del-confirm-ask");
    ask.id = newId("type-ask");
    box.setAttribute("aria-labelledby", ask.id);
    const line = element("p", "del-confirm-line");
    const buttons = element("div", "del-confirm-buttons");
    if (this.bottom.kind === "delete") {
      const item = { kind: "dataType" as const, id: draft.id };
      const result = this.ctx.changes.previewRemove(item);
      if ("problems" in result) line.textContent = result.problems.map((p) => p.sentence).join(" ");
      else {
        const words = confirmWords(this.ctx.snapshot().doc, item, result.preview);
        ask.textContent = words.ask;
        line.textContent = words.line;
      }
      const remove = this.button("button warn", DELETE.remove, () => {
        const done = this.ctx.changes.remove(item);
        if (!done.accepted) {
          this.failure = done.problems.map((p) => p.sentence).join(" ");
          this.bottom = { kind: "buttons" };
          this.render();
          return;
        }
        this.finish(undefined);
      });
      remove.dataset.focus = "remove";
      const keep = this.button("button", DELETE.keep, () => {
        this.bottom = { kind: "buttons" };
        this.render();
        this.focus("delete");
      });
      keep.dataset.focus = "keep";
      buttons.append(remove, keep);
    } else {
      ask.textContent = `${this.bottom.sentences.join(" ")} ${TYPE_FORM.willBeMarked(this.bottom.sentences.length > 1)}`;
      const anyway = this.button("button warn", TYPE_FORM.saveAnyway, () => this.save(true));
      anyway.dataset.focus = "save-anyway";
      const back = this.button("button", TYPE_FORM.goBack, () => {
        this.bottom = { kind: "buttons" };
        this.render();
        this.focus("save");
      });
      back.dataset.focus = "go-back";
      buttons.append(anyway, back);
    }
    box.append(ask, line, buttons);
    if (line.textContent === "") line.remove();
    foot.classList.add("is-confirm");
    foot.append(box);
    return foot;
  }

  // -------------------------------------------------------------------------
  // Checks, Save and placing
  // -------------------------------------------------------------------------

  /** The name sentences under the boxes; Save off while any name needs changing. */
  private check(): void {
    const draft = this.draft;
    if (draft === undefined) return;
    const result = checkDraft(this.ctx.snapshot().doc, draft);
    for (const err of this.body.querySelectorAll<HTMLElement>("[data-err]")) {
      const said = err.dataset.err === "name" ? result.name : result.fields.get(err.dataset.err!);
      err.textContent = said ?? "";
      err.hidden = said === undefined;
      const box = this.body.querySelector<HTMLElement>(`[data-check="${CSS.escape(err.dataset.err!)}"]`);
      box?.classList.toggle("is-bad", said !== undefined);
      if (said !== undefined) box?.setAttribute("aria-invalid", "true");
      else box?.removeAttribute("aria-invalid");
    }
    const save = this.body.querySelector<HTMLButtonElement>("[data-role='save']");
    if (save !== null) {
      save.disabled = result.blocked;
      save.title = result.blocked ? TYPE_FORM.saveBlocked : "";
    }
  }

  /** Save: asks the engine first what the change would leave incomplete, then hands it in. */
  private save(anyway: boolean): void {
    const draft = this.draft!;
    if (checkDraft(this.ctx.snapshot().doc, draft).blocked) return;
    const doc: WorkingAppSpec = documentWith(this.ctx.snapshot().doc, draft);
    const renamed = renamesOf(draft);
    if (!anyway) {
      const preview = this.ctx.changes.previewHandIn(doc, renamed);
      if ("problems" in preview) {
        this.failure = preview.problems.map((p) => p.sentence).join(" ");
        this.render();
        return;
      }
      const lost = preview.preview.incomplete.filter((r) => r.case === "field-gone");
      if (lost.length > 0) {
        this.bottom = { kind: "warn", sentences: [...new Set(lost.map((r) => `“${r.name}” ${r.soon}.`))] };
        this.failure = undefined;
        this.render();
        this.focus("go-back");
        return;
      }
    }
    const result = this.ctx.changes.handIn(doc, renamed);
    if (!result.accepted) {
      this.failure = result.problems.map((p) => p.sentence).join(" ");
      this.bottom = { kind: "buttons" };
      this.render();
      return;
    }
    this.finish(draft.id);
  }

  /** The change is in: the form closes and the page is drawn again, the focus on the type (or its neighbor). */
  private finish(typeId: string | undefined): void {
    const draft = this.draft!;
    const types = this.ctx.snapshot().doc.dataTypes ?? [];
    this.draft = undefined;
    this.panel.hidden = true;
    this.body.replaceChildren();
    delete this.ctx.root.dataset.form;
    for (const el of this.behind) el.inert = false;
    itemElement(this.ctx.root, { kind: "dataType", id: draft.id })?.classList.remove("is-editing");
    const next = typeId ?? types[0]?.id;
    this.ctx.changed(next !== undefined ? { kind: "dataType", id: next } : undefined, "dataType");
  }

  private focus(key: string): void {
    this.body.querySelector<HTMLElement>(`[data-focus="${CSS.escape(key)}"]`)?.focus();
  }

  private button(className: string, label: string, act: () => void): HTMLButtonElement {
    const b = element("button", className, label);
    b.type = "button";
    b.addEventListener("click", act);
    return b;
  }

  /** Beside the type's card, its arrow level with the card; kept inside the workspace. */
  private place(): void {
    const draft = this.draft;
    if (draft === undefined) return;
    const card = itemElement(this.ctx.root, { kind: "dataType", id: draft.id });
    if (card === undefined) return;
    const area = this.ctx.root.getBoundingClientRect();
    const c = card.getBoundingClientRect();
    const gap = parseFloat(getComputedStyle(this.panel).getPropertyValue("--card-offset")) || 14;
    const width = this.panel.offsetWidth;
    let left = c.right - area.left + gap;
    let side = "right";
    if (left + width > area.width - gap) {
      left = Math.max(gap, Math.min(c.left - area.left, area.width - width - gap));
      side = "none";
    }
    const cy = c.top + Math.min(c.height, 60) / 2 - area.top;
    const top = Math.max(gap, cy - 34);
    this.panel.dataset.side = side;
    this.panel.style.setProperty("inset-inline-start", `${left}px`);
    this.panel.style.setProperty("inset-block-start", `${side === "none" ? c.bottom - area.top + gap : top}px`);
    this.arrow.style.setProperty("inset-block-start", `${cy - top - 6}px`);
  }
}
