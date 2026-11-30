/**
 * Changing and deleting items on the map (`builder/ui-spec.md` § 1 items 17 and 18, in
 * appspec-design), wired together over the workspace: the selection and its trace lines
 * (`./selection.ts`, `./map/traces.ts`), the inline forms (`./forms/inline.ts`), the
 * realization card opened again (`./forms/look.ts`), the data type's form
 * (`./forms/data-type-form.ts`), the × and its confirm (`./delete.ts`), and the marks a
 * deletion leaves (`./marks.ts`). Each item on the map is a keyboard stop that speaks its
 * name, its kind and its connections (§ 4 item 4 point 2).
 *
 * All of it is in reach only while no card is open: in the paused dialog and the manual
 * workflow. The workspace calls `drawn` after each drawing of the map; a change these parts
 * hand to the engine's door calls the workspace's `redraw` back.
 */

import type { EngineSnapshot } from "../engine/engine";
import { Changes } from "./changes";
import { DeleteControls } from "./delete";
import { DataTypeForm } from "./forms/data-type-form";
import { InlineForms } from "./forms/inline";
import { LookCard } from "./forms/look";
import { connectionParts, spokenConnections, traced, type MapItem, type MapKind } from "./map/trace-graph";
import { TraceLayer } from "./map/traces";
import { drawMarks, link } from "./marks";
import { itemAt, itemElement, mapItems, Selection } from "./selection";
import type { BrowserSession } from "./session";
import { element, newId } from "./controls/dom";

/** What the parts that change the map share. */
export interface ChangeContext {
  root: HTMLElement;
  changes: Changes;
  selection: Selection;
  snapshot(): EngineSnapshot;
  /** A change went in: the page is drawn again, the focus on `focus` (or on its region). */
  changed(focus?: MapItem, region?: MapKind): void;
}

export interface ChangingOptions {
  session: BrowserSession;
  workspace: HTMLElement;
  leftBox: HTMLElement;
  /** What a form or the reopened card puts out of reach while it is open. */
  behind: readonly HTMLElement[];
  /** Draws the page again after a change the door took. */
  redraw(): void;
}

const REGION_OF: Record<MapKind, string> = {
  answer: "#answers",
  requirement: "#requirements",
  dataType: "#data",
  component: "#components",
  view: "#views",
};

/** Starts the changing parts over the workspace; `drawn` is called after each drawing. */
export function startChanging(options: ChangingOptions): { drawn(): void; selection: Selection; choose(item: MapItem): void; ctx: ChangeContext; look: LookCard } {
  const { session, workspace: root } = options;
  const selection = new Selection(root);
  const changes = new Changes(session);
  const ctx: ChangeContext = {
    root,
    changes,
    selection,
    snapshot: () => session.snapshot(),
    changed: (focus, region) => {
      options.redraw();
      decorate();
      const el = focus !== undefined ? itemElement(root, focus) : undefined;
      if (el !== undefined) {
        el.focus();
        return;
      }
      const kind = region ?? focus?.kind;
      const holder = kind !== undefined ? root.querySelector<HTMLElement>(REGION_OF[kind]) : null;
      if (holder !== null) {
        holder.tabIndex = -1;
        holder.focus();
      }
    },
  };
  const traces = new TraceLayer(root, options.leftBox);
  const deletes = new DeleteControls(ctx);
  const look = new LookCard(ctx, options.behind);
  const inline = new InlineForms(ctx, (id, from) => look.start(id, from));
  const typeForm = new DataTypeForm(ctx, options.behind);
  /** Holds the hidden sentences each item is described by: its kind and its connections. */
  const said = element("div", "visually-hidden item-said-store");
  root.append(said);

  /** Whether the map is in reach: no card, no form open. */
  const live = (): boolean => root.dataset.card === undefined && root.dataset.form === undefined;

  const speak = (doc: EngineSnapshot["doc"]): void => {
    const items = mapItems(root);
    const now = new Set(items.map(({ item }) => `${item.kind}:${item.id}`));
    for (const span of [...said.children] as HTMLElement[]) if (!now.has(span.dataset.for ?? "")) span.remove();
    for (const { item, el } of items) {
      if (item.kind !== "view" && el.tabIndex !== 0) el.tabIndex = 0;
      const key = `${item.kind}:${item.id}`;
      let span = [...said.children].find((c) => (c as HTMLElement).dataset.for === key) as HTMLElement | undefined;
      if (span === undefined) {
        span = element("span");
        span.id = newId("item-said");
        span.dataset.for = key;
        said.append(span);
      }
      // A tile and a tab already say their kind; the other items say it here.
      const words = item.kind === "component" || item.kind === "view" ? connectionParts(doc, item).join(", ") : spokenConnections(doc, item);
      if (span.textContent !== words) span.textContent = words;
      link(el, span.id);
    }
  };

  const decorate = (): void => {
    const doc = session.snapshot().doc;
    speak(doc);
    const selected = selection.selected;
    const trace = selected !== undefined ? traced(doc, selected) : { links: [], lit: [] };
    selection.show(trace.lit);
    traces.draw(selection.selected !== undefined ? trace.links : []);
    deletes.decorate();
    drawMarks(root, changes.incomplete(), doc);
    inline.decorate();
  };

  selection.onChange(() => decorate());

  const choose = (item: MapItem): void => {
    selection.select(item);
    if (item.kind === "dataType") typeForm.start(item.id);
  };

  root.addEventListener("click", (event) => {
    if (!live()) return;
    const target = event.target as Element | null;
    if (target?.closest(".del-x, .del-confirm, .item-actions, .inline-form, .card, .type-form") != null) return;
    const hit = itemAt(root, target);
    if (hit !== undefined) {
      choose(hit.item);
      return;
    }
    // A view's tab is drawn again when it is clicked: find it by its id.
    const tab = target?.closest<HTMLElement>("[role='tab'][data-id]");
    if (tab?.dataset.id !== undefined) {
      choose({ kind: "view", id: tab.dataset.id });
      return;
    }
    if (target?.closest("button, input, select, textarea, a, #page-header") == null) selection.clear();
  });

  root.addEventListener("keydown", (event) => {
    if (!live()) return;
    if (event.key === "Escape") {
      if (deletes.asking) deletes.keep();
      else if (inline.open) inline.close();
      else selection.clear();
      return;
    }
    if (event.key !== "Enter" && event.key !== " ") return;
    const hit = mapItems(root).find(({ el }) => el === event.target);
    if (hit === undefined || hit.item.kind === "view") return;
    event.preventDefault();
    choose(hit.item);
  });

  // The Views lane draws its tabs again on its own when a tab is chosen.
  const tabs = root.querySelector("#views .view-tabs");
  if (tabs !== null) {
    new MutationObserver(() => decorate()).observe(tabs, { childList: true });
  }
  window.addEventListener("resize", () => deletes.place());

  return { drawn: () => decorate(), selection, choose, ctx, look };
}
