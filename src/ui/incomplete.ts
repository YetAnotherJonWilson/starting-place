/**
 * The incomplete list on the page (`builder/ui-spec.md` § 1 items 4 and 6, § 3 item 3 "One
 * incomplete list", in appspec-design; `mockups/ui-02-incomplete.html`): the modal the dimmed
 * Generate opens, and T19's hand-over to the manual workflow. Every record comes from the
 * engine's door (`incomplete()`); nothing here decides what is incomplete. The marks on the
 * map's items are drawn by `./marks.ts` for every record. Words come from
 * `src/templates/incomplete-words.ts`.
 *
 * "go to it →", and T19's "Fix it by hand", take the person to the item: it is selected on the
 * map as a click on it would (`./changing.ts`), which opens a data type's form, and focus goes
 * to it. The record of an app with no answers has no item on the map: its "go to it →" asks
 * the wizard for something new (task F's "Tell the wizard something new"), and the dialog
 * opens on T2's "one thing" card.
 *
 * In the dialog workflow (running or paused), a record whose fix is a question the dialog
 * will ask goes to that question instead: its "go to it →", and T19's "Fix it by hand", open
 * the question's card (`notes/experiment-log.md` entry 36). A question already asked, skipped
 * or its answer undone, is asked again when the document still calls for it; so is the first
 * record's at "Continue in dialog workflow" when nothing is left to ask (entry 38).
 *
 * The list also opens by itself when the dialog runs out of questions before the app is
 * finished (`Frame.onRanOut`).
 */

import { LIST_WORDS } from "../templates/incomplete-words";
import type { EngineSnapshot } from "../engine/engine";
import type { Incomplete } from "../engine/door";
import { element, newId } from "./controls/dom";
import { markedItem } from "./marks";
import { itemElement } from "./selection";
import type { BrowserSession } from "./session";
import type { Frame } from "./workspace";

type Doc = EngineSnapshot["doc"];

/** The column each kind of item lives in, for the list's groups. */
const COLUMN: Record<Incomplete["item"]["kind"], keyof typeof LIST_WORDS.groups> = {
  app: "app",
  answer: "answers",
  requirement: "requirements",
  dataType: "data",
  read: "data",
  method: "data",
  component: "components",
  view: "views",
};

/** The map element an item is marked on, or `undefined` when it has none (the app as a whole). */
function mapElementOf(doc: Doc, item: Incomplete["item"]): HTMLElement | undefined {
  const on = markedItem(doc, item);
  const root = document.getElementById("workspace");
  return on === undefined || root === null ? undefined : itemElement(root, on);
}

/** Waits until the element can be used (no inert region over it), for at most a second. */
function whenUsable(el: HTMLElement, then: () => void): void {
  const start = performance.now();
  const check = (): void => {
    if (el.closest("[inert]") === null || performance.now() - start > 1000) then();
    else requestAnimationFrame(check);
  };
  check();
}

/** Takes the person to an item: selected as a click on it would, in view, with focus on it. */
function goTo(frame: Frame, doc: Doc, item: Incomplete["item"]): void {
  const on = markedItem(doc, item);
  const el = mapElementOf(doc, item);
  if (on === undefined || el === undefined) return;
  whenUsable(el, () => {
    frame.choose(on);
    const target = mapElementOf(doc, item) ?? el;
    target.scrollIntoView({ block: "center", inline: "nearest" });
    // A data type's form takes the focus itself; anything else, the item.
    if (!target.closest("#workspace")?.matches("[data-form]")) target.focus({ preventScroll: true });
    // Its note shows below it while it has the focus: its column scrolls to show the note whole.
    const tip = target.querySelector<HTMLElement>(":scope > .mark-tip");
    if (tip !== null && tip.offsetParent !== null) tip.scrollIntoView({ block: "nearest", inline: "nearest" });
  });
}

/**
 * The fix of the record of an app with no answers: the same event as "Tell the wizard
 * something new" (`./adding.ts`), which queues T2, and the dialog goes on to ask it.
 */
function tellSomethingNew(session: BrowserSession, frame: Frame): void {
  session.throughDoor((e) => e.newLineOfThought());
  session.endRun();
  frame.continueDialog();
}

/** The builder is in the dialog workflow, running or paused (not the manual workflow). */
function inDialog(frame: Frame): boolean {
  return frame.header.root.dataset.workflow !== "manual";
}

/** The modal the dimmed Generate opens (ui-02 lines 256-280). */
class IncompleteList {
  readonly dialog: HTMLDialogElement;
  private readonly sub: HTMLElement;
  private readonly groups: HTMLElement;

