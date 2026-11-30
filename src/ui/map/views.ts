/**
 * The map's Views lane (`builder/ui-spec.md` § 1 item 4, in appspec-design; drawn in
 * `mockups/ui-04-layout-d.html`, the "App Preview" lane): one view drawn as a picture of
 * itself, the others as tabs above it, and the device toggle.
 *
 * The toggle previews width only: the three layouts start identical (§ 6 item 14) and the
 * dialog never writes one (C9 point 3), so each component is a full-width row in the order
 * of the view's `componentIds`. Laying a view out is the manual workflow's (stage 2). The
 * three screen sizes are `notes/experiment-log.md` entry 1's (`src/templates/screen-sizes.ts`),
 * the same lines the generated apps use.
 */

import type { Component, View } from "../../types/appspec";
import { SCREEN_SIZES, type ScreenSize, type WorkingAppSpec } from "../../templates";
import { element } from "../controls/dom";
import { isPhone } from "../phone";

/**
 * What the manual workflow's layout editing (`../layout/editor.ts`) adds to the lane: the
 * shown view drawn as its tree, the lock band over the toggle, and the size's lock words.
 */
export interface LaneHooks {
  manual(): boolean;
  /** Draws the view's layout into its picture; false leaves the plain stack. */
  layout(pic: HTMLElement, doc: WorkingAppSpec, view: View, size: ScreenSize): boolean;
  bar(bar: HTMLElement, toggle: HTMLElement): void;
  sizeNote(size: ScreenSize): string;
}

/** A component's picture: its name over a small sketch of what it is. */
export function pictureOf(component: Component | undefined, id: string): HTMLElement {
  return picture(component, id);
}

function picture(component: Component | undefined, id: string): HTMLElement {
  const kind = component?.componentType;
  const sketch = kind === "form" ? "form" : kind === "list" || kind === "checklist" || kind === "table" ? "list" : kind === "menu" || kind === "forward-back" || kind === "direct" ? "nav" : "plain";
  const pic = element("div", `pic p-${sketch}`);
  pic.append(element("div", "ttl", component?.name ?? id));
  if (sketch === "form") pic.append(element("div", "in"), element("div", "in"), element("div", "bt"));
  if (sketch === "list") {
    for (const width of ["70%", "50%", "80%"]) {
      const line = element("div", "li");
      const bar = element("b");
      bar.style.inlineSize = width;
      line.append(element("i"), bar);
      pic.append(line);
    }
  }
  if (sketch === "nav") {
    const bar = element("div", "nv");
    bar.append(element("b"), element("b"), element("b"));
    pic.append(bar);
  }
  return pic;
}

/** Draws the Views lane inside the diagram; `draw` redraws it from the document. */
export class ViewsLane {
  readonly element: HTMLElement;
  private readonly tabs: HTMLElement;
  private readonly toggle: HTMLElement;
  private readonly panel: HTMLElement;
  private readonly bar: HTMLElement;
  /** The toggle starts at tablet, and at mobile on a phone (§ 1 item 12). */
  private device: ScreenSize = isPhone() ? "mobile" : "tablet";
  private shown: string | undefined;
  private doc: WorkingAppSpec | undefined;
  hooks: LaneHooks | undefined;

  constructor(diagram: HTMLElement) {
    this.element = element("section", "lane views region");
    this.element.id = "views";
    const heading = element("h2", undefined, "App Preview");
    heading.id = "views-heading";
    this.element.setAttribute("aria-labelledby", heading.id);
    const head = element("div", "section-head");
    head.append(heading);

    this.bar = element("div", "viewbar");
    this.tabs = element("div", "view-tabs");
    this.tabs.setAttribute("role", "tablist");
    this.tabs.setAttribute("aria-label", "Pages");
    this.tabs.addEventListener("keydown", (event) => this.moveAlongTabs(event));
    this.toggle = element("div", "devtoggle");
    this.toggle.setAttribute("role", "group");
    this.toggle.setAttribute("aria-label", "Screen size");
    for (const { size: device } of SCREEN_SIZES) {
      const button = element("button", undefined, device);
      button.type = "button";
      button.dataset.device = device;
      button.addEventListener("click", () => {
        this.device = device;
        this.redraw();
      });
      this.toggle.append(button);
    }
    this.bar.append(this.tabs, element("span", "sp"), this.toggle);

    this.panel = element("div", "viewport");
    this.panel.setAttribute("role", "tabpanel");
    this.element.append(head, this.bar, this.panel);
    diagram.append(this.element);
  }

