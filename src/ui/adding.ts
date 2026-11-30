/**
 * Adding by hand in the manual workflow (`builder/ui-spec.md` § 1 item 16, in appspec-design;
 * the add forms of `mockups/ui-04-layout-d.html`'s manual knob; `notes/experiment-log.md`
 * entry 16): each region shows its add form under its items.
 *
 * - An answer: its words (ui-04's "Add answer").
 * - A requirement: its sentence and its kind, from the pieces card's dropdown (ui-09 scenario
 *   I); a hand-made answer holding the same sentence is recorded with it, so the requirement
 *   still comes from an answer (§ 1 item 18).
 * - A data type: the requirement it is kept for, then T8's name card and T9's field cards
 *   (`./side-run.ts`).
 * - A component: its name and the requirement it builds, then T12's realization card
 *   (`./forms/look.ts`). It takes the requirement's data with it, as a component the dialog
 *   forms does; nothing draws a data connection by hand.
 * - A page: a name, from the "+" after the page tabs (ui-04's "Add a view").
 *
 * Beside them, the out-of-loop events' controls (gap 13): a new line of thought in the
 * Answers, asking again about a data type's fields or what a read reads in the Data part, and
 * combining two components from a selected component. Each hands its event to the engine
 * and goes back to the dialog, which asks it.
 *
 * Every change goes in through the engine's door; the events through the session.
 */

import { Engine, type EngineSnapshot } from "../engine/engine";
import { newId as newItemId } from "../engine/ids";
import type { WorkingAppSpec } from "../templates";
import type { RequirementType } from "../types/appspec";
import type { Changes } from "./changes";
import { element, newId } from "./controls/dom";
import type { LookCard } from "./forms/look";
import { REQUIREMENT_KINDS } from "./forms/words";
import { ADD, EVENTS } from "./adding-words";
import type { Selection } from "./selection";
import type { BrowserSession } from "./session";
import { AddTypeRun } from "./side-run";

export interface AddingOptions {
  root: HTMLElement;
  session: BrowserSession;
  changes: Changes;
  selection: Selection;
  look: LookCard;
  behind: readonly HTMLElement[];
  manual(): boolean;
  /** A change went in: the page is drawn again. */
  changed(): void;
  /** An event was handed in: the dialog takes over and asks it. */
  toDialog(): void;
}

const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const DATA_KINDS: ReadonlySet<RequirementType> = new Set(["do-data", "read"]);

/** A new item's id, as the engine makes them. */
function idFor(snapshot: EngineSnapshot, kind: "answer" | "requirement" | "component" | "view", also: string[] = []): string {
  const e = Engine.load(snapshot);
  return newItemId({ doc: e.doc, session: e.session }, kind, also);
}

/** The document with an answer added. */
export function withAnswer(snapshot: EngineSnapshot, text: string): WorkingAppSpec {
  const doc = copy(snapshot.doc);
  doc.answers.push({ id: idFor(snapshot, "answer"), text: text.trim() });
  return doc;
}

/** The document with a requirement added, and the hand-made answer holding its sentence. */
export function withRequirement(snapshot: EngineSnapshot, sentence: string, kind: RequirementType): WorkingAppSpec {
  const doc = copy(snapshot.doc);
  const words = sentence.trim();
  const answerId = idFor(snapshot, "answer");
  doc.answers.push({ id: answerId, text: words });
  doc.requirements.push({ id: idFor(snapshot, "requirement", [answerId]), type: kind, answerIds: [answerId], description: words });
  return doc;
}

/** The document with a component added for a requirement, with the requirement's data; its look is chosen next. */
export function withComponent(snapshot: EngineSnapshot, name: string, requirementId: string | undefined): { doc: WorkingAppSpec; id: string } {
  const doc = copy(snapshot.doc);
  const id = idFor(snapshot, "component");
  const r = doc.requirements.find((x) => x.id === requirementId);
  doc.components.push({
    id,
    name: name.trim(),
    bindings: {
      ...(r !== undefined ? { requirementIds: [r.id] } : {}),
      ...(r?.dataTypeIds !== undefined && r.dataTypeIds.length > 0 ? { dataTypeIds: [...r.dataTypeIds] } : {}),
      ...(r?.readIds !== undefined && r.readIds.length > 0 ? { readIds: [...r.readIds] } : {}),
    },
  } as WorkingAppSpec["components"][number]);
  return { doc, id };
}

