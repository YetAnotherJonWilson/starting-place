/**
 * A small typed-value form (`FormControl`; scenario A's inputs and sort steps): its fields
 * stacked, each with its label, a select's options following another field's pick. Alone it
 * gives one entry; with `many` it is an "add another" entry, the items so far listed above
 * the fields, an Add button, and the dashed "no more" way out.
 */

import type { FormControl, FormField, FormItem, ShownWhen } from "../../templates";
import { element, newId, wayOutButton } from "./dom";
import type { Draw } from "./types";

interface DrawnField {
  field: FormField;
  holder: HTMLElement;
  input: HTMLInputElement | HTMLSelectElement;
}

export const drawForm: Draw<FormControl> = (control, { initial, changed }) => {
  const holder = element("div", "card-form");
  const given = initial?.[control.key];
  const items: FormItem[] = control.many !== undefined && Array.isArray(given) ? (given as FormItem[]).map((item) => ({ ...item })) : [];

  const drawn: DrawnField[] = [];
  const valueOf = (key: string): string => drawn.find((d) => d.field.key === key)?.input.value ?? "";
  const shows = (when: ShownWhen | undefined): boolean => when === undefined || when.values.includes(valueOf(when.key));

  /** Shows each field and option that the fields before it allow, keeping a pick still shown. */
  const settle = (): void => {
    for (const { field, holder: fieldHolder, input } of drawn) {
      if (field.kind === "text") {
        fieldHolder.hidden = !shows(field.shownWhen);
        continue;
      }
      const select = input as HTMLSelectElement;
      const before = select.value;
      const options = field.options.filter((o) => shows(o.shownWhen));
      select.replaceChildren(...options.map((o) => new Option(o.label, o.value)));
      select.value = options.some((o) => o.value === before) ? before : (options[0]?.value ?? "");
      fieldHolder.hidden = options.length === 0;
    }
  };

  /** The entry the fields hold now, or `undefined` while a shown required field is empty. */
  const entry = (): FormItem | undefined => {
    const item: FormItem = {};
    for (const { field, holder: fieldHolder, input } of drawn) {
      if (fieldHolder.hidden) continue;
      const value = field.kind === "text" ? input.value.trim() : input.value;
      if (value === "") {
        if (field.kind === "select" || field.required) return undefined;
        continue;
      }
      item[field.key] = value;
    }
    return item;
  };

  const fill = (item: FormItem | undefined): void => {
    for (const { field, input } of drawn) {
      input.value = item?.[field.key] ?? (field.kind === "select" ? input.value : "");
      settle();
    }
  };

  // The items so far, for an entry of many.
  const listHeader = element("div", "card-header", control.many?.listLabel);
  listHeader.id = newId("card-list");
  const list = element("ul", "card-added");
  list.setAttribute("role", "list");
  list.setAttribute("aria-labelledby", listHeader.id);
  if (control.many !== undefined) holder.append(listHeader, list);

  const group = element("div", "card-entry");
  if (control.many !== undefined) {
    const header = element("div", "card-header", control.many.header);
    header.id = newId("card-entry");
    group.setAttribute("role", "group");
    group.setAttribute("aria-labelledby", header.id);
    group.append(header);
  }
  for (const field of control.fields) {
    const fieldHolder = element("div", "card-form-field");
    const input = field.kind === "select" ? element("select", "card-select") : element("input", "card-line");
    if (input instanceof HTMLInputElement) {
      input.type = "text";
      input.autocomplete = "off";
    }
    input.id = newId("card-form-field");
    const label = element("label", "card-label", field.label);
    label.htmlFor = input.id;
    input.addEventListener("input", () => refresh(true));
    input.addEventListener("change", () => refresh(true));
    fieldHolder.append(label, input);
    group.append(fieldHolder);
    drawn.push({ field, holder: fieldHolder, input });
  }
  holder.append(group);

  const add = element("button", "button", control.many?.addLabel);
  add.type = "button";
  const done = control.many !== undefined ? wayOutButton(control.many.done.label, control.many.done.hint, changed) : undefined;

  const ruleMet = (): boolean => {
    const rule = control.many?.done;
    if (rule === undefined) return true;
    if (items.length < rule.min) return false;
    const of = rule.minOf;
    return of === undefined || items.filter((item) => of.values.includes(item[of.key] ?? "")).length >= of.min;
  };

  /** The words an item shows: each field's, a select's by its option's label. */
  const describe = (item: FormItem): string[] =>
    control.fields.flatMap((field) => {
      const value = item[field.key];
      if (value === undefined) return [];
      return [field.kind === "select" ? (field.options.find((o) => o.value === value)?.label ?? value) : value];
    });

  function refresh(notify: boolean): void {
    settle();
    if (control.many !== undefined && done !== undefined) {
      list.replaceChildren();
      listHeader.hidden = items.length === 0;
      list.hidden = items.length === 0;
      for (const item of items) {
        const [words = "", ...more] = describe(item);
        const li = element("li");
        const text = element("span", undefined, words);
        for (const extra of more) text.append(element("small", undefined, ` · ${extra}`));
        li.append(text);
        list.append(li);
      }
      add.disabled = entry() === undefined;
      const met = ruleMet();
      done.button.disabled = !met;
      if (!met) done.press(false);
      done.setSecondLine(met ? undefined : control.many.done.hint);
    }
    if (notify) changed();
  }

  if (control.many !== undefined && done !== undefined) {
    add.addEventListener("click", () => {
      const item = entry();
      if (item === undefined) return;
      items.push(item);
      for (const { field, input } of drawn) {
        input.value = field.kind === "select" ? ((input as HTMLSelectElement).options[0]?.value ?? "") : "";
        settle();
      }
      refresh(true);
    });
    const inline = element("div", "card-inline");
    inline.append(add);
    group.append(inline);
    holder.append(done.button);
  }

  settle();
  if (control.many === undefined && given !== undefined && typeof given === "object" && !Array.isArray(given) && given !== null) {
    fill(given as FormItem);
  }
  refresh(false);
  if (done !== undefined && Array.isArray(given) && ruleMet()) done.press(true);

  return {
    element: holder,
    required: true,
    value: () => {
      if (control.many === undefined) {
        const item = entry();
        return item === undefined ? undefined : { [control.key]: item };
      }
      return done?.pressed() === true ? { [control.key]: items.map((item) => ({ ...item })) } : undefined;
    },
  };
};
