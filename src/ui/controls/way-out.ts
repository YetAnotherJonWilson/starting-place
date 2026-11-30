/** A way out drawn on its own, dashed (`WayOutControl`; T2's "That's everything"). */

import type { WayOutControl } from "../../templates";
import { sameValue, wayOutButton } from "./dom";
import type { Draw } from "./types";

export const drawWayOut: Draw<WayOutControl> = (control, { initial, changed }) => {
  const way = wayOutButton(control.label, control.secondLine, changed);
  if (initial !== undefined && sameValue(initial, control.value)) way.press(true);
  return {
    element: way.button,
    required: false,
    value: () => (way.pressed() ? control.value : undefined),
    chosenWayOut: () => way.pressed(),
  };
};
