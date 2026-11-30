/**
 * The thin trace lines (`builder/ui-spec.md` § 1 item 14, in appspec-design; drawn in
 * `mockups/ui-04-layout-d.html`, `link` and `draw`): for the selected item alone, a thin line
 * for each "came from" link traced from it (`./trace-graph.ts`). Between an answer and a
 * requirement the line loops through the gutter at the left edge of the box's lists and never
 * crosses the box's border; otherwise it runs from the right side of one item to the left side
 * of the other. A component's line to a page meets the page's tab, and a dotted line meets the
 * component's row in the page shown. The picture is hidden from screen readers: each item says
 * its connections in words.
 */

import { itemElement } from "../selection";
import type { TraceLink } from "./trace-graph";

const NS = "http://www.w3.org/2000/svg";

/** How long the lines follow the page after a draw, while moved items come to rest. */
const SETTLE_MS = 450;
/** How far inside the left box's edge the loop between two text cards turns. */
const GUTTER_TURN = 5;

function path(d: string, cls: string, parent: SVGElement): void {
  const el = document.createElementNS(NS, "path");
  el.setAttribute("d", d);
  el.setAttribute("class", cls);
  parent.append(el);
}

const visible = (el: Element | undefined | null): el is HTMLElement => el instanceof HTMLElement && el.getClientRects().length > 0;

/** The trace lines' picture over the workspace. */
export class TraceLayer {
  private readonly svg: SVGSVGElement;
  private links: TraceLink[] = [];
  private until = 0;
  private frame = 0;

  constructor(private readonly workspace: HTMLElement, private readonly leftBox: HTMLElement) {
    this.svg = document.createElementNS(NS, "svg");
    this.svg.setAttribute("class", "map-traces");
    this.svg.setAttribute("aria-hidden", "true");
    this.svg.setAttribute("focusable", "false");
    workspace.append(this.svg);
    new ResizeObserver(() => this.place()).observe(workspace);
    window.addEventListener("resize", () => this.place());
    // A list scrolled inside its box moves its items under the lines.
    workspace.addEventListener("scroll", () => this.place(), true);
  }

  draw(links: TraceLink[]): void {
    this.links = links;
    this.settle();
  }

  private settle(): void {
    this.until = performance.now() + SETTLE_MS;
    if (this.frame !== 0) return;
    const loop = (): void => {
      this.place();
      this.frame = performance.now() < this.until ? requestAnimationFrame(loop) : 0;
    };
    this.frame = requestAnimationFrame(loop);
  }

  private place(): void {
    this.svg.replaceChildren();
    if (this.links.length === 0) return;
    const area = this.workspace.getBoundingClientRect();
    const box = this.leftBox.getBoundingClientRect();
    for (const { from, to } of this.links) {
      const a = itemElement(this.workspace, from);
      const b = itemElement(this.workspace, to);
      if (!visible(a) || !visible(b)) continue;
      const f = a.getBoundingClientRect();
      const t = b.getBoundingClientRect();
      const fy = f.top + f.height / 2 - area.top;
      const ty = t.top + t.height / 2 - area.top;
      if (this.leftBox.contains(a) && this.leftBox.contains(b)) {
        const gx = box.left - area.left + GUTTER_TURN;
        const fx = f.left - area.left;
        const tx = t.left - area.left;
        path(`M${fx},${fy} C${gx},${fy} ${gx},${ty} ${tx},${ty}`, "map-trace", this.svg);
      } else {
        path(curve(f.right - area.left, fy, t.left - area.left, ty), "map-trace", this.svg);
      }
      if (to.kind === "view" && from.kind === "component") {
        const row = this.workspace.querySelector(`#views .view[data-id="${CSS.escape(to.id)}"] .row[data-c="${CSS.escape(from.id)}"]`);
        if (visible(row)) {
          const r = row.getBoundingClientRect();
          path(curve(f.right - area.left, fy, r.left - area.left, r.top + r.height / 2 - area.top), "map-trace is-dotted", this.svg);
        }
      }
    }
  }
}

/** A curve from one point to another, leaving and arriving level. */
function curve(x1: number, y1: number, x2: number, y2: number): string {
  const dx = (x2 - x1) / 2;
  return `M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}`;
}
