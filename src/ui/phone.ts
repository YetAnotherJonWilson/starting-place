/**
 * The phone layout (`builder/ui-spec.md` § 1 item 12 and § 7 item 19, in appspec-design;
 * drawn as phone 2 of `mockups/ui-10-narrow.html` and below 1024px in
 * `mockups/ui-24-builder-responsive.html`): below 1024px the workspace is an accordion of
 * three panels, Answers, Requirements and the App diagram, one open at a time, with
 * Generate pinned below them. A card opens the panel it belongs to and sits at that panel's
 * top, the panel scrolled into view.
 *
 * Only the layout changes: the same regions, items and card as on a large screen. Each
 * panel's heading holds a button that opens it, added below the line and taken away above
 * it. The looks are in `./styles/phone.css`.
 */

import type { Place, Region } from "../templates";
import { element } from "./controls/dom";

/**
 * The one line for the whole wizard (§ 7 item 19): the phone layout below it, 1024px, read
 * from the theme's `--breakpoint-phone`. Without the theme, no line: the large screen's layout.
 */
export function phoneQuery(): MediaQueryList | undefined {
  if (typeof window.matchMedia !== "function") return undefined;
  const line = getComputedStyle(document.documentElement).getPropertyValue("--breakpoint-phone").trim();
  return line === "" ? undefined : window.matchMedia(`(width < ${line})`);
}

/** Whether the screen is under the line now. */
export function isPhone(): boolean {
  return phoneQuery()?.matches === true;
}

export type Panel = "answers" | "requirements" | "diagram";

/** The panel that holds each region of the workspace. */
export function panelOf(region: Region): Panel {
  return region === "answers" || region === "requirements" ? region : "diagram";
}

/** The words on the panels' heads that the page has no heading for. */
export const PHONE_WORDS = {
  diagram: "App diagram",
} as const;

/** A length token in pixels, from rem or px. */
function length(value: string): number {
  const n = parseFloat(value) || 0;
  return value.trim().endsWith("rem") ? n * (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16) : n;
}

interface PanelParts {
  /** The panel's region. */
  root: HTMLElement;
  /** The heading the button goes in. */
  heading: HTMLElement;
  /** The heading's own words, put back above the line. */
  words: string;
  /** The list whose items the head counts, if any. */
  counted?: HTMLElement;
  button?: HTMLButtonElement | undefined;
  /** Holds the room the card takes at the panel's top. */
  room: HTMLElement;
}

/** The accordion over the workspace; `place` puts the card at the top of its panel. */
export class PhoneLayout {
  private readonly panels: Record<Panel, PanelParts>;
  private readonly topRoom: HTMLElement;
  private readonly diagramHead: HTMLElement;
  private shown: Panel = "diagram";
  private on = false;
  /** The card's panel when it was last placed, so a new card or panel is scrolled to once. */
  private placedFor: string | undefined;
  private roomHost: HTMLElement | undefined;
  /** Counts the cards drawn into the card element. */
  private cardTurn = 0;

  constructor(
    private readonly workspace: HTMLElement,
    private readonly card: HTMLElement,
    private readonly generate: HTMLElement,
  ) {
    const byId = (id: string): HTMLElement => document.getElementById(id)!;
    const diagram = byId("diagram");
    this.diagramHead = element("div", "section-head phone-head");
    const diagramHeading = element("h2", "phone-heading");
    diagramHeading.id = "diagram-heading";
    this.diagramHead.append(diagramHeading);
    const room = (): HTMLElement => {
      const el = element("div", "phone-card-room");
      el.setAttribute("aria-hidden", "true");
      return el;
    };
    this.panels = {
      answers: { root: byId("answers"), heading: byId("answers-heading"), words: byId("answers-heading").textContent ?? "", counted: byId("answers-list"), room: room() },
      requirements: {
        root: byId("requirements"),
        heading: byId("requirements-heading"),
        words: byId("requirements-heading").textContent ?? "",
        counted: byId("requirements-list"),
        room: room(),
      },
      diagram: { root: diagram, heading: diagramHeading, words: PHONE_WORDS.diagram, room: room() },
    };
    this.topRoom = room();
    this.topRoom.classList.add("is-top");

    const query = phoneQuery();
    query?.addEventListener("change", () => this.setOn(query.matches));
    this.setOn(query?.matches === true);

    // The heads count the items in their panel.
    for (const name of ["answers", "requirements"] as const) {
      new MutationObserver(() => this.count(name)).observe(this.panels[name].counted!, { childList: true });
    }
    // Focus that lands in a closed panel (a form's control given focus) opens the panel.
    workspace.addEventListener("focusin", (event) => {
      if (!(event.target as Element).matches(".phone-toggle")) this.reveal(event.target as Node);
    });
    // A card put away gives back its room.
    new MutationObserver(() => {
      if (this.card.hidden) this.clearRoom();
    }).observe(card, { attributes: true, attributeFilter: ["hidden"] });
    new MutationObserver(() => ++this.cardTurn).observe(card, { childList: true });
    new ResizeObserver(() => this.measureGenerate()).observe(generate);
  }

