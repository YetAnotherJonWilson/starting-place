/**
 * What every control kind's drawing gives the card (`src/templates/cards.ts` holds the
 * kinds; `./index.ts` is the one table of their drawings).
 */

import type { CardAnswer, Control } from "../../templates";

/** A control as drawn on a card. */
export interface ControlView {
  element: HTMLElement;
  /** The card cannot go on until this control gives its value. */
  required: boolean;
  /** The part of the card's answer this control gives, or `undefined` while it gives none. */
  value(): CardAnswer | undefined;
  /** True when the control is a way out and the person chose it: its value is then the card's whole answer. */
  chosenWayOut?(): boolean;
}

/** What a drawing is handed besides its control. */
export interface ControlContext {
  /** The card answer given on this card before (Back), to show again. */
  initial: CardAnswer | undefined;
  /** The card's question: the name of a control that has no label of its own. */
  prompt: string;
  /** Called whenever the control's value may have changed. */
  changed(): void;
}

/** Draws one kind of control. */
export type Draw<C extends Control> = (control: C, context: ControlContext) => ControlView;
