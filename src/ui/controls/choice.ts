/**
 * A choice from a short list (`ChoiceControl`): radio rows in sections, a section's header
 * above it ("Already in this app", "Or"), a row's second line, a way out drawn dashed, a
 * row greyed and not choosable (scenarios H and K of `mockups/ui-09-question-cards.html`),
 * and a row's disclosure, shown under the list once the row is picked (§ 1 item 15).
 */

import type { ChoiceControl } from "../../templates";
import { element, newId, sameValue } from "./dom";
import type { Draw } from "./types";

export const drawChoice: Draw<ChoiceControl> = (control, { initial, prompt, changed }) => {
  const group = element("fieldset", "card-options");
  if (control.label !== undefined) group.append(element("legend", "card-header", control.label));
  else group.setAttribute("aria-label", prompt);
  const name = newId("card-choice");
  const radios: { input: HTMLInputElement; value: unknown; disclosure?: string }[] = [];
  const hasDisclosure = control.sections.some((section) => section.options.some((o) => o.disclosure !== undefined));
  const disclosure = element("p", "card-disclosure");
  disclosure.setAttribute("aria-live", "polite");
  const disclose = (): void => {
    const words = radios.find((radio) => radio.input.checked)?.disclosure;
    disclosure.textContent = words ?? "";
    disclosure.hidden = words === undefined;
  };
  for (const section of control.sections) {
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
    for (const option of section.options) {
      const row = element("label", "option");
      if (option.wayOut === true) row.classList.add("is-way-out");
      const input = element("input");
      input.type = "radio";
      input.name = name;
      if (option.disabled === true) {
        input.disabled = true;
        row.classList.add("is-disabled");
      }
      row.append(input, element("span", undefined, option.label));
      if (option.secondLine !== undefined) {
        const second = element("small", undefined, option.secondLine);
        second.id = newId("card-second");
        second.setAttribute("aria-hidden", "true");
        input.setAttribute("aria-describedby", second.id);
        row.append(second);
      }
      if (option.disabled !== true && initial !== undefined && sameValue(initial[control.key], option.value)) input.checked = true;
      input.addEventListener("change", () => {
        if (hasDisclosure) disclose();
        changed();
      });
      holder.append(row);
      radios.push({ input, value: option.value, ...(option.disclosure !== undefined ? { disclosure: option.disclosure } : {}) });
    }
  }
  let drawn: HTMLElement = group;
  if (hasDisclosure) {
    drawn = element("div", "card-choice");
    drawn.append(group, disclosure);
    disclose();
  }
  return {
    element: drawn,
    required: true,
    value: () => {
      const picked = radios.find((radio) => radio.input.checked);
      return picked === undefined ? undefined : { [control.key]: picked.value as never };
    },
  };
};
