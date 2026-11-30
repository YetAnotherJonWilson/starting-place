/**
 * A table the run fills (`TableControl`): the chosen result's box over it, then the rows
 * (scenario C's preview of a published type's fields). It shows; it gives nothing.
 */

import type { TableControl } from "../../templates";
import { element } from "./dom";
import type { Draw } from "./types";

export const drawTable: Draw<TableControl> = (control) => {
  const holder = element("div", "card-table");
  if (control.heading !== undefined) {
    const box = element("div", "card-result is-chosen");
    const top = element("div", "card-result-nsid", control.heading.text);
    if (control.heading.tag !== undefined) top.append(element("span", "card-result-tag", control.heading.tag));
    box.append(top);
    if (control.heading.line !== undefined) box.append(element("div", "card-result-stats", control.heading.line));
    holder.append(box);
  }
  const table = element("table", "card-fields");
  table.append(element("caption", "visually-hidden", control.label));
  const head = element("tr");
  for (const column of control.columns) {
    // A column with no heading gets a plain cell, so no empty header is read out.
    head.append(column === "" ? element("td") : element("th", undefined, column));
  }
  const thead = element("thead");
  thead.append(head);
  const tbody = element("tbody");
  for (const row of control.rows) {
    const tr = element("tr");
    for (const cell of row) tr.append(element("td", undefined, cell));
    tbody.append(tr);
  }
  table.append(thead, tbody);
  holder.append(table);
  return { element: holder, required: false, value: () => undefined };
};
