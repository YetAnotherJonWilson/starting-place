/**
 * The dialog card (`builder/ui-spec.md` § 1 items 5 and 15, in appspec-design): one card of
 * a question's run, drawn from what the run returns (`src/templates/cards.ts`).
 *
 * Every word on the card comes from the card: its title and counter, the question, the
 * explanation, the quoted answer, each control's words and the button's label. Each control
 * is drawn by its kind's module (`./controls/`). The card's answer is what its controls
 * give, keyed by each control's key, or, when the person chose a way out, that way out's
 * value alone.
 *
 * The bottom row holds Back, Skip for now and the card's button, with Pause and Exit to manual
 * as links under it (§ 1 item 5). A step the engine refused shows the failure strip under the
 * body, the answer kept in it, and the button becomes Retry (§ 1 item 13). Those shared words
 * come from `src/templates/page-words.ts`.
 */

import type { Problem } from "../engine/engine";
import type { Card, CardAnswer } from "../templates";
import { CARD_WORDS } from "../templates/page-words";
import { drawControl, type ControlView } from "./controls";
import { element, newId } from "./controls/dom";

/** What a drawn card does with the person's moves. */
export interface CardHandlers {
  /** The card answer given on this card before, shown again (Back). */
  initial?: CardAnswer;
  /** Draws Back: there is an earlier card in this run. */
  canGoBack: boolean;
  next(answer: CardAnswer): void;
  back(): void;
  /** Sends a skip; drawn as Skip for now unless the card shows none or the strip is up. */
  skip?: () => void;
  /** The records of the step last sent from this card, refused: the strip shows them and the button reads Retry. */
  failure?: readonly Problem[];
  /** The links under the bottom row; each is drawn when given. */
  pause?: () => void;
  exitToManual?: () => void;
}

/** Fills the card element with one card; the button cannot be used until the card is answered. */
export function fillCard(el: HTMLElement, card: Card, handlers: CardHandlers): void {
  el.replaceChildren();
  el.dataset.step = card.step;
  if (card.wide === true) el.dataset.wide = "";
  else delete el.dataset.wide;
  el.append(element("div", "card-arrow"));

  const top = element("p", "card-title");
  top.id = newId("card-title");
  top.append(element("span", undefined, card.title));
  if (card.counter !== undefined) top.append(element("b", undefined, card.counter));
  const prompt = element("h2", "card-prompt", card.prompt);
  prompt.id = newId("card-prompt");
  el.append(top, prompt);
  el.setAttribute("aria-labelledby", `${top.id} ${prompt.id}`);

  const notes: string[] = [];
  if (card.explanation !== undefined) {
    const note = element("p", "card-note", card.explanation);
    note.id = newId("card-note");
    notes.push(note.id);
    el.append(note);
  }
  const form = element("form");
  form.noValidate = true;
  el.append(form);

  if (card.quote !== undefined) {
    const quote = element("p", "card-quote", `${card.quote.lead} `);
    quote.append(element("i", undefined, `“${card.quote.text}”`));
    form.append(quote);
  }

  const views: ControlView[] = [];
  const update = (): void => {
    button.disabled = answerOf(views) === undefined;
  };
  for (const control of card.controls) {
    const view = drawControl(control, { initial: handlers.initial, prompt: card.prompt, changed: () => update() });
    views.push(view);
    form.append(view.element);
  }

  const failed = handlers.failure !== undefined && handlers.failure.length > 0;
  if (failed) {
    const strip = failureStrip(handlers.failure!);
    notes.push(strip.id);
    form.append(strip);
  }
  if (notes.length > 0) el.setAttribute("aria-describedby", notes.join(" "));
  else el.removeAttribute("aria-describedby");

  const buttons = element("div", "card-buttons");
  if (handlers.canGoBack) {
    const back = element("button", "button", CARD_WORDS.back);
    back.type = "button";
    back.addEventListener("click", () => handlers.back());
    buttons.append(back);
  }
  const skip = handlers.skip;
  if (skip !== undefined && card.noSkip !== true && !failed) {
    const button = element("button", "button", CARD_WORDS.skip);
    button.type = "button";
    button.addEventListener("click", () => skip());
    buttons.append(button);
  }
  const button = element("button", "button primary", failed ? CARD_WORDS.retry : card.button);
  button.type = "submit";
  buttons.append(button);
  form.append(buttons);
  const links = element("div", "card-links");
  for (const [label, act] of [
    [CARD_WORDS.pause, handlers.pause],
    [CARD_WORDS.exitToManual, handlers.exitToManual],
  ] as const) {
    if (act === undefined) continue;
    const link = element("button", "card-link", label);
    link.type = "button";
    link.addEventListener("click", () => act());
    links.append(link);
  }
  if (links.childElementCount > 0) form.append(links);
  update();

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const answer = answerOf(views);
    if (answer !== undefined) handlers.next(answer);
  });
}

/**
 * The failure strip (ui-11 scenario A step 2): what happened, that nothing changed, and each
 * record's reason as the engine returned it. Announced when it appears.
 */