  draw(doc: WorkingAppSpec): void {
    this.doc = doc;
    this.redraw();
  }

  /** The view shown, the size shown, and showing another view. */
  get shownId(): string | undefined {
    return this.shown;
  }

  get size(): ScreenSize {
    return this.device;
  }

  showView(id: string): void {
    this.shown = id;
    this.redraw();
  }

  /** Draws the lane again from the document it last drew. */
  refresh(): void {
    this.redraw();
  }

  private redraw(): void {
    const doc = this.doc;
    if (doc === undefined) return;
    const views = doc.views;
    if (!views.some((v) => v.id === this.shown)) this.shown = views[0]?.id;
    this.bar.hidden = views.length === 0 && this.hooks?.manual() !== true;
    this.panel.hidden = views.length === 0;

    this.tabs.replaceChildren();
    for (const view of views) {
      const tab = element("button", "tab", view.name);
      tab.type = "button";
      tab.id = `view-tab-${view.id}`;
      tab.dataset.id = view.id;
      tab.setAttribute("role", "tab");
      const on = view.id === this.shown;
      tab.classList.toggle("on", on);
      tab.setAttribute("aria-selected", on ? "true" : "false");
      tab.tabIndex = on ? 0 : -1;
      tab.addEventListener("click", () => this.show(view.id));
      this.tabs.append(tab);
    }
    for (const button of this.toggle.querySelectorAll<HTMLButtonElement>("button")) {
      const on = button.dataset.device === this.device;
      button.classList.toggle("on", on);
      button.setAttribute("aria-pressed", on ? "true" : "false");
    }
    this.hooks?.bar(this.bar, this.toggle);

    this.panel.replaceChildren();
    const view = views.find((v) => v.id === this.shown);
    if (view === undefined) return;
    this.panel.setAttribute("aria-labelledby", `view-tab-${view.id}`);
    this.panel.append(this.picture(doc, view));
  }

  /** The view as a picture of itself: its name, the screen size shown, and one full-width row per component. */
  private picture(doc: WorkingAppSpec, view: View): HTMLElement {
    const pic = element("div", "view");
    pic.dataset.device = this.device;
    pic.dataset.id = view.id;
    const top = element("div", "vh");
    const widths = SCREEN_SIZES.find((d) => d.size === this.device)?.widths ?? "";
    const note = this.hooks?.sizeNote(this.device);
    top.append(element("span", undefined, `${view.name} · page`), element("span", "dev", `${this.device} · ${widths}${note !== undefined ? ` · ${note}` : ""}`));
    pic.append(top);
    if (this.hooks?.layout(pic, doc, view, this.device) === true) return pic;
    if (view.componentIds.length === 0) {
      pic.append(element("div", "void", "Nothing here yet"));
      return pic;
    }
    const rows = element("ol", "rows");
    rows.setAttribute("aria-label", `${view.name}, top to bottom`);
    for (const id of view.componentIds) {
      const row = element("li", "row");
      row.dataset.c = id;
      row.append(picture(doc.components.find((c) => c.id === id), id));
      rows.append(row);
    }
    pic.append(rows);
    return pic;
  }

  private show(id: string): void {
    this.shown = id;
    this.redraw();
    this.tabs.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`)?.focus();
  }

  /** The tabs' keys: Left and Right move to the previous and next page, Home and End to the first and last. */
  private moveAlongTabs(event: KeyboardEvent): void {
    const views = this.doc?.views ?? [];
    const at = views.findIndex((v) => v.id === this.shown);
    if (at < 0) return;
    const to =
      event.key === "ArrowRight" ? (at + 1) % views.length
      : event.key === "ArrowLeft" ? (at - 1 + views.length) % views.length
      : event.key === "Home" ? 0
      : event.key === "End" ? views.length - 1
      : undefined;
    if (to === undefined) return;
    event.preventDefault();
    this.show(views[to]!.id);
  }
}
