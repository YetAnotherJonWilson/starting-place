/**
 * The wide labeled arrows between data types and components (`builder/ui-spec.md` § 1
 * item 14, in appspec-design; drawn in `mockups/ui-04-layout-d.html`, the arrows lane): an
 * action that writes points from the component to the data type; a read points from the
 * data type to the component it feeds, labeled "list" for a list and "get" otherwise.
 *
 * The arrows are drawn in one picture over the diagram, from where the two ends sit on
 * the page: a component's tile carries `data-component-id`, a data type's card carries
 * `data-type-id`. An arrow whose end is not on the page is not drawn. The picture is
 * hidden from screen readers; each tile says the same in words (`./components.ts`).
 */

import type { EngineSnapshot } from "../../engine/engine";

type Doc = EngineSnapshot["doc"];

/** One arrow: which way a record moves between a component and a data type. */
export interface MapArrow {
  componentId: string;
  dataTypeId: string;
  /** "write": from the component to the data type. "read": from the data type to the component. */
  way: "write" | "read";
  label: string;
}

/** The label on an arrow that writes. */
export const WRITE_LABEL = "write";

/**
 * The arrows the document gives: for each component and each data type it binds, a write
 * when one of its requirements saves something (`do-data`), a read when one shows saved
 * information (`read`, or a read the component binds).
 */
export function arrowsOf(doc: Doc): MapArrow[] {
  const arrows: MapArrow[] = [];
  for (const c of doc.components) {
    const kinds = new Set((c.bindings.requirementIds ?? []).map((id) => doc.requirements.find((r) => r.id === id)?.type));
    const reads = kinds.has("read") || (c.bindings.readIds ?? []).length > 0;
    for (const dataTypeId of c.bindings.dataTypeIds ?? []) {
      if (kinds.has("do-data")) arrows.push({ componentId: c.id, dataTypeId, way: "write", label: WRITE_LABEL });
      if (reads) arrows.push({ componentId: c.id, dataTypeId, way: "read", label: c.componentType === "list" ? "list" : "get" });
    }
  }
  return arrows;
}

const NS = "http://www.w3.org/2000/svg";

function svgElement<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>, parent?: Element): SVGElementTagNameMap[K] {
  const el = document.createElementNS(NS, tag);
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, String(value));
  parent?.appendChild(el);
  return el;
}

/** A curve from one point to another, leaving and arriving level. */
function curve(x1: number, y1: number, x2: number, y2: number): string {
  const dx = (x2 - x1) / 2;
  return `M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}`;
}

/** A curve from one point to another, leaving and arriving upright: the stacked diagram's arrows run up and down. */
function upright(x1: number, y1: number, x2: number, y2: number): string {
  const dy = (y2 - y1) / 2;
  return `M${x1},${y1} C${x1},${y1 + dy} ${x2},${y2 - dy} ${x2},${y2}`;
}

/** How long the arrows follow the page after a draw, while new items slide in (§ 1 item 14). */
const SETTLE_MS = 450;

/** The arrows' picture over the diagram, redrawn after each answer and whenever the diagram moves. */
export class ArrowsLayer {
  private readonly svg: SVGSVGElement;
  private arrows: MapArrow[] = [];
  private until = 0;
  private frame = 0;

  constructor(private readonly diagram: HTMLElement) {
    this.svg = svgElement("svg", { class: "map-arrows", "aria-hidden": "true", focusable: "false" });
    diagram.append(this.svg);
    new ResizeObserver(() => this.place()).observe(diagram);
    // Another region's cards may be drawn after this one in the same step.
    new MutationObserver((records) => {
      if (records.some((r) => !this.svg.contains(r.target))) this.settle();
    }).observe(diagram, { childList: true, subtree: true });
    window.addEventListener("resize", () => this.place());
  }

  draw(doc: Doc): void {
    this.arrows = arrowsOf(doc);
    this.settle();
  }

  /** Follows the page for a short while, as the items that moved come to rest. */
  private settle(): void {
    this.until = performance.now() + SETTLE_MS;
    if (this.frame !== 0) return;
    const loop = (): void => {
      this.place();
      this.frame = performance.now() < this.until ? requestAnimationFrame(loop) : 0;
    };
    this.frame = requestAnimationFrame(loop);
  }

  /** Draws each arrow between where its two ends now sit. */
  private place(): void {
    const svg = this.svg;
    svg.replaceChildren();
    const area = this.diagram.getBoundingClientRect();
    const defs = svgElement("defs", {}, svg);
    const marker = svgElement("marker", { id: "map-arrow-head", markerWidth: 3, markerHeight: 3, refX: 2, refY: 1.5, orient: "auto", markerUnits: "strokeWidth" }, defs);
    svgElement("path", { d: "M0,0 L3,1.5 L0,3 z", class: "map-arrow-head" }, marker);
    const pairs = new Map<string, number>();
    for (const arrow of this.arrows) {
      const tile = this.diagram.querySelector<HTMLElement>(`[data-component-id="${CSS.escape(arrow.componentId)}"]`);
      const type = this.diagram.querySelector<HTMLElement>(`[data-type-id="${CSS.escape(arrow.dataTypeId)}"]`);
      if (tile === null || type === null || tile.getClientRects().length === 0 || type.getClientRects().length === 0) continue;
      const t = tile.getBoundingClientRect();
      const d = type.getBoundingClientRect();
      // A write and a read between the same two items are drawn a little apart.
      const key = `${arrow.componentId} ${arrow.dataTypeId}`;
      const nth = pairs.get(key) ?? 0;
      pairs.set(key, nth + 1);
      const shift = nth === 0 ? 0 : 10;
      // On a phone the diagram is stacked, the components under the data (§ 1 item 12): the
      // arrow leaves the type's foot and meets the tile's head.
      const stacked = t.top >= d.bottom && t.left < d.right;
      const tx = stacked ? t.left + t.width / 2 - area.left + shift : t.left - area.left;
      const ty = stacked ? t.top - area.top : t.top + t.height / 2 - area.top + shift;
      const dx = stacked ? d.left + d.width / 2 - area.left + shift : d.right - area.left;
      const dy = stacked ? d.bottom - area.top : d.top + d.height / 2 - area.top + shift;
      const draw = stacked ? upright : curve;
      const path = arrow.way === "write" ? draw(tx, ty, dx, dy) : draw(dx, dy, tx, ty);
      const g = svgElement("g", { class: "map-arrow", "data-component-id": arrow.componentId, "data-type-id": arrow.dataTypeId, "data-way": arrow.way }, svg);
      svgElement("path", { d: path, class: "map-arrow-line", "marker-end": "url(#map-arrow-head)" }, g);
      const x = (tx + dx) / 2;
      const y = (ty + dy) / 2;
      const w = arrow.label.length * 5.6 + 12;
      const pill = svgElement("g", { class: "map-arrow-pill" }, g);
      svgElement("rect", { x: x - w / 2, y: y - 8, width: w, height: 15, rx: 7 }, pill);
      svgElement("text", { x, y: y + 3 }, pill).textContent = arrow.label;
    }
  }
}
