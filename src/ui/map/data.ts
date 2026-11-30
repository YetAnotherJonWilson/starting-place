/**
 * The Data part of the map (`builder/ui-spec.md` § 1 item 4, in appspec-design; drawn in
 * `mockups/ui-04-layout-d.html`, the containers lane): boxes named for whose data they
 * hold, each data type a card with its name, its line ("record · 3 fields", or
 * "<nsid> · read only" for a type adopted and only read), its field names on a line, and a
 * warning line while a question about it is still open.
 *
 * Which box a type sits in is not ruled (`notes/stage1-inventory.md` § 5.6). The call here:
 * every type the app owns, and every adopted type the app writes, sits in "App user’s repo
 * (PDS)"; an adopted type the app only reads sits in a box named for the network authority
 * that publishes it, "Network (bsky.app)". A new type the app only reads from elsewhere sits
 * in the box `./reads.ts` names for where its records come from ("Gathered from the
 * network", or the outside service), as does an adopted one an outside service serves.
 * The first box is drawn even while it is empty, as the place a new type lands.
 *
 * Drawn from the snapshot after every step (§ 3 item 4); only which cards are drawn is kept,
 * so a new type slides in and the others stay still (§ 1 item 14).
 */

import type { EngineSnapshot } from "../../engine/engine";
import { askedKey, clientMergedTypeIds, writtenTypeIds, type WorkingDataType } from "../../templates/support";
import { GATHERED, readContainer, readLines } from "./reads";

/** The box every type the app owns sits in, as ui-04 names it. */
export const OWN_REPO = "App user’s repo (PDS)";

/** One data type as the map shows it. */
export interface DataTypeCard {
  id: string;
  name: string;
  line: string;
  fields: string;
  /** One line per read that returns the type (`./reads.ts`). */
  reads: string[];
  warnings: string[];
}

/** One box of the Data part: its name and its types. */
export interface DataBox {
  name: string;
  types: DataTypeCard[];
}

/** "bsky.app" for "app.bsky.actor.profile": the authority's domain, the NSID's first two parts turned round. */
function authorityOf(nsid: string): string {
  const parts = nsid.split(".");
  return parts.length >= 2 ? `${parts[1]!}.${parts[0]!}` : nsid;
}

/** The words of a data type's card. */
function cardOf(doc: EngineSnapshot["doc"], asked: ReadonlySet<string>, t: WorkingDataType, written: boolean, merged: boolean): DataTypeCard {
  const adopted = t.source === "existing-lexicon" && t.lexicon?.nsid !== undefined;
  const n = t.fields.length;
  const line = adopted
    ? `${t.lexicon!.nsid} · ${written ? "published" : "read only"}`
    : `record · ${n} ${n === 1 ? "field" : "fields"}`;
  const warnings: string[] = [];
  if (merged && t.mergeIdentity === undefined) warnings.push("working together: not chosen yet");
  if (t.source === "new" && t.origin === undefined && !asked.has(askedKey("T17", t.id))) {
    warnings.push("where records come from: not chosen yet");
  }
  return {
    id: t.id,
    name: t.name,
    line,
    // A field the wizard keeps for itself is named with the others: the person sees it appear.
    fields: t.fields.map((f) => f.name).join(", "),
    reads: readLines(doc, t.id),
    warnings,
  };
}

