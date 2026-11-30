/**
 * An ordered pick drawn as chips (`ChipsControl`; scenario B's slots card in
 * `mockups/ui-09-question-cards.html`): under the label, the picked items in their order, each
 * a chip whose button removes it, then a chip button per item still to pick. Gives the ids in
 * the order picked.
 */

import type { ChipsControl } from "../../templates";
import { element, newId } from "./dom";
import type { Draw } from "./types";

function fill(template: string, label: string): string {
  return template.replace("{label}", label);
}

export const drawChips: Draw<ChipsControl> = (control, { initial, changed }) => {
  const group = element("div", "card-chips");
  group.setAttribute("role", "group");
  const header = element("div", "card-header", control.label);
  header.id = newId("card-chips");
  group.setAttribute("aria-labelledby", header.id);
  const pickedRow = element("div", "card-chip-row");
  const offerRow = element("div", "card-chip-row");
  group.append(header, pickedRow, offerRow);

  const known = new Set(control.items.map((i) => i.id));
  const given = initial?.[control.key];
  let picked: string[] = Array.isArray(given) ? given.filter((id): id is string => typeof id === "string" && known.has(id)) : [];
  const labelOf = (id: string): string => control.items.find((i) => i.id === id)?.label ?? id;

  /** Draws both rows; `focus` names the button to focus after a press, so keys keep their place. */
  const draw = (focus?: { row: "picked" | "offer"; index: number }): void => {
    pickedRow.replaceChildren(
      ...picked.map((id) => {
        const chip = element("button", "card-chip is-picked");
        chip.type = "button";
        chip.append(element("span", undefined, labelOf(id)), element("span", "card-chip-mark", "✕"));
        chip.setAttribute("aria-label", fill(control.remove, labelOf(id)));
        chip.addEventListener("click", () => {
          const at = picked.indexOf(id);
          picked = picked.filter((p) => p !== id);
          draw(picked.length > 0 ? { row: "picked", index: Math.min(at, picked.length - 1) } : { row: "offer", index: 0 });
          changed();
        });
        return chip;
      }),
    );
    const full = control.max !== undefined && picked.length >= control.max;
    const offered = control.items.filter((i) => !picked.includes(i.id));
    offerRow.replaceChildren(
      ...offered.map((item, index) => {
        const chip = element("button", "card-chip is-offered");
        chip.type = "button";
        chip.append(element("span", "card-chip-mark", "+"), element("span", undefined, item.label));
        chip.setAttribute("aria-label", fill(control.add, item.label));
        chip.disabled = full;
        chip.addEventListener("click", () => {
          picked = [...picked, item.id];
          const left = offered.length - 1;
          const nowFull = control.max !== undefined && picked.length >= control.max;
          draw(left > 0 && !nowFull ? { row: "offer", index: Math.min(index, left - 1) } : { row: "picked", index: picked.length - 1 });
          changed();
        });
        return chip;
      }),
    );
    if (focus !== undefined) {
      const row = focus.row === "picked" ? pickedRow : offerRow;
      (row.children[focus.index] as HTMLElement | undefined)?.focus();
    }
  };
  draw();

  return {
    element: group,
    required: true,
    value: () => (picked.length >= control.min ? { [control.key]: [...picked] } : undefined),
  };
};
