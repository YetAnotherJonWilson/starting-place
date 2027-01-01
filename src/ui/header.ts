/**
 * The header (`builder/ui-spec.md` § 1 items 5 and 16, in appspec-design; `mockups/ui-04-layout-d.html`
 * lines 305-316): the app's name, the workflow the builder is in with Resume beside it when
 * paused and "Switch to dialog workflow" beside it when manual, and the ☰ menu. Three places
 * are left for the saving and the account (`./header-account.ts`, `./save-mark.ts`): before the
 * name the way back to the dashboard, after it the saved mark, and before ☰ the handle or
 * Sign in (§ 1 *Across every screen*, § 1 item 10).
 *
 * Before T1 is answered the name reads "Untitled app" (`notes/build-log.md` entry 16). The
 * menu holds Save to PDS, Export, Open a file, Edit as text, the switch between the workflows and
 * the link to the privacy page. Each entry but those two is a place others wire (`setMenuAction`); until then it is shown
 * dimmed and does nothing, with a note under it when one is given (`setMenuNote`), shown on
 * hover and focus, and always on a screen without hover. Words come from `src/templates/page-words.ts`.
 *
 * The menu is a menu button: Enter, Space or the down arrow opens it on its first entry, the up
 * arrow on its last; the arrows, Home and End move along it; Escape closes it and gives focus
 * back to the button; Tab closes it.
 */

import { HEADER_WORDS } from "../templates/page-words";
import { element, newId } from "./controls/dom";
import { privacyMenuItem } from "./privacy-link";

/** The workflow the builder is in: the dialog, the dialog paused, or the manual workflow. */
export type Workflow = "dialog" | "paused" | "manual";

/** The menu's entries others wire. */
export type MenuEntry = "save" | "export" | "open-file" | "edit-as-text";

/** What the header's buttons do; the workspace gives them. */
export interface HeaderHandlers {
  resume(): void;
  toDialog(): void;
  toManual(): void;
}

export class Header {
  private readonly name: HTMLElement;
  private readonly workflowName: HTMLElement;
  private readonly resumeButton: HTMLButtonElement;
  private readonly toDialogButton: HTMLButtonElement;
  private readonly menuButton: HTMLButtonElement;
  private readonly menu: HTMLElement;
  private readonly switchItem: HTMLButtonElement;
  private readonly actions = new Map<MenuEntry, () => void>();
  private readonly entries = new Map<MenuEntry, HTMLButtonElement>();
  private workflow: Workflow = "dialog";
  /** Before the name, after it, and before ☰: the way back, the saved mark, the account. */
  readonly slots: { back: HTMLElement; mark: HTMLElement; account: HTMLElement };

