/**
 * A choice drawn as tiles (`TilesControl`; scenario B of `mockups/ui-09-question-cards.html`):
 * a filter box, the tiles in a grid under their header, then the rows below the grid, all
 * one pick. Typing in the filter hides the tiles whose words do not hold what is typed.
 */

import type { ChoiceOption, TilesControl } from "../../templates";
import { element, newId, sameValue } from "./dom";
import type { Draw } from "./types";

export const drawTiles: Draw<TilesControl> = (control, { initial, prompt, changed }) => {
  const group = element("fieldset", "card-options card-tiles");
  group.setAttribute("aria-label", prompt);
  const name = newId("card-choice");
  const radios: { input: HTMLInputElement; value: unknown }[] = [];

  const filter = element("input", "card-filter");
  filter.type = "search";
  filter.placeholder = control.filterLabel;
  filter.setAttribute("aria-label", control.filterLabel);
  group.append(filter);

  const row = (option: ChoiceOption, className: string): HTMLLabelElement => {
    const label = element("label", className);
    if (option.wayOut === true) label.classList.add("is-way-out");
    const input = element("input");
    input.type = "radio";
    input.name = name;
    if (option.disabled === true) {
      input.disabled = true;
      label.classList.add("is-disabled");
    }
    label.append(input, element("span", undefined, option.label));
    if (option.secondLine !== undefined) {
      const second = element("small", undefined, option.secondLine);
      second.id = newId("card-second");
      second.setAttribute("aria-hidden", "true");
      input.setAttribute("aria-describedby", second.id);
      label.append(second);
    }
    if (option.disabled !== true && initial !== undefined && sameValue(initial[control.key], option.value)) input.checked = true;
    input.addEventListener("change", changed);
    radios.push({ input, value: option.value });
    return label;
  };

  const grid = element("div", "card-grid");
  const tiles: { label: HTMLLabelElement; words: string }[] = [];
  for (const option of control.tiles) {
    const label = row(option, "option tile");
    tiles.push({ label, words: `${option.label} ${option.secondLine ?? ""}`.toLowerCase() });
    grid.append(label);
  }
  if (control.header !== undefined) {
    const header = element("div", "card-header", control.header);
    header.id = newId("card-section");
    grid.setAttribute("role", "group");
    grid.setAttribute("aria-labelledby", header.id);
    group.append(header);
  }
  group.append(grid);

  filter.addEventListener("input", () => {
    const typed = filter.value.trim().toLowerCase();
    for (const tile of tiles) tile.label.hidden = typed !== "" && !tile.words.includes(typed);
  });

  for (const section of control.after) {
    let holder: HTMLElement = group;
    if (section.header !== undefined) {
      const header = element("div", "card-header", section.header);
      header.id = newId("card-section");
      holder = element("div", "card-section");
      holder.setAttribute("role", "group");
      holder.setAttribute("aria-labelledby", header.id);
      holder.append(header);
      group.append(holder);
    }
    for (const option of section.options) holder.append(row(option, "option"));
  }

  return {
    element: group,
    required: true,
    value: () => {
      const picked = radios.find((radio) => radio.input.checked);
      return picked === undefined ? undefined : { [control.key]: picked.value as never };
    },
  };
};
