/**
 * The finished card (`builder/ui-spec.md` § 1 item 7, in appspec-design; `mockups/ui-28-finished-card.html`
 * scene 1): a heading and one sentence, centered; under them Back, "Change something" and
 * Generate, and Close as a link. Its words come from `finishedCard` (`src/templates/finished.ts`)
 * and Back's from `src/templates/page-words.ts`; the UI types none of them.
 */

import type { BuiltCard, FinishedCard } from "../templates";
import { CARD_WORDS } from "../templates/page-words";
import { element, newId } from "./controls/dom";

/** What the finished card's buttons and link do. */
export interface FinishedHandlers {
  /** Back to the last question, its answer shown; Back is dimmed when there is none. */
  back?: () => void;
  /** The manual workflow (§ 1 item 16). */
  changeSomething(): void;
  generate(): void;
  /** Close: the pause every card has. */
  close(): void;
}

/** Fills the card element with the finished card. */
export function fillFinishedCard(el: HTMLElement, card: FinishedCard, handlers: FinishedHandlers): void {
  el.replaceChildren();
  el.dataset.step = "finished";
  delete el.dataset.wide;
  delete el.dataset.built;
  const heading = element("h2", "card-prompt", card.heading);
  heading.id = newId("finished-heading");
  const sentence = element("p", "card-note", card.sentence);
  sentence.id = newId("finished-sentence");
  el.setAttribute("aria-labelledby", heading.id);
  el.setAttribute("aria-describedby", sentence.id);

  const buttons = element("div", "card-buttons");
  const back = button("button", CARD_WORDS.back, handlers.back);
  back.disabled = handlers.back === undefined;
  const spacer = element("span", "card-spacer");
  buttons.append(back, spacer, button("button", card.changeSomething, handlers.changeSomething), button("button primary", card.generate, handlers.generate));

  const links = element("div", "card-links");
  links.append(button("card-link", card.close, handlers.close));
  el.append(heading, sentence, buttons, links);
}

function button(className: string, label: string, act: (() => void) | undefined): HTMLButtonElement {
  const el = element("button", className, label);
  el.type = "button";
  if (act !== undefined) el.addEventListener("click", act);
  return el;
}

/** What the built card's buttons and link do. */
export interface BuiltHandlers {
  back?: () => void;
  changeSomething(): void;
  /** Update: the generate dialog, offered only when the app has changed since it was built. */
  update(): void;
  close(): void;
}

/**
 * Fills the card element with the card of a built app (ui-28 scene 2, as stage 4 draws it):
 * the heading, the sentence and Update when the app has changed since it was built, the
 * address row with its link when the app has an address, and the wider card.
 */
export function fillBuiltCard(el: HTMLElement, card: BuiltCard, address: string | undefined, handlers: BuiltHandlers): void {
  el.replaceChildren();
  el.dataset.step = "finished";
  el.dataset.built = "";
  delete el.dataset.wide;
  const heading = element("h2", "card-prompt", card.heading);
  heading.id = newId("finished-heading");
  el.setAttribute("aria-labelledby", heading.id);
  el.removeAttribute("aria-describedby");
  el.append(heading);
  if (card.sentence !== undefined) {
    const sentence = element("p", "card-note", card.sentence);
    sentence.id = newId("finished-sentence");
    el.setAttribute("aria-describedby", sentence.id);
    el.append(sentence);
  }
  if (address !== undefined) {
    const box = element("div", "generate-result");
    const row = element("div", "generate-result-row");
    const link = element("a", "generate-open", `${card.openApp} ›`);
    link.href = `${location.protocol}//${address}`;
    link.target = "_blank";
    link.rel = "noopener";
    row.append(element("strong", undefined, card.atAddress), element("code", "generate-address", address), link);
    box.append(row);
    el.append(box);
  }
  const buttons = element("div", "card-buttons");
  const back = button("button", CARD_WORDS.back, handlers.back);
  back.disabled = handlers.back === undefined;
  buttons.append(back, element("span", "card-spacer"), button("button", card.changeSomething, handlers.changeSomething));
  if (card.update !== undefined) buttons.append(button("button primary", card.update, handlers.update));
  const links = element("div", "card-links");
  links.append(button("card-link", card.close, handlers.close));
  el.append(buttons, links);
}
