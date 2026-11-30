/**
 * One line of text with its label (`LineControl`; scenario F's name). When the line cannot
 * take what is typed (a name already in use, a name the wizard keeps), the control's
 * sentence shows under the box and the card cannot go on (§ 1 item 15, § 2 item 5).
 */

import type { LineControl } from "../../templates";
import { element, newId } from "./dom";
import type { Draw } from "./types";

export const drawLine: Draw<LineControl> = (control, { initial, changed }) => {
  const holder = element("div", "card-field");
  const input = element("input", "card-line");
  input.type = "text";
  input.id = newId("card-line");
  input.autocomplete = "off";
  const given = initial?.[control.key];
  input.value = typeof given === "string" ? given : (control.prefill ?? "");
  const label = element("label", "card-label", control.label);
  label.htmlFor = input.id;
  holder.append(label, input);

  const sentence = element("p", "card-refusal");
  sentence.id = newId("card-refusal");
  sentence.setAttribute("aria-live", "polite");
  const refusal = (): string | undefined =>
    input.value.trim() === "" ? undefined : control.refuse?.(input.value);
  const show = (): void => {
    const words = refusal();
    sentence.textContent = words ?? "";
    sentence.hidden = words === undefined;
    if (words === undefined) {
      input.removeAttribute("aria-invalid");
      input.removeAttribute("aria-describedby");
    } else {
      input.setAttribute("aria-invalid", "true");
      input.setAttribute("aria-describedby", sentence.id);
    }
  };
  if (control.refuse !== undefined) {
    holder.append(sentence);
    show();
  }
  input.addEventListener("input", () => {
    if (control.refuse !== undefined) show();
    changed();
  });
  return {
    element: holder,
    // A line the control refuses holds the card back even when it may be left empty.
    get required() {
      return control.required || refusal() !== undefined;
    },
    value: () => {
      if (refusal() !== undefined) return undefined;
      return control.required && input.value.trim() === "" ? undefined : { [control.key]: input.value };
    },
  };
};