  /** Whether the phone layout is drawn now. */
  get active(): boolean {
    return this.on;
  }

  private setOn(on: boolean): void {
    this.on = on;
    const diagram = this.panels.diagram.root;
    if (on) {
      this.workspace.dataset.phone = "";
      diagram.prepend(this.diagramHead);
      diagram.setAttribute("aria-labelledby", "diagram-heading");
      for (const name of Object.keys(this.panels) as Panel[]) this.addButton(name);
      this.show(this.shown, false);
    } else {
      delete this.workspace.dataset.phone;
      delete this.workspace.dataset.panel;
      this.diagramHead.remove();
      diagram.removeAttribute("aria-labelledby");
      for (const parts of Object.values(this.panels)) {
        parts.button = undefined;
        parts.heading.textContent = parts.words;
        parts.room.remove();
      }
      this.clearRoom();
      this.topRoom.remove();
      this.placedFor = undefined;
    }
    this.measureGenerate();
  }

  private addButton(name: Panel): void {
    const parts = this.panels[name];
    const button = element("button", "phone-toggle");
    button.type = "button";
    button.append(element("span", "phone-toggle-name", parts.words), element("span", "phone-toggle-count"), element("span", "phone-toggle-caret"));
    button.lastElementChild!.setAttribute("aria-hidden", "true");
    button.lastElementChild!.textContent = "▸";
    button.addEventListener("click", () => this.show(name, true));
    parts.heading.replaceChildren(button);
    parts.button = button;
    const head = name === "diagram" ? this.diagramHead : parts.heading.closest(".section-head");
    head?.after(parts.room);
    this.count(name);
  }

  private count(name: Panel): void {
    const parts = this.panels[name];
    const counter = parts.button?.querySelector(".phone-toggle-count");
    if (counter == null || parts.counted === undefined) return;
    const n = parts.counted.children.length;
    counter.textContent = n === 0 ? "" : String(n);
  }

  /** Opens the panel holding `el`, if it is closed: an item gone to from elsewhere (the incomplete list). */
  reveal(el: Node | undefined): void {
    if (!this.on || el === undefined) return;
    for (const name of Object.keys(this.panels) as Panel[]) {
      if (name !== this.shown && this.panels[name].root.contains(el)) this.show(name, false);
    }
  }

  /** Opens one panel, closing the others; `scroll` brings its head into view. */
  show(name: Panel, scroll: boolean): void {
    this.shown = name;
    if (!this.on) return;
    this.workspace.dataset.panel = name;
    for (const [other, parts] of Object.entries(this.panels) as [Panel, PanelParts][]) {
      parts.button?.setAttribute("aria-expanded", String(other === name));
    }
    if (scroll) this.panels[name].root.scrollIntoView({ block: "start" });
  }

  /**
   * Places the open card at the top of its panel, or at the top of the workspace when it
   * belongs to none (the finished card), the panel's items moved down to make room. The
   * first placing of a card in a panel opens that panel and scrolls the card into view.
   */
  place(open: Place): void {
    const panel = "centered" in open ? undefined : panelOf(open.beside);
    const room = panel === undefined ? this.topRoom : this.panels[panel].room;
    if (panel !== undefined && panel !== this.shown) this.show(panel, false);
    if (panel === undefined && room.parentElement !== this.workspace) this.workspace.prepend(room);
    if (this.roomHost !== undefined && this.roomHost !== room) this.clearRoom();
    this.roomHost = room;
    const card = this.card;
    card.dataset.place = panel === undefined ? "centered" : "beside";
    card.dataset.side = "none";
    const area = this.workspace.getBoundingClientRect();
    const gutter = length(getComputedStyle(this.workspace).getPropertyValue("--phone-gutter"));
    const width = `${Math.max(0, area.width - 2 * gutter)}px`;
    if (card.style.getPropertyValue("inline-size") !== width) card.style.setProperty("inline-size", width);
    const height = `${Math.ceil(card.getBoundingClientRect().height)}px`;
    if (room.style.getPropertyValue("block-size") !== height) room.style.setProperty("block-size", height);
    const at = room.getBoundingClientRect();
    card.style.setProperty("inset-inline-start", `${gutter}px`);
    card.style.setProperty("inset-block-start", `${at.top - area.top}px`);
    const key = `${panel ?? "top"} ${this.cardTurn}`;
    if (this.placedFor !== key) {
      this.placedFor = key;
      card.scrollIntoView({ block: "nearest" });
    }
  }

  private clearRoom(): void {
    this.roomHost?.style.removeProperty("block-size");
    this.roomHost = undefined;
    this.placedFor = undefined;
  }

  /** Keeps the page's foot clear of Generate pinned below it. */
  private measureGenerate(): void {
    const h = this.on ? `${Math.ceil(this.generate.getBoundingClientRect().height)}px` : "";
    if (this.workspace.style.getPropertyValue("--phone-generate-h") === h) return;
    if (h === "") this.workspace.style.removeProperty("--phone-generate-h");
    else this.workspace.style.setProperty("--phone-generate-h", h);
  }
}
