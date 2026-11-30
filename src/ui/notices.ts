/**
 * The banner under the header (`builder/ui-spec.md` § 1 items 13 and 21, in appspec-design;
 * `mockups/ui-11-notices.html` scenario C): one sentence, a smaller one after it, and one button
 * right after the text. In the error color, with Reload, for a failure the page did not expect;
 * in the warning color, with Try now, while the network is gone. A refused answer never shows
 * here: it is the card's failure strip (`./card.ts`). Words come from `src/templates/page-words.ts`.
 */

import { BANNER_WORDS, type BannerWords } from "../templates/page-words";
import { element } from "./controls/dom";

export class Banner {
  private shown: BannerWords | undefined;

  constructor(private readonly root: HTMLElement) {
    root.classList.add("banner");
    root.setAttribute("role", "alert");
    root.hidden = true;
  }

  /** Shows the banner's words with its button doing `act`; an error is not covered by a warning. */
  show(words: BannerWords, act: () => void): void {
    if (this.shown?.tone === "error" && words.tone !== "error") return;
    this.shown = words;
    this.root.dataset.tone = words.tone;
    const mark = element("span", "banner-mark", words.mark);
    mark.setAttribute("aria-hidden", "true");
    const message = element("p", "banner-message", `${words.sentence} `);
    message.append(element("small", undefined, words.detail));
    const button = element("button", "button", words.action);
    button.type = "button";
    button.addEventListener("click", act);
    this.root.replaceChildren(mark, message, button);
    this.root.hidden = false;
  }

  /** Takes the banner away when it shows `words`. */
  hide(words: BannerWords): void {
    if (this.shown !== words) return;
    this.shown = undefined;
    this.root.hidden = true;
    this.root.replaceChildren();
    delete this.root.dataset.tone;
  }
}

let watched: Banner | undefined;

/** The page's banner, once `watchPage` watches it; saving shows the network banner on it (`./saving.ts`). */
export function pageBanner(): Banner | undefined {
  return watched;
}

/** The browser's own report of a resize settling late: no failure of the page. */
const HARMLESS = /ResizeObserver loop/;

/**
 * Watches the page: an error nothing caught, or a promise refused with nothing to take the
 * refusal, shows the error banner with Reload; the network going shows the warning banner, and
 * its coming back takes it away. Try now looks again and takes the banner away if the network is
 * back.
 */
export function watchPage(banner: Banner): void {
  watched = banner;
  const failed = (): void => banner.show(BANNER_WORDS.unexpected, () => location.reload());
  window.addEventListener("error", (event) => {
    if (HARMLESS.test(event.message ?? "")) return;
    failed();
  });
  window.addEventListener("unhandledrejection", failed);
  const offline = (): void =>
    banner.show(BANNER_WORDS.offline, () => {
      if (navigator.onLine) banner.hide(BANNER_WORDS.offline);
    });
  window.addEventListener("offline", offline);
  window.addEventListener("online", () => banner.hide(BANNER_WORDS.offline));
  if (!navigator.onLine) offline();
}
