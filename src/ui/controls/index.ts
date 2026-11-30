/**
 * The one table of control kinds: each kind of `Control` (`src/templates/cards.ts`) and its
 * drawing, one module per kind. The type check keeps the table complete, so a kind added
 * to `Control` is not drawable until its drawing is registered here.
 */

import type { Control } from "../../templates";
import { drawBox } from "./box";
import { drawChips } from "./chips";
import { drawChoice } from "./choice";
import { drawForm } from "./form";
import { drawInlaySearch } from "./inlay-search";
import { drawItems } from "./items";
import { drawLine } from "./line";
import { drawRepeat } from "./repeat";
import { drawSearch } from "./search";
import { drawTable } from "./table";
import { drawTiles } from "./tiles";
import type { ControlContext, ControlView, Draw } from "./types";
import { drawWayOut } from "./way-out";

const DRAWINGS: { [K in Control["kind"]]: Draw<Extract<Control, { kind: K }>> } = {
  choice: drawChoice,
  line: drawLine,
  box: drawBox,
  "way-out": drawWayOut,
  repeat: drawRepeat,
  items: drawItems,
  tiles: drawTiles,
  form: drawForm,
  search: drawSearch,
  table: drawTable,
  "inlay-search": drawInlaySearch,
  chips: drawChips,
};

/** Draws a control of any kind. */
export function drawControl(control: Control, context: ControlContext): ControlView {
  const draw = DRAWINGS[control.kind] as Draw<Control>;
  return draw(control, context);
}

export type { ControlView } from "./types";
