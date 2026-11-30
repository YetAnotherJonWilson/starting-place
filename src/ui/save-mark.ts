/**
 * The saved mark beside the app's name and its popover (`builder/ui-spec.md` § 1 item 10, in
 * appspec-design; `mockups/ui-11-notices.html` `#mark`, `#pop`). The mark is a button naming
 * the Saver's state in one of five fixed words; clicking it opens a small popover under it with
 * a line saying what the state means and, under "Unable to save", the reason as returned and
 * Retry, under "Changed elsewhere" the reason and Reload and Overwrite. "Changed elsewhere"
 * opens the popover by itself, focus in it, since the person must choose. A click outside or
 * Escape closes it.
 *
 * The popover sits outside the header, under the mark, so it is in reach while a card holds the
 * header out of reach. With no Saver (a test's saved state) there is no mark.
 */

import type { Saver, SaveState } from "../net/saver";
import { SAVE_WORDS as W } from "../templates/page-words";
import { element, newId } from "./controls/dom";

/** Reload's work: replaces the workspace with the repo's copy; the sentence when it cannot. */
export type ReloadApp = (saver: Saver) => Promise<string | undefined>;

export class SaveMark {
  private readonly button: HTMLButtonElement;
  private readonly pop: HTMLElement;
  private saver: Saver | undefined;
  private stop: (() => void) | undefined;
  /** A Reload that could not be done: its sentence, shown until the state changes. */
  private problem: string | undefined;

  constructor(
    private readonly slot: HTMLElement,
    after: HTMLElement,
    private readonly reload: ReloadApp,
  ) {
    this.button = slot.appendChild(element("button", "save-mark"));
    this.button.type = "button";
    this.pop = element("section", "save-pop");
    this.pop.id = newId("save-pop");
    this.pop.tabIndex = -1;
    this.pop.hidden = true;
    this.button.setAttribute("aria-expanded", "false");
    this.button.setAttribute("aria-controls", this.pop.id);
    after.after(this.pop);
    this.button.addEventListener("click", () => (this.pop.hidden ? this.open(false) : this.close(true)));
    this.pop.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        this.close(true);
      }
    });
    this.button.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !this.pop.hidden) {
        event.preventDefault();
        this.close(true);
      }
    });
    document.addEventListener("pointerdown", (event) => {
      if (this.pop.hidden || !(event.target instanceof Node)) return;
      if (!this.pop.contains(event.target) && !this.button.contains(event.target)) this.close(false);
    });
    window.addEventListener("resize", () => this.place());
    this.bind(undefined);
  }

  /** Shows the Saver's state from now on; with none, no mark. */
  bind(saver: Saver | undefined): void {
    this.stop?.();
    this.stop = undefined;
    this.saver = saver;
    this.problem = undefined;
    this.close(false);
    this.button.hidden = saver === undefined;
    this.slot.hidden = saver === undefined;
    if (saver === undefined) return;
    this.stop = saver.subscribe((state) => {
      this.problem = undefined;
      this.draw(state);
      if (state.mark === "changed-elsewhere") this.open(true);
    });
    this.draw(saver.state);
  }

  private draw(state: SaveState): void {
    this.button.textContent = W.mark[state.mark];
    this.button.dataset.state = state.mark;
    this.pop.setAttribute("aria-label", W.mark[state.mark]);
    const lines: HTMLElement[] = [];
    const buttons: HTMLButtonElement[] = [];
    const saver = this.saver!;
    switch (state.mark) {
      case "saving":
        lines.push(element("p", "save-pop-line", W.saving));
        break;
      case "saved":
        lines.push(element("p", "save-pop-line", W.saved));
        break;
      case "saved-in-browser":
        lines.push(element("p", "save-pop-line", W.savedInBrowser));
        break;
      case "unable":
        lines.push(element("p", "save-pop-line", state.why === "network" ? W.network : W.unable));
        lines.push(element("p", "save-pop-reason", state.reason));
        buttons.push(this.action(W.retry, true, () => void saver.retry()));
        break;
      case "changed-elsewhere":
        lines.push(element("p", "save-pop-line", W.changedElsewhere));
        lines.push(element("p", "save-pop-reason", state.reason));
        buttons.push(
          this.action(W.reload, false, () => {
            void this.reload(saver).then((problem) => {
              if (problem === undefined || this.saver !== saver) return;
              this.problem = problem;
              this.draw(saver.state);
            });
          }),
          this.action(W.overwrite, true, () => void saver.overwrite()),
        );
        break;
    }
    if (this.problem !== undefined) lines.push(element("p", "save-pop-reason", this.problem));
    const row = element("div", "save-pop-row");
    row.append(...buttons);
    // Focus in the popover stays on the same action, or on the popover, as it is drawn again.
    const active = document.activeElement;
    const had = this.pop.contains(active) ? (active === this.pop ? "" : (active?.textContent ?? "")) : undefined;
    this.pop.replaceChildren(...lines, ...(buttons.length > 0 ? [row] : []));
    if (had !== undefined && !this.pop.hidden) (buttons.find((b) => b.textContent === had) ?? this.pop).focus();
    this.place();
  }

  private action(label: string, primary: boolean, act: () => void): HTMLButtonElement {
    const el = element("button", primary ? "button primary" : "button", label);
    el.type = "button";
    el.addEventListener("click", act);
    return el;
  }

  private open(byItself: boolean): void {
    if (this.button.hidden) return;
    this.pop.hidden = false;
    this.button.setAttribute("aria-expanded", "true");
    this.place();
    if (byItself) this.pop.focus();
    else (this.pop.querySelector<HTMLElement>("button") ?? this.pop).focus();
  }

  private close(refocus: boolean): void {
    if (this.pop.hidden) return;
    const inside = this.pop.contains(document.activeElement);
    this.pop.hidden = true;
    this.button.setAttribute("aria-expanded", "false");
    if (refocus || inside) this.button.focus();
  }

  /** Under the mark, kept inside the window. */
  private place(): void {
    if (this.pop.hidden) return;
    const at = this.button.getBoundingClientRect();
    const width = this.pop.offsetWidth;
    const left = Math.max(8, Math.min(at.left, window.innerWidth - width - 8));
    this.pop.style.insetInlineStart = `${left}px`;
    this.pop.style.insetBlockStart = `${at.bottom + 4}px`;
  }
}
