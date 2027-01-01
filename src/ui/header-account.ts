/**
 * The builder header's saving and account parts (`builder/ui-spec.md` § 1 *Across every screen*
 * and item 10, § 7 item 1 point 3, in appspec-design; `mockups/ui-04-layout-d.html` `.back`,
 * `.sep`). Signed in: at the far left "← Dashboard" and a thin slash before the app's name, a
 * plain link to the root; at the right the handle, opening a small menu: the link to the privacy
 * page, then Sign out. Not signed in: Sign in at the right, reading "Signing in" with a spinner while a sign-in
 * is under way, and no way back. Save to PDS in ☰ saves now; for a person not signed in it is
 * dimmed, its note saying it needs a sign-in. The saved mark is `./save-mark.ts`.
 *
 * The handle's menu is a menu button, as ☰ is: Enter, Space or the down arrow opens it on its
 * first entry, the up arrow on its last; Escape closes it and gives focus back; Tab closes it.
 */

import { loadRecord } from "../engine/record";
import { openedGenerated } from "./generated";
import { HEADER_WORDS, SAVE_WORDS } from "../templates/page-words";
import { LANDING_WORDS } from "../templates/landing-words";
import { accountState, onAccountChange } from "./account";
import { element, newId } from "./controls/dom";
import { privacyMenuItem } from "./privacy-link";
import { SaveMark } from "./save-mark";
import { ROOT } from "./routes";
import { currentSaver, onSaver, savingToRepo } from "./saving";
import type { BrowserSession } from "./session";
import type { Frame } from "./workspace";

export function wireHeaderAccount(frame: Frame, session: BrowserSession): void {
  const { header } = frame;
  const mark = new SaveMark(header.slots.mark, header.root, async (saver) => {
    let got;
    try {
      got = await saver.reload();
    } catch (e) {
      return e instanceof Error ? e.message : String(e);
    }
    if (got === "missing") return SAVE_WORDS.reloadMissing;
    if (!("record" in got)) return got.unreadable;
    const opened = loadRecord(got.record);
    if (!opened.opened) return opened.problems[0]?.sentence;
    session.open(opened.engine, opened.generated);
    openedGenerated(session);
    frame.redraw();
    return undefined;
  });

  const save = (): void => {
    const repo = savingToRepo();
    header.setMenuAction("save", repo ? () => void currentSaver()?.saveNow() : undefined);
    header.setMenuNote("save", repo ? undefined : HEADER_WORDS.saveNeedsSignIn);
  };
  onSaver((saver) => {
    mark.bind(saver);
    save();
  });

  const back = header.slots.back;
  const link = element("a", "header-back");
  link.href = ROOT;
  const arrow = link.appendChild(element("span", "header-back-arrow", "←"));
  arrow.setAttribute("aria-hidden", "true");
  link.append(element("span", "header-back-label", SAVE_WORDS.dashboard));
  const slash = element("span", "header-sep", "/");
  slash.setAttribute("aria-hidden", "true");
  back.append(link, slash);

  const account = new AccountControl(header.slots.account);
  const draw = (): void => {
    const state = accountState();
    back.hidden = state.account === undefined;
    account.draw(state.account?.handle, state.signOut, state.signIn, state.signingIn);
    save();
  };
  onAccountChange(draw);
  draw();
}

let landing: HTMLElement | undefined;

/**
 * The handle and its menu for the landing's header over the backdrop (the dashboard's): the same
 * menu as the builder's, shown only while signed in. One element, put back each time the
 * landing's header is drawn (`./sheet.ts`).
 */
export function landingAccount(): HTMLElement {
  if (landing === undefined) {
    const slot = element("div", "header-slot header-account-slot");
    const control = new AccountControl(slot);
    const draw = (): void => {
      const state = accountState();
      control.draw(state.account?.handle, state.signOut, undefined, false);
    };
    onAccountChange(draw);
    draw();
    landing = slot;
  }
  return landing;
}

/** The handle and its menu, or Sign in. */
class AccountControl {
  private readonly signInButton: HTMLButtonElement;
  private readonly handleButton: HTMLButtonElement;
  private readonly menu: HTMLElement;
  private readonly signOutItem: HTMLButtonElement;
  private signOut: (() => void) | undefined;
  private signIn: (() => void) | undefined;
  private signingIn = false;

