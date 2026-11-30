/**
 * A box for a sentence (`BoxControl`): the intent's box, and the box pre-filled with the
 * person's own words to cut down (scenarios D and J).
 */

import type { BoxControl } from "../../templates";
import { element, newId } from "./dom";
import type { Draw } from "./types";

export const drawBox: Draw<BoxControl> = (control, { initial, changed }) => {
  const box = element("textarea", "card-box");
  box.id = newId("card-box");
  box.rows = 3;
  // The words are given as the box's own label: named through `aria-labelledby`, Firefox's
  // page crashed when the name was read after an axe scan.
  box.setAttribute("aria-label", control.label);
  const given = initial?.[control.key];
  box.value = typeof given === "string" ? given : (control.prefill ?? "");
  box.addEventListener("input", changed);
  return {
    element: box,
    required: true,
    value: () => (box.value.trim() === "" ? undefined : { [control.key]: box.value }),
  };
};
