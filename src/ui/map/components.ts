/**
 * The Components column of the app diagram (`builder/ui-spec.md` § 1 item 4, in
 * appspec-design; drawn in `mockups/ui-04-layout-d.html`, the components lane): one tile per
 * component, a small picture of its kind with its name on top. A component whose look is not
 * chosen yet shows its name over an empty, dashed picture. A tile new since the last draw
 * slides in (§ 1 item 14).
 *
 * ui-04 draws four pictures (form, list, badge, button); the others are drawn here in the
 * same style, from the same small bars, boxes and dots. Image and gallery (build-log entry 64):
 * a framed picture, and a 3×2 grid of squares. Search box: a rounded box with a magnifying
 * glass. Filter: a row of three pills, the first filled. Calendar: a small month grid, a bar
 * for its title over five weeks of days, two of them marked.
 */

import type { EngineSnapshot } from "../../engine/engine";
import { arrowsOf, type MapArrow } from "./arrows";

type Doc = EngineSnapshot["doc"];
type Component = Doc["components"][number];

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (className !== undefined) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}

/** A bar of the given width, as a share of the picture. */
const bar = (cls: string, width: number): HTMLElement => {
  const b = el("b", cls);
  b.style.inlineSize = `${width}%`;
  return b;
};

/** The picture's kind: a built-in kind, written content, an open component, or none yet. */
export function pictureKind(c: Component): string {
  if (c.contentNodes !== undefined) return "content";
  if (c.inlayComponentRef !== undefined) return "inlay";
  return c.componentType ?? "none";
}

/** The kind in words, read out after the tile's name. */
const KIND_WORDS: Record<string, string> = {
  list: "list",
  detail: "detail",
  form: "form",
  table: "table",
  card: "card",
  image: "image",
  gallery: "gallery",
  menu: "menu",
  text: "text",
  checklist: "checklist",
  search: "search box",
  filter: "filter",
  calendar: "calendar",
  "forward-back": "forward and back",
  direct: "direct link",
  open: "described in your words",
  group: "group",
  content: "written content",
  inlay: "Inlay component",
  none: "look not chosen yet",
};

/** The picture's body for each kind: ui-04's four, and the others in their style. */
function body(kind: string): HTMLElement[] {
  const rows = (n: number, make: (i: number) => HTMLElement): HTMLElement[] => Array.from({ length: n }, (_, i) => make(i));
  const widths = [70, 50, 80, 45];
  switch (kind) {
    case "form":
      return [el("div", "in"), el("div", "in"), el("div", "bt")];
    case "list":
      return rows(4, (i) => {
        const li = el("div", "li");
        li.append(el("i"), bar("", widths[i]!));
        return li;
      });
    case "checklist":
      return rows(4, (i) => {
        const li = el("div", "li");
        li.append(el("i", i < 2 ? "ck" : undefined), bar("", widths[i]!));
        return li;
      });
    case "card": {
      const who = el("div", "who");
      who.append(el("div", "av"), el("div", "nm"));
      return [who];
    }
    case "image": {
      // A framed picture: a sun over a hill.
      const fr = el("div", "fr");
      fr.append(el("i", "sn"), el("i", "hl"));
      return [fr];
    }
    case "gallery": {
      const gl = el("div", "gl");
      for (let i = 0; i < 6; i++) gl.append(el("i"));
      return [gl];
    }
    case "search": {
      // A rounded box with a magnifying glass, and the start of the words typed.
      const sb = el("div", "sb");
      sb.append(el("i", "mg"), bar("", 45));
      return [sb];
    }
    case "filter": {
      // A row of buttons, the first one picked.
      const fl = el("div", "fl");
      fl.append(el("i", "on"), el("i"), el("i"));
      return [fl];
    }
    case "calendar": {
      // A month: five weeks of seven days, two of them marked.
      const cl = el("div", "cl");
      for (let i = 0; i < 35; i++) cl.append(el("i", i === 9 || i === 23 ? "on" : undefined));
      return [bar("", 40), cl];
    }
    case "detail":
      return rows(3, (i) => {
        const kv = el("div", "kv");
        kv.append(bar("k", 25), bar("", [60, 45, 55][i]!));
        return kv;
      });
    case "table": {
      const tb = el("div", "tb");
      for (let i = 0; i < 9; i++) tb.append(el("i", i < 3 ? "th" : undefined));
      return [tb];
    }
    case "menu": {
      const mn = el("div", "mn");
      mn.append(el("i"), el("i"), el("i"));
      return [mn];
    }
    case "text":
      return [bar("tx", 90), bar("tx", 75), bar("tx", 85), bar("tx", 40)];
    case "forward-back": {
      const pg = el("div", "pg");
      pg.append(el("i", undefined, "‹"), bar("", 40), el("i", undefined, "›"));
      return [pg];
    }
    case "direct": {
      const ln = el("div", "ln");
      ln.append(bar("", 55), el("i", undefined, "→"));
      return [ln];
    }
    case "content":
      return [bar("hd", 60), bar("tx", 90), bar("tx", 70), el("div", "im")];
    case "open":
      return [el("div", "op")];
    case "inlay": {
      // A piece brought in from outside: a framed block with a tab on its edge, holding two
      // smaller pieces.
      const il = el("div", "il");
      il.append(el("i", "tg"), el("div", "sl"), el("div", "sl"));
      return [il];
    }
    default:
      return [];
  }
}