function failureStrip(problems: readonly Problem[]): HTMLElement {
  const strip = element("div", "card-failure");
  strip.id = newId("card-failure");
  strip.setAttribute("role", "alert");
  strip.append(
    element("p", "card-failure-heading", CARD_WORDS.failureHeading),
    element("p", "card-failure-sentence", CARD_WORDS.failureSentence),
  );
  for (const problem of problems) strip.append(element("p", "card-failure-reason", `${problem.where}: ${problem.sentence}`));
  return strip;
}

/** The card's answer, or `undefined` while it is not yet answered. */
function answerOf(views: readonly ControlView[]): CardAnswer | undefined {
  const way = views.find((view) => view.chosenWayOut?.() === true);
  if (way !== undefined) return way.value();
  const answer: CardAnswer = {};
  let any = false;
  for (const view of views) {
    const value = view.value();
    if (value === undefined) {
      if (view.required) return undefined;
      continue;
    }
    Object.assign(answer, value);
    any = true;
  }
  return any ? answer : undefined;
}

/** The controls in the card that Tab can reach, in order. */
function reachable(card: HTMLElement): HTMLElement[] {
  return [...card.querySelectorAll<HTMLElement>("input, textarea, select, button")].filter(
    (el) => !(el as HTMLInputElement).disabled && el.tabIndex >= 0 && el.getClientRects().length > 0,
  );
}

/**
 * Keeps focus in the card while it is open (§ 1 item 5): Tab from the last control goes to
 * the first, and back from the first to the last. A radio group is one stop.
 */
export function holdFocus(card: HTMLElement): void {
  card.addEventListener("keydown", (event) => {
    if (event.key !== "Tab" || card.hidden) return;
    const stops = reachable(card).filter(
      (el) => !(el instanceof HTMLInputElement && el.type === "radio") || isGroupStop(el),
    );
    const first = stops[0];
    const last = stops[stops.length - 1];
    if (first === undefined || last === undefined) return;
    const active = document.activeElement;
    if (event.shiftKey && (active === first || active === card)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  });
}

/** The radio of its group Tab stops on: the checked one, or the first enabled one when none is checked. */
function isGroupStop(radio: HTMLInputElement): boolean {
  const group = [...document.querySelectorAll<HTMLInputElement>(`input[type="radio"][name="${radio.name}"]`)].filter(
    (el) => !el.disabled,
  );
  const checked = group.find((el) => el.checked);
  return checked === undefined ? group[0] === radio : checked === radio;
}

/** A length token of the theme, in pixels. */
function token(el: HTMLElement, name: string): number {
  return parseFloat(getComputedStyle(el).getPropertyValue(name)) || 0;
}

/**
 * Places the card: centered, or beside `beside` (an item, or its region) on its right, on
 * its left when the right has no room, and over it with no arrow when neither side has
 * (§ 1 item 5). A card may overlap the neighboring region but never the active one, so when
 * neither side has room for the card's full width, it narrows to fit the roomier side, down
 * to the plain card's width; only when even that does not fit does it sit over the item.
 */
export function placeCard(card: HTMLElement, centered: boolean, beside: HTMLElement | undefined, within: HTMLElement): void {
  card.dataset.place = centered ? "centered" : "beside";
  // The width is touched only when it changes, so placing again does not resize the card
  // and wake the observers that place it.
  const narrow = (to: number | undefined): void => {
    const now = card.style.getPropertyValue("inline-size");
    const want = to === undefined ? "" : `${to}px`;
    if (now === want) return;
    if (to === undefined) card.style.removeProperty("inline-size");
    else card.style.setProperty("inline-size", want);
  };
  if (centered || beside === undefined) {
    narrow(undefined);
    card.style.removeProperty("inset-inline-start");
    card.style.removeProperty("inset-block-start");
    delete card.dataset.side;
    return;
  }
  const gap = token(card, "--card-offset");
  const lift = token(card, "--arrow-top") - token(card, "--arrow-size");
  const area = within.getBoundingClientRect();
  const next = beside.getBoundingClientRect();
  // The card's own width, from its tokens, whether or not it is narrowed now.
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  const width = Math.min(token(card, card.dataset.wide === undefined ? "--card-w" : "--card-w-wide"), area.width - 2 * token(card, "--space-2") * rem);
  const rightAt = next.right - area.left + gap;
  const rightRoom = area.width - gap - rightAt;
  const leftRoom = next.left - area.left - 2 * gap;
  let left: number;
  let side: string;
  let narrowed: number | undefined;
  if (width <= rightRoom) {
    left = rightAt;
    side = "right";
  } else if (width <= leftRoom) {
    left = leftRoom + gap - width;
    side = "left";
  } else if (Math.max(rightRoom, leftRoom) >= token(card, "--card-w")) {
    narrowed = Math.floor(Math.max(rightRoom, leftRoom));
    side = rightRoom >= leftRoom ? "right" : "left";
    left = side === "right" ? rightAt : gap;
  } else {
    left = Math.max(0, Math.min(next.left - area.left, area.width - width));
    side = "none";
  }
  narrow(narrowed);
  const top = Math.max(gap, next.top - area.top - lift);
  card.dataset.side = side;
  card.style.setProperty("inset-inline-start", `${left}px`);
  card.style.setProperty("inset-block-start", `${top}px`);
}
