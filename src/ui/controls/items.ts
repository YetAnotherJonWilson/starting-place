/**
 * A pre-filled list to keep or adjust (`ItemsControl`; T10's proposed menu): each item's
 * name, its label in a line of text where it has one, and two buttons that move it up or
 * down. Gives the items in their order, each `{ id, label? }`.
 */

import type { CardValue, ItemsControl, ListedItem } from "../../templates";
import { element, newId } from "./dom";
import type { Draw } from "./types";

interface Row {
  item: ListedItem;
  label?: string;
}

export const drawItems: Draw<ItemsControl> = (control, { initial, changed }) => {
  const holder = element("div", "card-items");
  const header = element("div", "card-header", control.label);
  header.id = newId("card-items");
  const list = element("ol", "card-items-list");
  list.setAttribute("aria-labelledby", header.id);
  holder.append(header, list);

  // The order and labels given before (Back), else the pre-filled ones.
  const given = initial?.[control.key];
  const byId = new Map(control.items.map((item) => [item.id, item]));
  let rows: Row[] = control.items.map((item) => ({ item, ...(item.label !== undefined ? { label: item.label } : {}) }));
  if (Array.isArray(given)) {
    const back = (given as { id?: CardValue; label?: CardValue }[])
      .map((g) => {
        const item = typeof g.id === "string" ? byId.get(g.id) : undefined;
        if (item === undefined) return undefined;
        return { item, ...(item.label !== undefined ? { label: typeof g.label === "string" ? g.label : item.label } : {}) };
      })
      .filter((row): row is Row => row !== undefined);
    if (back.length === rows.length) rows = back;
  }

  const draw = (focus?: { id: string; which: "up" | "down" }): void => {
    list.replaceChildren();
    rows.forEach((row, index) => {
      const li = element("li", "card-item");
      if (row.label === undefined) li.append(element("span", "card-item-name", row.item.name));
      else {
        const input = element("input", "card-line card-item-label");
        input.type = "text";
        input.autocomplete = "off";
        input.id = newId("card-item");
        input.value = row.label;
        const name = element("label", "card-item-name", row.item.name);
        name.htmlFor = input.id;
        li.append(name);
        input.addEventListener("input", () => {
          row.label = input.value;
          changed();
        });
        li.append(input);
      }
      const move = (which: "up" | "down", text: string, to: number): HTMLButtonElement => {
        const button = element("button", "card-item-move", which === "up" ? "↑" : "↓");
        button.type = "button";
        button.setAttribute("aria-label", which === "up" ? row.item.up : row.item.down);
        button.disabled = to < 0 || to >= rows.length;
        button.title = text;
        button.addEventListener("click", () => {
          const next = [...rows];
          [next[index], next[to]] = [next[to]!, next[index]!];
          rows = next;
          // Focus stays on the moved item's button, or on its other one at the end of the list.
          const stays = (which === "up" ? to > 0 : to < rows.length - 1) ? which : which === "up" ? "down" : "up";
          draw({ id: row.item.id, which: stays });
          changed();
        });
        return button;
      };
      const up = move("up", row.item.up, index - 1);
      const down = move("down", row.item.down, index + 1);
      li.append(up, down);
      list.append(li);
      if (focus?.id === row.item.id) (focus.which === "up" ? up : down).focus();
    });
  };
  draw();

  return {
    element: holder,
    required: true,
    value: () => ({
      [control.key]: rows.map((row) => ({ id: row.item.id, ...(row.label !== undefined ? { label: row.label } : {}) })),
    }),
  };
};
