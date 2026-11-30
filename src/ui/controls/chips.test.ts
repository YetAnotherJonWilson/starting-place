// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import type { ChipsControl } from "../../templates";
import { drawChips } from "./chips";

const control = (max?: number): ChipsControl => ({
  kind: "chips",
  key: "slot:tabs",
  label: "tabs · an ordered list of components",
  items: [
    { id: "c2", label: "Item list" },
    { id: "c3", label: "Add item" },
    { id: "c4", label: "Who I am" },
  ],
  min: 1,
  ...(max !== undefined ? { max } : {}),
  add: "Add “{label}”",
  remove: "Remove “{label}”",
});

const button = (root: HTMLElement, name: string): HTMLButtonElement => {
  const found = [...root.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === name);
  if (found === undefined) throw new Error(`no button ${name}`);
  return found;
};

describe("the chips control", () => {
  it("gives the ids in the order picked, once it holds one; a remove takes one out", () => {
    let changes = 0;
    const view = drawChips(control(), { initial: undefined, prompt: "", changed: () => changes++ });
    document.body.append(view.element);
    expect(view.element.getAttribute("role")).toBe("group");
    expect(view.value()).toBeUndefined();
    button(view.element, "Add “Add item”").click();
    button(view.element, "Add “Item list”").click();
    expect(view.value()).toEqual({ "slot:tabs": ["c3", "c2"] });
    button(view.element, "Remove “Add item”").click();
    expect(view.value()).toEqual({ "slot:tabs": ["c2"] });
    expect(changes).toBe(3);
    view.element.remove();
  });

  it("a slot that takes one: the other chips are disabled once one is picked", () => {
    const view = drawChips(control(1), { initial: undefined, prompt: "", changed: () => {} });
    button(view.element, "Add “Who I am”").click();
    expect(button(view.element, "Add “Item list”").disabled).toBe(true);
    expect(view.value()).toEqual({ "slot:tabs": ["c4"] });
  });

  it("shows again what was given on Back", () => {
    const view = drawChips(control(), { initial: { "slot:tabs": ["c4", "c2"] }, prompt: "", changed: () => {} });
    expect(view.value()).toEqual({ "slot:tabs": ["c4", "c2"] });
    expect(button(view.element, "Remove “Who I am”")).toBeDefined();
  });
});
