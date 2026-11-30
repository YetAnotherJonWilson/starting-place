/**
 * "Edit as text" (`builder/ui-spec.md` § 1 item 8 and § 3 item 3 "The advanced panel", in
 * appspec-design; `notes/experiment-log.md` entry 16): from the header's ☰ menu, a panel over
 * the map holding the AppSpec document alone, pretty-printed, in a plain box, with Apply and
 * Cancel.
 *
 * Apply hands the whole text in through the engine's door (`Changes.handIn`, `./changes.ts`); the panel
 * has no rules of its own. A text that is not JSON shows one sentence under the box and Apply
 * stays off. A document the check refuses lists its records above the text, each with its path,
 * and nothing is applied. Applied, the panel closes, the run of cards ends, and the map is drawn
 * again from the document; the dialog, when it was running, goes on from the app as it stands.
 * Cancel closes the panel with nothing applied. Words come from
 * `src/templates/incomplete-words.ts`.
 */

import type { Problem } from "../engine/engine";
import { TEXT_WORDS } from "../templates/incomplete-words";
import { element, newId } from "./controls/dom";
import { Changes } from "./changes";
import type { WorkingAppSpec } from "../templates";
import type { BrowserSession } from "./session";
import type { Frame } from "./workspace";

/** A record's path as the text panel shows it: `dataTypes[0].fields[2].name`. */
export function pathText(path: readonly (string | number)[]): string {
  if (path.length === 0) return TEXT_WORDS.wholeDocument;
  return path.map((step, i) => (typeof step === "number" ? `[${step}]` : i === 0 ? step : `.${step}`)).join("");
}

class TextPanel {
  readonly dialog: HTMLDialogElement;
  private readonly box: HTMLTextAreaElement;
  private readonly note: HTMLElement;
  private readonly errors: HTMLElement;
  private readonly errorList: HTMLElement;
  private readonly apply: HTMLButtonElement;
  private readonly changes: Changes;

  constructor(
    private readonly session: BrowserSession,
    private readonly frame: Frame,
  ) {
    this.changes = new Changes(session);
    this.dialog = element("dialog", "text-panel");
    const title = element("h2", "text-panel-title", TEXT_WORDS.title);
    title.id = newId("text-panel-title");
    this.dialog.setAttribute("aria-labelledby", title.id);
    const sub = element("p", "text-panel-sub", TEXT_WORDS.sub);

    this.errors = element("div", "text-panel-errors");
    this.errors.setAttribute("role", "alert");
    this.errors.hidden = true;
    this.errorList = element("ul", "text-panel-error-list");
    this.errors.append(
      element("p", "text-panel-errors-head", TEXT_WORDS.errorsHeading),
      element("p", "text-panel-errors-sentence", TEXT_WORDS.errorsSentence),
      this.errorList,
    );

    const label = element("label", "text-panel-label", TEXT_WORDS.box);
    this.box = element("textarea", "text-panel-box");
    this.box.id = newId("text-panel-box");
    this.box.spellcheck = false;
    this.box.setAttribute("autocomplete", "off");
    this.box.setAttribute("autocapitalize", "off");
    label.htmlFor = this.box.id;
    this.note = element("p", "text-panel-note");
    this.note.id = newId("text-panel-note");
    this.note.setAttribute("aria-live", "polite");
    this.box.setAttribute("aria-describedby", this.note.id);
    this.box.addEventListener("input", () => this.check());

    const row = element("div", "text-panel-row");
    const warning = element("p", "text-panel-warning", TEXT_WORDS.warning);
    warning.id = newId("text-panel-warning");
    const cancel = this.button("button", TEXT_WORDS.cancel, () => this.close());
    this.apply = this.button("button primary", TEXT_WORDS.apply, () => this.applyText());
    this.apply.setAttribute("aria-describedby", warning.id);
    row.append(warning, cancel, this.apply);

    this.dialog.append(title, sub, this.errors, label, this.box, this.note, row);
    this.dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      this.close();
    });
    document.body.append(this.dialog);
  }

  open(): void {
    this.box.value = JSON.stringify(this.session.snapshot().doc, null, 2) + "\n";
    this.showErrors([]);
    this.check();
    this.dialog.showModal();
    this.box.focus();
    this.box.setSelectionRange(0, 0);
    this.box.scrollTop = 0;
  }

  /** The text as a value, or `undefined` while it is not JSON; the sentence and Apply follow. */
  private check(): unknown {
    let parsed: unknown;
    let ok = true;
    try {
      parsed = JSON.parse(this.box.value);
    } catch {
      ok = false;
    }
    this.note.textContent = ok ? "" : TEXT_WORDS.notJson;
    this.note.hidden = ok;
    if (ok) this.apply.removeAttribute("aria-disabled");
    else this.apply.setAttribute("aria-disabled", "true");
    this.box.setAttribute("aria-invalid", ok ? "false" : "true");
    return ok ? parsed : undefined;
  }

  private applyText(): void {
    if (this.apply.getAttribute("aria-disabled") === "true") return;
    const doc = this.check();
    if (doc === undefined) return;
    const result = this.changes.handIn(doc as WorkingAppSpec);
    if (!result.accepted) {
      this.showErrors(result.problems);
      return;
    }
    this.close();
    this.frame.refresh();
  }

  private showErrors(problems: readonly Problem[]): void {
    this.errorList.replaceChildren(
      ...problems.map((p) => {
        const li = element("li");
        li.append(element("code", "text-panel-path", pathText(p.path)), " ", p.sentence);
        return li;
      }),
    );
    this.errors.hidden = problems.length === 0;
    if (problems.length > 0) this.errors.scrollIntoView({ block: "nearest" });
  }

  private close(): void {
    if (this.dialog.open) this.dialog.close();
    this.frame.header.root.querySelector<HTMLElement>(".header-burger")?.focus();
  }

  private button(className: string, label: string, act: () => void): HTMLButtonElement {
    const b = element("button", className, label);
    b.type = "button";
    b.addEventListener("click", act);
    return b;
  }
}

/** Wires "Edit as text" into the header's menu. */
export function wireTextPanel(session: BrowserSession, frame: Frame): void {
  const panel = new TextPanel(session, frame);
  frame.header.setMenuAction("edit-as-text", () => panel.open());
}