/** A component's picture, its name over a sketch of its kind: the same in the Components column and in the views. */
export function componentPicture(c: Component | undefined, id: string): HTMLElement {
  const kind = c === undefined ? "none" : pictureKind(c);
  const pic = el("div", `pic p-${kind}`);
  const shape = el("div", "pic-body");
  shape.setAttribute("aria-hidden", "true");
  shape.append(...body(kind));
  pic.append(el("div", "ttl", c?.name ?? id), shape);
  return pic;
}

/** The tile's words for a screen reader: what its arrows say. */
function arrowWords(doc: Doc, arrows: readonly MapArrow[]): string {
  return arrows
    .map((a) => {
      const name = (doc.dataTypes ?? []).find((t) => t.id === a.dataTypeId)?.name ?? "";
      return a.way === "write" ? `writes ${name}` : a.label === "list" ? `lists ${name}` : `gets ${name}`;
    })
    .join(", ");
}

/** The Components column: its region, and a tile per component. */
export class ComponentsRegion {
  readonly element: HTMLElement;
  private readonly list: HTMLUListElement;
  private readonly drawn = new Map<string, { item: HTMLLIElement; key: string }>();

  constructor(diagram: HTMLElement) {
    this.element = el("section", "region map-components");
    this.element.id = "components";
    this.element.setAttribute("aria-labelledby", "components-heading");
    const head = el("div", "section-head");
    const h = el("h2", undefined, "Components");
    h.id = "components-heading";
    head.append(h);
    const sectionBody = el("div", "section-body");
    this.list = el("ul", "map-tiles");
    this.list.setAttribute("role", "list");
    this.list.setAttribute("aria-labelledby", "components-heading");
    sectionBody.append(this.list);
    this.element.append(head, sectionBody);
    // The lane between the data and the components, where the arrows run.
    diagram.append(el("div", "map-arrows-lane"), this.element);
  }

  draw(doc: Doc, animate: boolean): void {
    const arrows = arrowsOf(doc);
    const now = new Set(doc.components.map((c) => c.id));
    for (const [id, { item }] of this.drawn) {
      if (!now.has(id)) {
        item.remove();
        this.drawn.delete(id);
      }
    }
    let before: HTMLElement | null = null;
    for (const c of [...doc.components].reverse()) {
      const kind = pictureKind(c);
      const said = arrowWords(doc, arrows.filter((a) => a.componentId === c.id));
      const key = `${c.name}\u0000${kind}\u0000${said}`;
      let entry = this.drawn.get(c.id);
      if (entry === undefined) {
        const item = el("li", animate ? "map-tile is-new" : "map-tile");
        item.dataset.componentId = c.id;
        entry = { item, key: "" };
        this.drawn.set(c.id, entry);
        this.list.insertBefore(item, before);
      }
      if (entry.key !== key) {
        entry.key = key;
        const pic = componentPicture(c, c.id);
        const words = el("span", "visually-hidden", `, ${KIND_WORDS[kind] ?? kind}${said !== "" ? `; ${said}` : ""}`);
        entry.item.dataset.kind = kind;
        entry.item.replaceChildren(pic, words);
      }
      before = entry.item;
    }
  }

  item(id: string | undefined): HTMLElement | undefined {
    return id === undefined ? undefined : this.drawn.get(id)?.item;
  }
}
