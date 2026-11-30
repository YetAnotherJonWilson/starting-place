/**
 * Generate in the workspace's corner (`builder/ui-spec.md` § 1 items 4 and 11, in appspec-design;
 * the corner button of `mockups/ui-04-layout-d.html`, lines 443-446): while anything on the map
 * is incomplete the button is dimmed and opens the incomplete list; otherwise it opens the
 * generate dialog (`./generate-dialog.ts`). Once the app is built it reads Update, from the end
 * of the build step however the run ends after it (§ 1 items 11 and 13). The incomplete list is
 * another task's (`setIncompleteList`). Words come from `src/templates/page-words.ts`.
 */

import { MARK_WORDS } from "../templates/incomplete-words";
import { GENERATE_WORDS } from "../templates/page-words";
import { element } from "./controls/dom";
import { GenerateDialog } from "./generate-dialog";
import { lastGenerated, onGenerated } from "./generated";
import type { BrowserSession } from "./session";

export class GenerateButton {
  private readonly button: HTMLButtonElement;
  private readonly line: HTMLElement;
  /** "N things still incomplete" beside the dimmed button (ui-02 line 250). */
  private readonly count: HTMLElement;
  private openList: (() => void) | undefined;
  private incomplete = true;
  private dialog: GenerateDialog | undefined;
  private closedHooks: (() => void)[] = [];

  constructor(
    readonly corner: HTMLElement,
    private readonly session: BrowserSession,
  ) {
    const root = corner;
    root.classList.add("generate-corner");
    this.button = element("button", "button primary", GENERATE_WORDS.button);
    this.button.type = "button";
    this.button.addEventListener("click", () => this.generate());
    this.line = element("p", "generate-line");
    this.line.setAttribute("aria-live", "polite");
    this.count = element("p", "generate-count");
    root.replaceChildren(this.count, this.line, this.button);
    onGenerated(() => this.update());
  }

  /** Calls `fn` each time the generate dialog closes. */
  onDialogClosed(fn: () => void): void {
    this.closedHooks.push(fn);
  }

  /** Wires the incomplete list the dimmed button opens. */
  setIncompleteList(open: (() => void) | undefined): void {
    this.openList = open;
  }

  /** Dims the button while anything is incomplete, the count beside it; called after every step. */
  update(): void {
    this.button.textContent = lastGenerated() === undefined ? GENERATE_WORDS.button : GENERATE_WORDS.update;
    const n = this.session.incomplete().length;
    this.incomplete = n > 0;
    if (this.incomplete) {
      this.button.setAttribute("aria-disabled", "true");
      this.button.title = MARK_WORDS.generateTitle;
      this.line.textContent = "";
      this.count.replaceChildren(element("b", undefined, String(n)), ` ${MARK_WORDS.count(n)}`);
    } else {
      this.button.removeAttribute("aria-disabled");
      this.button.removeAttribute("title");
      this.count.replaceChildren();
    }
  }

  /** Gives focus to the button (the incomplete list closed). */
  focus(): void {
    this.button.focus();
  }

  /** What Generate does: the incomplete list, or the generate dialog. */
  generate(): void {
    this.update();
    if (this.incomplete) {
      this.openList?.();
      return;
    }
    this.dialog ??= new GenerateDialog(this.session, () => {
      this.update();
      this.focus();
      for (const fn of this.closedHooks) fn();
    });
    this.dialog.open();
  }
}