  constructor(
    private readonly session: BrowserSession,
    private readonly frame: Frame,
  ) {
    this.dialog = element("dialog", "incomplete-list");
    const title = element("h2", "incomplete-list-title", LIST_WORDS.title);
    title.id = newId("incomplete-title");
    this.dialog.setAttribute("aria-labelledby", title.id);
    this.sub = element("p", "incomplete-list-sub");
    this.sub.id = newId("incomplete-sub");
    this.dialog.setAttribute("aria-describedby", this.sub.id);
    this.groups = element("div", "incomplete-list-groups");

    const row = element("div", "incomplete-list-row");
    const hint = element("p", "incomplete-list-hint", LIST_WORDS.hint);
    const spacer = element("span", "incomplete-list-spacer");
    const close = this.button("button", LIST_WORDS.close, () => this.close(true));
    const manual = this.button("button", LIST_WORDS.manual, () => {
      this.close(false);
      this.frame.toManual();
    });
    const dialog = this.button("button primary", LIST_WORDS.dialog, () => {
      this.close(false);
      const result = this.session.requestGeneration();
      if (!result.accepted) throw new Error(result.problems.map((p) => p.sentence).join(" "));
      // The gate has nothing to ask about an app with no answers: that record's fix instead.
      if (this.session.question() === undefined && this.session.incomplete().some((r) => r.case === "no-answers")) {
        tellSomethingNew(this.session, this.frame);
        return;
      }
      // Nothing left to ask: the first record's question is asked again (entry 38).
      if (this.session.question() === undefined) this.session.askAboutFirst();
      this.frame.continueDialog();
    });
    row.append(hint, spacer, close, manual, dialog);
    this.dialog.append(title, this.sub, this.groups, row);
    this.dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      this.close(true);
    });
    document.body.append(this.dialog);
  }

  open(): void {
    const records = this.session.incomplete();
    const doc = this.session.snapshot().doc;
    this.sub.textContent = LIST_WORDS.sub(records.length);
    this.groups.replaceChildren();
    for (const column of Object.keys(LIST_WORDS.groups) as (keyof typeof LIST_WORDS.groups)[]) {
      const inColumn = records.filter((r) => COLUMN[r.item.kind] === column);
      if (inColumn.length === 0) continue;
      const group = element("section", "incomplete-group");
      const heading = element("h3", "incomplete-group-head", LIST_WORDS.groups[column]);
      heading.id = newId("incomplete-group");
      group.setAttribute("aria-labelledby", heading.id);
      const list = element("ul", "incomplete-items");
      list.setAttribute("role", "list");
      for (const r of inColumn) list.append(this.item(doc, r));
      group.append(heading, list);
      this.groups.append(group);
    }
    if (!this.dialog.open) this.dialog.showModal();
    this.dialog.querySelector<HTMLElement>(".incomplete-go, .button.primary")?.focus();
  }

  private item(doc: Doc, r: Incomplete): HTMLElement {
    const li = element("li", "incomplete-item");
    const mark = element("span", "incomplete-item-mark", "!");
    mark.setAttribute("aria-hidden", "true");
    const body = element("div", "incomplete-item-body");
    const name = element("span", "incomplete-item-name", r.name);
    name.id = newId("incomplete-name");
    body.append(name, element("span", "incomplete-item-detail", `${r.sentence} ${LIST_WORDS.fixInList(r.fix)}`));
    li.append(mark, body);
    const act =
      r.case === "no-answers"
        ? () => tellSomethingNew(this.session, this.frame)
        : inDialog(this.frame) && this.session.willAskAbout(r.item, r.case)
          ? () => {
              this.session.askAbout(r.item, r.case);
              this.frame.continueDialog();
            }
          : mapElementOf(doc, r.item) !== undefined
          ? () => goTo(this.frame, this.session.snapshot().doc, r.item)
          : undefined;
    if (act !== undefined) {
      const go = this.button("incomplete-go", LIST_WORDS.goTo, () => {
        this.close(false);
        act();
      });
      go.setAttribute("aria-describedby", name.id);
      li.append(go);
    }
    return li;
  }

  private close(refocus: boolean): void {
    if (this.dialog.open) this.dialog.close();
    if (refocus) this.frame.generate.focus();
  }

  private button(className: string, label: string, act: () => void): HTMLButtonElement {
    const b = element("button", className, label);
    b.type = "button";
    b.addEventListener("click", act);
    return b;
  }
}

/**
 * T19's "Fix it by hand" writes nothing: the builder takes the person to the item in the
 * manual workflow (§ 3 item 3), and the gate asks again on Resume until it is fixed.
 */
function handOverToFix(session: BrowserSession, frame: Frame) {
  return (question: { templateId: string; target?: string }, answer: unknown): (() => void) | undefined => {
    if (question.templateId !== "T19" || (answer as { action?: string } | null)?.action !== "fix") return undefined;
    const target = question.target;
    // A question the dialog will ask fixes it: the dialog goes on to that card instead.
    const item = session.incomplete().find((r) => r.item.id === target)?.item ?? itemOf(session.snapshot().doc, target);
    if (item !== undefined && session.askAbout(item, undefined, false)) return undefined;
    return () => {
      const doc = session.snapshot().doc;
      const record = session.incomplete().find((r) => r.item.id === target);
      const item = record?.item ?? itemOf(doc, target);
      if (item !== undefined) goTo(frame, doc, item);
    };
  };
}

function itemOf(doc: Doc, id: string | undefined): Incomplete["item"] | undefined {
  if (id === undefined) return undefined;
  if (doc.components.some((c) => c.id === id)) return { kind: "component", id };
  if ((doc.dataTypes ?? []).some((t) => t.id === id)) return { kind: "dataType", id };
  if ((doc.reads ?? []).some((r) => r.id === id)) return { kind: "read", id };
  if (doc.views.some((v) => v.id === id)) return { kind: "view", id };
  return undefined;
}

/** Wires the incomplete list: the dimmed Generate's list, and T19's hand-over. */
export function wireIncomplete(session: BrowserSession, frame: Frame): void {
  const list = new IncompleteList(session, frame);
  frame.generate.setIncompleteList(() => list.open());
  frame.onRanOut(() => list.open());
  frame.onAnswered(handOverToFix(session, frame));
}