/** The document with a page added. */
export function withView(snapshot: EngineSnapshot, name: string): { doc: WorkingAppSpec; id: string } {
  const doc = copy(snapshot.doc);
  const id = idFor(snapshot, "view");
  doc.views.push({ id, name: name.trim(), componentIds: [] });
  return { doc, id };
}

/** A small form: a label over its controls, the button, and the line a refusal shows on. */
function form(className: string, title: string): { form: HTMLFormElement; body: HTMLElement; fail: HTMLElement; button: HTMLButtonElement } {
  const f = element("form", `add-form ${className}`);
  f.noValidate = true;
  const head = element("p", "add-title", title);
  head.id = newId("add-title");
  f.setAttribute("aria-labelledby", head.id);
  const body = element("div", "add-body");
  const fail = element("p", "inline-fail");
  fail.hidden = true;
  fail.setAttribute("aria-live", "polite");
  const button = element("button", "button", ADD.add);
  button.type = "submit";
  f.append(head, body, fail, button);
  f.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Escape") (document.activeElement as HTMLElement | null)?.blur();
  });
  f.addEventListener("click", (e) => e.stopPropagation());
  return { form: f, body, fail, button };
}

function labeled<T extends HTMLElement>(body: HTMLElement, label: string, control: T): T {
  const id = newId("add");
  control.id = id;
  const l = element("label", "inline-label", label);
  l.htmlFor = id;
  body.append(l, control);
  return control;
}

export class Adding {
  private readonly typeRun: AddTypeRun;
  private readonly forms: { answer: HTMLFormElement; requirement: HTMLFormElement; data: HTMLFormElement; component: HTMLFormElement };
  private readonly typeFor: HTMLSelectElement;
  private readonly componentFor: HTMLSelectElement;
  private readonly again: HTMLSelectElement;
  private readonly againForm: HTMLFormElement;
  private readonly newThought: HTMLButtonElement;
  private viewForm: HTMLFormElement | undefined;
  private plusTab: HTMLButtonElement | undefined;