/** The boxes of the Data part, in order: the user's repo first, then each network box. */
export function dataBoxes(snapshot: EngineSnapshot): DataBox[] {
  const { doc } = snapshot;
  const asked = new Set(snapshot.session.asked);
  const written = writtenTypeIds(doc);
  const merged = clientMergedTypeIds(doc);
  const own: DataTypeCard[] = [];
  const network = new Map<string, DataTypeCard[]>();
  for (const t of doc.dataTypes ?? []) {
    const card = cardOf(doc, asked, t, written.has(t.id), merged.has(t.id));
    const gathered = written.has(t.id) ? undefined : readContainer(doc, t.id);
    const adoptedAndRead = t.source === "existing-lexicon" && t.lexicon?.nsid !== undefined && !written.has(t.id);
    // An outside service's box wins; a published type read from the network keeps its authority's box.
    const name =
      adoptedAndRead && gathered !== undefined && gathered !== GATHERED ? gathered : adoptedAndRead ? `Network (${authorityOf(t.lexicon!.nsid!)})` : gathered;
    if (name === undefined) own.push(card);
    else network.set(name, [...(network.get(name) ?? []), card]);
  }
  return [{ name: OWN_REPO, types: own }, ...[...network].map(([name, types]) => ({ name, types }))];
}

let made = 0;
function newId(stem: string): string {
  made += 1;
  return `${stem}-${made}`;
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (className !== undefined) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

/** Draws the Data part into its region; a type new since the last draw slides in. */
export class DataMap {
  private readonly drawn = new Map<string, HTMLElement>();
  private readonly boxes = new Map<string, { box: HTMLElement; list: HTMLElement }>();

  constructor(private readonly holder: HTMLElement) {}

  draw(snapshot: EngineSnapshot, animate: boolean): void {
    const boxes = dataBoxes(snapshot);
    const now = new Set(boxes.flatMap((b) => b.types.map((t) => t.id)));
    for (const [id, item] of this.drawn) {
      if (!now.has(id)) {
        item.remove();
        this.drawn.delete(id);
      }
    }
    const names = new Set(boxes.map((b) => b.name));
    for (const [name, { box }] of this.boxes) {
      if (!names.has(name)) {
        box.remove();
        this.boxes.delete(name);
      }
    }
    let after: HTMLElement | null = null;
    for (const b of boxes) {
      const { box, list } = this.box(b.name, after);
      after = box;
      let before: HTMLElement | null = null;
      for (const card of [...b.types].reverse()) {
        let item = this.drawn.get(card.id);
        if (item === undefined) {
          item = element("li", animate ? "map-type is-new" : "map-type");
          item.dataset.id = card.id;
          // The arrows find a type's card by this (`./arrows.ts`).
          item.dataset.typeId = card.id;
          item.append(
            element("span", "map-type-name"),
            element("span", "map-type-line"),
            element("span", "map-type-fields"),
            element("span", "map-type-reads"),
            element("span", "map-type-warn"),
          );
          this.drawn.set(card.id, item);
        }
        if (item.parentElement !== list || item.nextElementSibling !== before) list.insertBefore(item, before);
        const [name, line, fields, reads, warn] = item.children as unknown as [HTMLElement, HTMLElement, HTMLElement, HTMLElement, HTMLElement];
        set(name, card.name);
        set(line, card.line);
        set(fields, card.fields);
        fields.hidden = card.fields === "";
        set(reads, card.reads.join("\n"));
        reads.hidden = card.reads.length === 0;
        set(warn, card.warnings.join("\n"));
        warn.hidden = card.warnings.length === 0;
        before = item;
      }
    }
  }

  /** The card of a data type, for placing a card beside it. */
  item(id: string | undefined): HTMLElement | undefined {
    return id === undefined ? undefined : this.drawn.get(id);
  }

  private box(name: string, after: HTMLElement | null): { box: HTMLElement; list: HTMLElement } {
    let found = this.boxes.get(name);
    if (found === undefined) {
      const box = element("div", "map-box");
      const head = element("h3", "map-box-head", name);
      head.id = newId("map-box");
      const list = element("ul", "map-types");
      list.setAttribute("role", "list");
      list.setAttribute("aria-labelledby", head.id);
      box.append(head, list);
      found = { box, list };
      this.boxes.set(name, found);
    }
    const next = after === null ? this.holder.firstElementChild : after.nextElementSibling;
    if (next !== found.box) this.holder.insertBefore(found.box, next);
    return found;
  }
}

function set(el: HTMLElement, text: string): void {
  if (el.textContent !== text) el.textContent = text;
}
