/**
 * The privacy page at `/privacy`. It is the same for everyone and is shown before the site asks who is
 * signed in (`./page.ts`), so reading it contacts no one's server. The links to it are `./privacy-link.ts`.
 */

import { PRIVACY_EMAIL, PRIVACY_WORDS as W } from "../templates/privacy-words";
import { LANDING_WORDS } from "../templates/landing-words";
import { element, newId } from "./controls/dom";
import { ROOT } from "./routes";
import { showSheet } from "./sheet";

/** A paragraph or list entry, the address in it a link that starts an email. */
function withEmail<T extends HTMLElement>(el: T, text: string): T {
  const [before, after] = text.split(PRIVACY_EMAIL);
  if (after === undefined) el.textContent = text;
  else {
    const mail = element("a", undefined, PRIVACY_EMAIL);
    mail.href = `mailto:${PRIVACY_EMAIL}`;
    el.append(before!, mail, after);
  }
  return el;
}

export function privacyPage(): void {
  document.title = W.title;
  const page = element("article", "sheet-card is-page");
  const heading = page.appendChild(element("h2", "sheet-heading", W.heading));
  heading.id = newId("privacy");
  heading.tabIndex = -1;
  page.setAttribute("aria-labelledby", heading.id);
  page.append(...W.intro.map((text) => withEmail(element("p"), text)));
  for (const section of W.sections) {
    page.append(element("h3", "sheet-section-heading", section.heading));
    for (const part of section.body) {
      if (typeof part === "string") page.append(withEmail(element("p"), part));
      else page.appendChild(element("ul")).append(...part.map((text) => withEmail(element("li"), text)));
    }
  }
  const back = element("a", "sheet-link-out", LANDING_WORDS.toRoot);
  back.href = ROOT;
  page.append(element("p", "sheet-fine", W.changed));
  page.appendChild(element("p")).append(back);
  showSheet(page, { behind: "backdrop", header: "name" });
  heading.focus();
}