  constructor(private readonly o: AddingOptions) {
    this.typeRun = new AddTypeRun({
      root: o.root,
      changes: o.changes,
      snapshot: () => o.session.snapshot(),
      behind: o.behind,
      finished: (id) => {
        o.changed();
        o.root.querySelector<HTMLElement>(`#data [data-type-id='${CSS.escape(id)}']`)?.focus();
      },
    });

    // Answers.
    const a = form("add-answer", ADD.answerTitle);
    const answerBox = labeled(a.body, ADD.answerLabel, element("input", "inline-box"));
    answerBox.placeholder = ADD.answerPlaceholder;
    this.wire(a, () => answerBox.value.trim() !== "", () => this.o.changes.handIn(withAnswer(this.snap(), answerBox.value)), () => {
      answerBox.value = "";
      this.focusLast("#answers-list > li");
    });
    this.newThought = element("button", "button add-event", EVENTS.newThought);
    this.newThought.type = "button";
    this.newThought.title = EVENTS.newThoughtTitle;
    this.newThought.addEventListener("click", () => this.event((e) => e.newLineOfThought()));
    o.root.querySelector("#answers .section-body")?.append(a.form, this.newThought);

    // Requirements.
    const r = form("add-requirement", ADD.requirementTitle);
    const sentence = labeled(r.body, ADD.requirementLabel, element("input", "inline-box"));
    sentence.placeholder = ADD.requirementPlaceholder;
    const kind = labeled(r.body, ADD.kind, element("select", "inline-select"));
    for (const k of REQUIREMENT_KINDS) {
      const option = element("option", undefined, k.label);
      option.value = k.value;
      kind.append(option);
    }
    this.wire(r, () => sentence.value.trim() !== "", () => this.o.changes.handIn(withRequirement(this.snap(), sentence.value, kind.value as RequirementType)), () => {
      sentence.value = "";
      this.focusLast("#requirements-list > li");
    });
    o.root.querySelector("#requirements .section-body")?.append(r.form);

    // Data types.
    const d = form("add-type", ADD.typeTitle);
    this.typeFor = labeled(d.body, ADD.forRequirement, element("select", "inline-select"));
    d.form.addEventListener("submit", (e) => {
      e.preventDefault();
      this.typeRun.start(this.typeFor.value === "" ? undefined : this.typeFor.value, d.button);
    });
    this.againForm = form("add-again", EVENTS.againTitle).form;
    const againBody = this.againForm.querySelector<HTMLElement>(".add-body")!;
    this.again = labeled(againBody, EVENTS.againLabel, element("select", "inline-select"));
    this.againForm.querySelector<HTMLButtonElement>("button[type='submit']")!.textContent = EVENTS.ask;
    this.againForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const [what, id] = this.again.value.split(":");
      if (what === "fields" && id !== undefined) this.event((en) => en.revisitFields(id));
      else if (what === "read" && id !== undefined) this.event((en) => en.revisitRead(id));
    });
    this.forms = { answer: a.form, requirement: r.form, data: d.form, component: a.form };
    o.root.querySelector("#data")?.append(d.form, this.againForm);

    // Components.
    const c = form("add-component", ADD.componentTitle);
    const name = labeled(c.body, ADD.name, element("input", "inline-box"));
    this.componentFor = labeled(c.body, ADD.forRequirement, element("select", "inline-select"));
    this.wire(
      c,
      () => name.value.trim() !== "",
      () => {
        const made = withComponent(this.snap(), name.value, this.componentFor.value === "" ? undefined : this.componentFor.value);
        const result = this.o.changes.handIn(made.doc);
        if (result.accepted) {
          name.value = "";
          this.o.changed();
          const tile = this.o.root.querySelector<HTMLElement>(`#components [data-component-id='${CSS.escape(made.id)}']`);
          this.o.look.start(made.id, tile ?? c.button);
        }
        return result;
      },
      () => undefined,
      false,
    );
    const note = element("p", "add-note", ADD.tilesNote);
    o.root.querySelector("#components .section-body")?.append(c.form, note);
    this.forms.component = c.form;

    o.selection.onChange(() => this.decorate());
  }

  /** Called after each drawing of the map: the lists the forms choose from, the + tab, the controls shown. */
  drawn(): void {
    const snap = this.snap();
    const doc = snap.doc;
    const options = (select: HTMLSelectElement, items: { value: string; label: string }[]): void => {
      const was = select.value;
      select.replaceChildren(...items.map((i) => {
        const o = element("option", undefined, i.label);
        o.value = i.value;
        return o;
      }));
      if (was !== "" && items.some((i) => i.value === was)) select.value = was;
    };
    const none = { value: "", label: ADD.noRequirement };
    // A data type is kept for a requirement that keeps or shows saved information; the first
    // such with no data yet comes first.
    const dataReqs = doc.requirements.filter((r) => DATA_KINDS.has(r.type));
    const byNeed = [...dataReqs.filter((r) => (r.dataTypeIds ?? []).length === 0), ...dataReqs.filter((r) => (r.dataTypeIds ?? []).length > 0)];
    options(this.typeFor, [...byNeed.map((r) => ({ value: r.id, label: r.description })), none]);
    const built = new Set(doc.components.flatMap((c) => c.bindings.requirementIds ?? []));
    const reqs = [...doc.requirements.filter((r) => !built.has(r.id)), ...doc.requirements.filter((r) => built.has(r.id))];
    options(this.componentFor, [...reqs.map((r) => ({ value: r.id, label: r.description })), none]);
    const again = [
      ...(doc.dataTypes ?? []).filter((t) => t.source === "new").map((t) => ({ value: `fields:${t.id}`, label: EVENTS.againFields(t.name) })),
      ...(doc.reads ?? []).map((r) => ({ value: `read:${r.id}`, label: EVENTS.againRead(r.description ?? r.name ?? r.id) })),
    ];
    options(this.again, again);
    this.againForm.hidden = again.length === 0;
    // A new line of thought is withheld while the dialog's own "anything else?" is waiting.
    const waiting = snap.worklist.items.some((i) => i.templateId === "T2") || snap.current?.templateId === "T2";
    this.newThought.hidden = waiting || doc.answers.length === 0;
    this.plus();
    this.decorate();
  }

  /** The "+" after the page tabs, and its name form. */
  private plus(): void {
    const bar = this.o.root.querySelector<HTMLElement>("#views .viewbar");
    if (bar === null) return;
    if (this.plusTab === undefined) {
      const b = element("button", "addtab", "+");
      b.type = "button";
      b.title = ADD.viewTitle;
      b.setAttribute("aria-label", ADD.viewTitle);
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        this.openViewForm();
      });
      this.plusTab = b;
    }
    const tabs = bar.querySelector(".view-tabs");
    if (tabs !== null && this.plusTab.previousElementSibling !== tabs) tabs.after(this.plusTab);
  }

  private openViewForm(): void {
    if (this.viewForm !== undefined) {
      this.viewForm.querySelector("input")?.focus();
      return;
    }
    const v = form("add-view", ADD.viewTitle);
    const box = labeled(v.body, ADD.name, element("input", "inline-box"));
    const cancel = element("button", "button", ADD.cancel);
    cancel.type = "button";
    cancel.addEventListener("click", () => this.closeViewForm(true));
    v.form.append(cancel);
    v.form.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      this.closeViewForm(true);
    });
    this.wire(v, () => box.value.trim() !== "", () => {
      const made = withView(this.snap(), box.value);
      const result = this.o.changes.handIn(made.doc);
      if (result.accepted) {
        this.closeViewForm(false);
        this.o.changed();
        const tab = this.o.root.querySelector<HTMLElement>(`#views [role='tab'][data-id='${CSS.escape(made.id)}']`);
        tab?.click();
        this.o.root.querySelector<HTMLElement>(`#views [role='tab'][data-id='${CSS.escape(made.id)}']`)?.focus();
      }
      return result;
    }, () => undefined, false);
    this.o.root.querySelector("#views .viewbar")?.after(v.form);
    this.viewForm = v.form;
    box.focus();
  }

  private closeViewForm(refocus: boolean): void {
    this.viewForm?.remove();
    this.viewForm = undefined;
    if (refocus) this.plusTab?.focus();
  }

  /** The selected component's "Combine with…", among its buttons. */
  private decorate(): void {
    const selected = this.o.selection.selected;
    if (selected?.kind !== "component" || !this.o.manual()) return;
    const row = this.o.root.querySelector<HTMLElement>(`.item-actions[data-for='component:${CSS.escape(selected.id)}']`);
    if (row === null || row.querySelector(".add-combine") !== null) return;
    const doc = this.snap().doc;
    const placed = new Set(doc.views.flatMap((v) => v.componentIds));
    const others = doc.components.filter((c) => c.id !== selected.id && placed.has(c.id));
    if (!placed.has(selected.id) || others.length === 0) return;
    const b = element("button", "button add-combine", EVENTS.combine);
    b.type = "button";
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      this.combineForm(selected.id, row);
    });
    row.append(b);
  }

  private combineForm(firstId: string, row: HTMLElement): void {
    const doc = this.snap().doc;
    const placed = new Set(doc.views.flatMap((v) => v.componentIds));
    const f = form("add-combine-form", EVENTS.combineTitle);
    const other = labeled(f.body, EVENTS.combineWith, element("select", "inline-select"));
    for (const c of doc.components.filter((x) => x.id !== firstId && placed.has(x.id))) {
      const o = element("option", undefined, c.name);
      o.value = c.id;
      other.append(o);
    }
    const name = labeled(f.body, ADD.name, element("input", "inline-box"));
    f.button.textContent = EVENTS.combineButton;
    this.wire(f, () => name.value.trim() !== "", () => {
      try {
        const id = this.o.session.throughDoor((e) => e.combineComponents(firstId, other.value, name.value.trim()));
        this.o.session.endRun();
        this.o.changed();
        this.o.root.querySelector<HTMLElement>(`#components [data-component-id='${CSS.escape(id)}']`)?.focus();
        return { accepted: true as const };
      } catch (e) {
        return { accepted: false as const, problems: [{ where: "answer" as const, path: [], sentence: e instanceof Error ? e.message : String(e) }] };
      }
    }, () => undefined, false);
    row.after(f.form);
    name.focus();
  }

  /** An out-of-loop event handed to the engine; the dialog then asks what it queued. */
  private event(act: (engine: Engine) => void): void {
    try {
      this.o.session.throughDoor(act);
    } catch {
      return;
    }
    this.o.session.endRun();
    this.o.toDialog();
  }

  private wire(
    f: { form: HTMLFormElement; fail: HTMLElement; button: HTMLButtonElement },
    ready: () => boolean,
    hand: () => { accepted: true } | { accepted: false; problems: { sentence: string }[] },
    after: () => void,
    redraws = true,
  ): void {
    const update = (): void => {
      f.button.disabled = !ready();
    };
    f.form.addEventListener("input", update);
    update();
    f.form.addEventListener("submit", (e) => {
      e.preventDefault();
      if (!ready()) return;
      const result = hand();
      if (!result.accepted) {
        f.fail.textContent = result.problems.map((p) => p.sentence).join(" ");
        f.fail.hidden = false;
        return;
      }
      f.fail.hidden = true;
      if (redraws) this.o.changed();
      update();
      after();
    });
  }

  private snap(): EngineSnapshot {
    return this.o.session.snapshot();
  }

  private focusLast(selector: string): void {
    const all = this.o.root.querySelectorAll<HTMLElement>(selector);
    all[all.length - 1]?.focus();
  }
}
