/**
 * A tile's thumbnail of its app's diagram (`builder/ui-spec.md` § 1 item 3, in appspec-design):
 * a plain miniature of the map, not the map itself. The map's regions are drawn into the one
 * workspace and wired to it, so the miniature draws the map's three columns on its own, a small
 * box per data type, component and page with its name, in the map's order. It is a picture
 * only: hidden from assistive technology, since the tile's name and lines say what it shows.
 */

import { element } from "../controls/dom";
import type { Miniature } from "./tiles";

/** Boxes past this many in a column are left out. */
const SHOWN = 4;

export function thumbnail(miniature: Miniature): HTMLElement {
  const box = element("div", "tile-thumb");
  box.setAttribute("aria-hidden", "true");
  for (const [kind, names] of [
    ["data", miniature.data],
    ["components", miniature.components],
    ["pages", miniature.pages],
  ] as const) {
    const column = box.appendChild(element("div", "tile-thumb-column"));
    column.dataset.kind = kind;
    for (const name of names.slice(0, SHOWN)) column.append(element("span", "tile-thumb-box", name));
  }
  return box;
}
