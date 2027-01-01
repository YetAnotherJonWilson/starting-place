/**
 * The links to the privacy page (`./privacy.ts`): on the opening card, the sign-in card and in both of the
 * header's menus. They open a new tab, since some sit where an answer or a handle is half typed.
 */

import { PRIVACY_WORDS as W } from "../templates/privacy-words";
import { element } from "./controls/dom";
import { PRIVACY } from "./routes";

/** A link to the privacy page. */
export function privacyLink(className?: string): HTMLAnchorElement {
  const link = element("a", className, W.link);
  link.href = PRIVACY;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  return link;
}

/** The link as the small line that ends a card. */
export function privacyLine(): HTMLElement {
  const line = element("p", "sheet-fine");
  line.append(privacyLink());
  return line;
}

/** The link as a menu's entry. A link is not pressed by Space as a button is, so Space is handled here. */
export function privacyMenuItem(): HTMLAnchorElement {
  const link = privacyLink("header-menu-item");
  link.setAttribute("role", "menuitem");
  link.tabIndex = -1;
  link.addEventListener("keydown", (event) => {
    if (event.key !== " ") return;
    event.preventDefault();
    link.click();
  });
  return link;
}
