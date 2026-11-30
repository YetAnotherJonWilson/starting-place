/** Small helpers the control drawings share. */

let made = 0;
/** An id unique on the page, for tying a label to its control. */
export function newId(stem: string): string {
  made += 1;
  return `${stem}-${made}`;
}

export function element<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (className !== undefined) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

/** Two plain JSON values are the same value. */
export function sameValue(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * A way out drawn on its own: a dashed row that is pressed to choose it and pressed again
 * to take it back. Used by the way-out control and by a repeating entry's "no more".
 */
export function wayOutButton(label: string, secondLine: string | undefined, changed: () => void): {
  button: HTMLButtonElement;
  pressed(): boolean;
  press(on: boolean): void;
  setSecondLine(text: string | undefined): void;
} {
  const button = element("button", "card-way-out");
  button.type = "button";
  button.setAttribute("aria-pressed", "false");
  const words = element("span", undefined, label);
  const second = element("small");
  button.append(words, second);
  const setSecondLine = (text: string | undefined): void => {
    second.textContent = text ?? "";
    second.hidden = text === undefined;
  };
  setSecondLine(secondLine);
  const press = (on: boolean): void => {
    button.setAttribute("aria-pressed", on ? "true" : "false");
  };
  button.addEventListener("click", () => {
    press(button.getAttribute("aria-pressed") !== "true");
    changed();
  });
  return { button, pressed: () => button.getAttribute("aria-pressed") === "true", press, setSecondLine };
}
