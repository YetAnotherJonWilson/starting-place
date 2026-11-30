/**
 * The place the landing's cards, the sign-in card and the not-found page are shown
 * (`builder/ui-spec.md` § 1 items 1 and 2, in appspec-design; `mockups/ui-17-tour-owner-header.html`
 * scene 9, `.veil` and `.sheet`): one card at a time, centered over a muted backdrop. Behind it
 * is either the plain backdrop, with the landing's header (the tool's name, and Sign in for a
 * person not signed in, `notes/experiment-log.md` entry 31), or the builder, muted and out of
 * reach, with the builder's own header.
 */

import { LANDING_WORDS } from "../templates/landing-words";
import { element } from "./controls/dom";
import { pageAccount } from "./account";
import { landingAccount } from "./header-account";

function byId(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (el === null) throw new Error(`the page has no #${id}`);
  return el;
}

/** What the landing's header holds: the name and Sign in, or the name alone. */
export type LandingHeader = "sign-in" | "name";

let headerSignIn: (() => void) | undefined;

/** What the landing header's Sign in does. */
export function onHeaderSignIn(fn: () => void): void {
  headerSignIn = fn;
}

function drawLandingHeader(holds: LandingHeader): void {
  const header = byId("landing-header");
  const name = element("p", "header-name", LANDING_WORDS.toolName);
  const parts: HTMLElement[] = [name, element("div", "header-spacer")];
  if (holds === "sign-in") {
    const button = element("button", "button", LANDING_WORDS.signIn);
    button.type = "button";
    button.addEventListener("click", () => headerSignIn?.());
    parts.push(button);
  } else if (pageAccount() !== undefined) {
    // Signed in: the handle and its menu, as in the builder's header.
    parts.push(landingAccount());
  }
  header.replaceChildren(...parts);
}

/**
 * Shows one card. Over the backdrop the workspace and the builder's header are hidden and the
 * landing's header shows; over the builder both stay, muted and out of reach.
 */
export function showSheet(card: HTMLElement, place: { behind: "backdrop"; header: LandingHeader } | { behind: "builder" }): void {
  const sheet = byId("sheet");
  const workspace = byId("workspace");
  const builderHeader = byId("page-header");
  const landingHeader = byId("landing-header");
  sheet.replaceChildren(card);
  sheet.hidden = false;
  sheet.dataset.behind = place.behind;
  if (place.behind === "backdrop") {
    drawLandingHeader(place.header);
    landingHeader.hidden = false;
    workspace.hidden = true;
    builderHeader.hidden = true;
  } else {
    landingHeader.hidden = true;
    workspace.hidden = false;
    builderHeader.hidden = false;
    workspace.inert = true;
    builderHeader.inert = true;
  }
}

/** The card goes, and the builder is in reach again, its header as its own card leaves it. */
export function hideSheet(): void {
  const sheet = byId("sheet");
  const workspace = byId("workspace");
  const builderHeader = byId("page-header");
  sheet.hidden = true;
  sheet.replaceChildren();
  delete sheet.dataset.behind;
  byId("landing-header").hidden = true;
  workspace.hidden = false;
  builderHeader.hidden = false;
  workspace.inert = false;
  // The workspace keeps its header out of reach while its own card is open (`./workspace.ts`).
  builderHeader.inert = workspace.dataset.card !== undefined;
}
