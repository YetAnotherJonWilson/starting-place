/**
 * A repeating entry with "add another" (`RepeatControl`; scenario I's pieces card and
 * scenario A's inputs step): what has been added so far listed above the add rows, each
 * row its fields and an Add button, and the "no more" way out, dashed, which can be chosen
 * once the entry holds enough items.
 */

import type { EntryField, EntryRow, RepeatControl, RepeatItem } from "../../templates";
import { element, newId, wayOutButton } from "./dom";
import type { Draw } from "./types";

interface DrawnField {
  field: EntryField;
  input: HTMLTextAreaElement | HTMLInputElement | HTMLSelectElement;
}

export const drawRepeat: Draw<RepeatControl> = (control, { initial, changed }) => {
  const holder = element("div", "card-repeat");
  const given = initial?.[control.key];
  const items: RepeatItem[] = Array.isArray(given) ? (given as RepeatItem[]).map((item) => ({ ...item })) : [];

  const listHeader = element("div", "card-header", control.listLabel);
  listHeader.id = newId("card-list");
  const list = element("ul", "card-added");
  list.setAttribute("role", "list");
  list.setAttribute("aria-labelledby", listHeader.id);
  holder.append(listHeader, list);

  const rowsDrawn: { row: EntryRow; fields: DrawnField[]; add: HTMLButtonElement }[] = [];

  /** The words an item shows: its first field's, then each further field's, after a dot. */
  const describe = (row: EntryRow, item: RepeatItem): { words: string; more: string[] } => {
    const shown = row.fields.map((field) => {
      const value = item[field.key] ?? "";
      return field.kind === "select" ? (field.options.find((o) => o.value === value)?.label ?? value) : value;
    });
    return { words: shown[0] ?? "", more: shown.slice(1) };
  };

  const startOf = (row: EntryRow, field: EntryField): string => {
    if (field.kind === "box") return field.prefill;
    if (field.kind === "line") return "";
    if (field.start === undefined) return field.placeholder !== undefined ? "" : (field.options[0]?.value ?? "");
    return items.some((item) => item.entry === row.id) ? field.start.later : field.start.first;
  };

  const used = (row: EntryRow, key: string): Set<string> =>
    new Set(items.filter((item) => item.entry === row.id).map((item) => item[key] ?? ""));

  const done = wayOutButton(control.done.label, control.done.hint, changed);
  const ruleMet = (): boolean => {
    if (items.length < control.done.min) return false;
    const of = control.done.minOf;
    return of === undefined || items.filter((item) => item.entry === of.row).length >= of.min;
  };

  const refresh = (): void => {
    list.replaceChildren();
    listHeader.hidden = items.length === 0;
    list.hidden = items.length === 0;
    for (const item of items) {
      const row = control.rows.find((r) => r.id === item.entry);
      if (row === undefined) continue;
      const { words, more } = describe(row, item);
      const li = element("li");
      const text = element("span", undefined, words);
      for (const extra of more) text.append(element("small", undefined, ` · ${extra}`));
      li.append(text, element("small", undefined, row.itemNote));
      list.append(li);
    }
    for (const { row, fields, add } of rowsDrawn) {
      if (row.once === true) {
        for (const { field, input } of fields) {
          if (field.kind !== "select" || !(input instanceof HTMLSelectElement)) continue;
          const taken = used(row, field.key);
          for (const option of [...input.options]) option.disabled = option.value !== "" && taken.has(option.value);
          if (taken.has(input.value)) input.value = "";
        }
      }
      add.disabled = fields.some(({ input }) => input.value.trim() === "");
    }
    const met = ruleMet();
    done.button.disabled = !met;
    if (!met) done.press(false);
    done.setSecondLine(met ? undefined : control.done.hint);
  };

  for (const row of control.rows) {
    const group = element("div", "card-entry");
    const header = element("div", "card-header", row.header);
    header.id = newId("card-entry");
    group.setAttribute("role", "group");
    group.setAttribute("aria-labelledby", header.id);
    group.append(header);
    const fields: DrawnField[] = [];
    const inline = element("div", "card-inline");
    for (const field of row.fields) {
      let input: HTMLTextAreaElement | HTMLInputElement | HTMLSelectElement;
      if (field.kind === "box") {
        input = element("textarea", "card-box");
        input.rows = 2;
        group.append(input);
      } else if (field.kind === "line") {
        input = element("input", "card-line");
        input.type = "text";
        input.autocomplete = "off";
        // Enter in the line adds the item, as the Add button does, and does not send the card.
        input.addEventListener("keydown", (event) => {
          if ((event as KeyboardEvent).key !== "Enter") return;
          event.preventDefault();
          add.click();
        });
        inline.append(input);
      } else {
        input = element("select", "card-select");
        if (field.placeholder !== undefined) input.append(new Option(field.placeholder, ""));
        for (const option of field.options) input.append(new Option(option.label, option.value));
        inline.append(input);
      }
      input.id = newId("card-entry-field");
      input.setAttribute("aria-label", field.label);
      input.value = startOf(row, field);
      input.addEventListener("input", refresh);
      input.addEventListener("change", refresh);
      fields.push({ field, input });
    }
    const add = element("button", "button", row.addLabel);
    add.type = "button";
    add.addEventListener("click", () => {
      if (fields.some(({ input }) => input.value.trim() === "")) return;
      const item: RepeatItem = { entry: row.id };
      for (const { field, input } of fields) item[field.key] = field.kind === "select" ? input.value : input.value.trim();
      items.push(item);
      for (const { field, input } of fields) input.value = startOf(row, field);
      refresh();
      changed();
    });
    inline.append(add);
    group.append(inline);
    holder.append(group);
    rowsDrawn.push({ row, fields, add });
  }

  holder.append(done.button);
  refresh();
  if (Array.isArray(given) && ruleMet()) done.press(true);

  return {
    element: holder,
    required: true,
    value: () => (done.pressed() ? { [control.key]: items.map((item) => ({ ...item })) } : undefined),
  };
};