  constructor(
    readonly root: HTMLElement,
    private readonly handlers: HeaderHandlers,
  ) {
    root.replaceChildren();
    root.classList.add("page-header");

    const back = root.appendChild(element("div", "header-slot header-back-slot"));
    this.name = root.appendChild(element("p", "header-name", HEADER_WORDS.untitled));
    const mark = root.appendChild(element("div", "header-slot header-mark-slot"));

    const mode = root.appendChild(element("div", "header-workflow"));
    const label = mode.appendChild(element("p", "header-workflow-label", `${HEADER_WORDS.workflow} `));
    this.workflowName = label.appendChild(element("b", undefined, HEADER_WORDS.dialog));
    this.resumeButton = mode.appendChild(this.button("header-reenter", HEADER_WORDS.resume, () => this.handlers.resume()));
    this.resumeButton.title = HEADER_WORDS.resumeTitle;
    this.toDialogButton = mode.appendChild(this.button("header-reenter", HEADER_WORDS.toDialog, () => this.handlers.toDialog()));
    this.toDialogButton.title = HEADER_WORDS.toDialogTitle;

    root.append(element("div", "header-spacer"));
    const account = root.appendChild(element("div", "header-slot header-account-slot"));
    this.slots = { back, mark, account };

    const holder = root.appendChild(element("div", "header-menu"));
    this.menuButton = holder.appendChild(this.button("button header-burger", "☰", () => this.toggle()));
    this.menuButton.setAttribute("aria-label", HEADER_WORDS.menu);
    this.menuButton.setAttribute("aria-haspopup", "menu");
    this.menuButton.setAttribute("aria-expanded", "false");
    this.menu = holder.appendChild(element("ul", "header-menu-list"));
    this.menu.id = newId("header-menu");
    this.menu.setAttribute("role", "menu");
    this.menu.setAttribute("aria-label", HEADER_WORDS.menu);
    this.menu.hidden = true;
    this.menuButton.setAttribute("aria-controls", this.menu.id);

    for (const [entry, words] of [
      ["save", HEADER_WORDS.saveToPds],
      ["export", HEADER_WORDS.export],
      ["open-file", HEADER_WORDS.openFile],
      ["edit-as-text", HEADER_WORDS.editAsText],
    ] as const) {
      this.entries.set(entry, this.item(words, () => this.actions.get(entry)?.()));
    }
    this.switchItem = this.item(HEADER_WORDS.toManual, () =>
      this.workflow === "manual" ? this.handlers.toDialog() : this.handlers.toManual(),
    );
    const privacy = this.menu.appendChild(element("li"));
    privacy.setAttribute("role", "none");
    privacy.appendChild(privacyMenuItem()).addEventListener("click", () => this.close(true));
    this.refreshEntries();

    this.menuButton.addEventListener("keydown", (event) => {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        this.open(event.key === "ArrowDown" ? 0 : -1);
      }
    });
    this.menu.addEventListener("keydown", (event) => this.menuKey(event));
    this.menu.addEventListener("focusout", (event) => {
      const to = event.relatedTarget;
      if (!(to instanceof Node) || (!this.menu.contains(to) && to !== this.menuButton)) this.close(false);
    });
    document.addEventListener("pointerdown", (event) => {
      if (!this.menu.hidden && event.target instanceof Node && !holder.contains(event.target)) this.close(false);
    });
    this.setWorkflow("dialog");
  }

  /** The app's name, or "Untitled app" while it has none. */
  setName(name: string | undefined): void {
    const shown = name === undefined || name.trim() === "" ? HEADER_WORDS.untitled : name;
    if (this.name.textContent !== shown) this.name.textContent = shown;
  }

  /** Names the workflow, with Resume beside it when paused and the switch back when manual. */
  setWorkflow(workflow: Workflow): void {
    this.workflow = workflow;
    this.root.dataset.workflow = workflow;
    this.workflowName.textContent = HEADER_WORDS[workflow];
    this.resumeButton.hidden = workflow !== "paused";
    this.toDialogButton.hidden = workflow !== "manual";
    this.switchItem.textContent = workflow === "manual" ? HEADER_WORDS.toDialog : HEADER_WORDS.toManual;
  }

  /** Wires a menu entry; with no action it is shown dimmed and does nothing. */
  setMenuAction(entry: MenuEntry, act: (() => void) | undefined): void {
    if (act === undefined) this.actions.delete(entry);
    else this.actions.set(entry, act);
    this.refreshEntries();
  }

  /** A note under a menu entry, saying why it does nothing; `undefined` takes it away. */
  setMenuNote(entry: MenuEntry, note: string | undefined): void {
    const item = this.entries.get(entry);
    const li = item?.parentElement;
    if (item === undefined || li == null) return;
    let el = li.querySelector<HTMLElement>(":scope > .header-menu-note");
    if (note === undefined) {
      el?.remove();
      item.removeAttribute("aria-describedby");
      return;
    }
    if (el === null) {
      el = li.appendChild(element("span", "header-menu-note"));
      el.id = newId("menu-note");
      item.setAttribute("aria-describedby", el.id);
    }
    el.textContent = note;
  }

  /** Gives focus to the button that brings the dialog back: Resume when paused, the switch when manual. */
  focusReturn(): void {
    if (this.workflow === "paused") this.resumeButton.focus();
    else if (this.workflow === "manual") this.toDialogButton.focus();
  }

  private refreshEntries(): void {
    for (const [entry, item] of this.entries) {
      if (this.actions.has(entry)) item.removeAttribute("aria-disabled");
      else item.setAttribute("aria-disabled", "true");
    }
  }

  private button(className: string, label: string, act: () => void): HTMLButtonElement {
    const el = element("button", className, label);
    el.type = "button";
    el.addEventListener("click", act);
    return el;
  }

  private item(label: string, act: () => void): HTMLButtonElement {
    const li = this.menu.appendChild(element("li"));
    li.setAttribute("role", "none");
    const el = li.appendChild(element("button", "header-menu-item", label));
    el.type = "button";
    el.setAttribute("role", "menuitem");
    el.tabIndex = -1;
    el.addEventListener("click", () => {
      if (el.getAttribute("aria-disabled") === "true") return;
      this.close(true);
      act();
    });
    return el;
  }

  private items(): HTMLElement[] {
    return [...this.menu.querySelectorAll<HTMLElement>('[role="menuitem"]')];
  }

  private toggle(): void {
    if (this.menu.hidden) this.open(0);
    else this.close(true);
  }

  /** Opens the menu with focus on the entry at `at` (-1: the last). */
  private open(at: number): void {
    this.menu.hidden = false;
    this.menuButton.setAttribute("aria-expanded", "true");
    const items = this.items();
    items.at(at)?.focus();
  }

  private close(refocus: boolean): void {
    if (this.menu.hidden) return;
    this.menu.hidden = true;
    this.menuButton.setAttribute("aria-expanded", "false");
    if (refocus) this.menuButton.focus();
  }

  private menuKey(event: KeyboardEvent): void {
    const items = this.items();
    const at = items.indexOf(document.activeElement as HTMLElement);
    const move = (to: number): void => {
      event.preventDefault();
      items[(to + items.length) % items.length]?.focus();
    };
    if (event.key === "ArrowDown") move(at + 1);
    else if (event.key === "ArrowUp") move(at - 1);
    else if (event.key === "Home") move(0);
    else if (event.key === "End") move(items.length - 1);
    else if (event.key === "Escape") {
      event.preventDefault();
      this.close(true);
    } else if (event.key === "Tab") this.close(false);
  }
}

function elementOf<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  return element(tag, className, text);
}