  constructor(private readonly slot: HTMLElement) {
    this.signInButton = slot.appendChild(element("button", "button header-sign-in"));
    this.signInButton.type = "button";
    this.signInButton.addEventListener("click", () => {
      if (!this.signingIn) this.signIn?.();
    });

    const holder = slot.appendChild(element("div", "header-account"));
    this.handleButton = holder.appendChild(element("button", "button header-handle"));
    this.handleButton.type = "button";
    this.handleButton.setAttribute("aria-haspopup", "menu");
    this.handleButton.setAttribute("aria-expanded", "false");
    this.menu = holder.appendChild(element("ul", "header-menu-list"));
    this.menu.id = newId("account-menu");
    this.menu.setAttribute("role", "menu");
    this.menu.setAttribute("aria-label", SAVE_WORDS.accountMenu);
    this.menu.hidden = true;
    this.handleButton.setAttribute("aria-controls", this.menu.id);
    const privacy = this.menu.appendChild(element("li"));
    privacy.setAttribute("role", "none");
    privacy.appendChild(privacyMenuItem()).addEventListener("click", () => this.close(true));
    const li = this.menu.appendChild(element("li"));
    li.setAttribute("role", "none");
    this.signOutItem = li.appendChild(element("button", "header-menu-item", SAVE_WORDS.signOut));
    this.signOutItem.type = "button";
    this.signOutItem.setAttribute("role", "menuitem");
    this.signOutItem.tabIndex = -1;
    this.signOutItem.addEventListener("click", () => {
      this.close(true);
      this.signOut?.();
    });

    this.handleButton.addEventListener("click", () => (this.menu.hidden ? this.open(0) : this.close(true)));
    this.handleButton.addEventListener("keydown", (event) => {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        this.open(event.key === "ArrowDown" ? 0 : -1);
      }
    });
    this.menu.addEventListener("keydown", (event) => {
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
    });
    this.menu.addEventListener("focusout", (event) => {
      const to = event.relatedTarget;
      if (!(to instanceof Node) || (!this.menu.contains(to) && to !== this.handleButton)) this.close(false);
    });
    document.addEventListener("pointerdown", (event) => {
      if (!this.menu.hidden && event.target instanceof Node && !holder.contains(event.target)) this.close(false);
    });
  }

  /** Signed in as `handle`, or Sign in when `signIn` is given; nothing otherwise. */
  draw(handle: string | undefined, signOut: (() => void) | undefined, signIn: (() => void) | undefined, signingIn: boolean): void {
    this.signOut = signOut;
    this.signIn = signIn;
    this.signingIn = signingIn;
    const holder = this.handleButton.parentElement!;
    holder.hidden = handle === undefined;
    if (handle !== undefined && this.handleButton.textContent !== handle) this.handleButton.textContent = handle;
    if (handle === undefined) this.close(false);
    this.signInButton.hidden = handle !== undefined || signIn === undefined;
    this.signInButton.replaceChildren();
    if (signingIn) {
      const spinner = element("span", "sheet-spinner");
      spinner.setAttribute("aria-hidden", "true");
      this.signInButton.append(spinner, LANDING_WORDS.signingIn);
      this.signInButton.setAttribute("aria-disabled", "true");
    } else {
      this.signInButton.textContent = LANDING_WORDS.signIn;
      this.signInButton.removeAttribute("aria-disabled");
    }
    this.slot.hidden = this.signInButton.hidden && holder.hidden;
  }

  private items(): HTMLElement[] {
    return [...this.menu.querySelectorAll<HTMLElement>('[role="menuitem"]')];
  }

  private open(at: number): void {
    this.menu.hidden = false;
    this.handleButton.setAttribute("aria-expanded", "true");
    this.items().at(at)?.focus();
  }

  private close(refocus: boolean): void {
    if (this.menu.hidden) return;
    this.menu.hidden = true;
    this.handleButton.setAttribute("aria-expanded", "false");
    if (refocus) this.handleButton.focus();
  }
}
