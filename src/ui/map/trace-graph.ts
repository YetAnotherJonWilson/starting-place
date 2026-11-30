/**
 * What "came from" what on the map (`builder/ui-spec.md` § 1 item 14, in appspec-design;
 * drawn in `mockups/ui-04-layout-d.html`, the paused knob): an answer is made into
 * requirements, a requirement into the data it attaches and the components that build it, a
 * component goes on the pages that hold it. The thin trace lines of the selected item follow
 * these links both ways, as far as they go. Pure: the lines' drawing is `./traces.ts`.
 *
 * Also the sentence each map item speaks after its name (§ 4 item 4 point 2): its kind and its
 * connections, as in "component, in the view Home, came from the requirement “See my recipes”".
 */

import type { WorkingAppSpec } from "../../templates";

/** The kinds of item a person selects on the map. */
export type MapKind = "answer" | "requirement" | "dataType" | "component" | "view";

/** One item on the map. */
export interface MapItem {
  kind: MapKind;
  id: string;
}

/** One "came from" link: `to` came from `from`. */
export interface TraceLink {
  from: MapItem;
  to: MapItem;
}

export const itemKey = (item: MapItem): string => `${item.kind}:${item.id}`;

/** Every "came from" link the document holds. */
export function traceLinks(doc: WorkingAppSpec): TraceLink[] {
  const links: TraceLink[] = [];
  const answers = new Set(doc.answers.map((a) => a.id));
  const types = new Set((doc.dataTypes ?? []).map((t) => t.id));
  const requirements = new Set(doc.requirements.map((r) => r.id));
  const components = new Set(doc.components.map((c) => c.id));
  for (const r of doc.requirements) {
    for (const a of r.answerIds) if (answers.has(a)) links.push({ from: { kind: "answer", id: a }, to: { kind: "requirement", id: r.id } });
    for (const t of r.dataTypeIds ?? []) if (types.has(t)) links.push({ from: { kind: "requirement", id: r.id }, to: { kind: "dataType", id: t } });
  }
  for (const c of doc.components) {
    for (const r of c.bindings.requirementIds ?? []) {
      if (requirements.has(r)) links.push({ from: { kind: "requirement", id: r }, to: { kind: "component", id: c.id } });
    }
  }
  for (const v of doc.views) {
    for (const c of v.componentIds) if (components.has(c)) links.push({ from: { kind: "component", id: c }, to: { kind: "view", id: v.id } });
  }
  return links;
}

/**
 * The links traced from the selected item: forward along what came from it, and back along
 * what it came from, each as far as it goes (ui-04's `traceFrom` and `traceBack`).
 */
export function traced(doc: WorkingAppSpec, selected: MapItem): { links: TraceLink[]; lit: MapItem[] } {
  const all = traceLinks(doc);
  const links: TraceLink[] = [];
  const lit = new Map<string, MapItem>();
  const walk = (start: MapItem, forward: boolean): void => {
    const seen = new Set([itemKey(start)]);
    const queue = [start];
    while (queue.length > 0) {
      const at = queue.shift()!;
      for (const link of all) {
        const [here, there] = forward ? [link.from, link.to] : [link.to, link.from];
        if (itemKey(here) !== itemKey(at)) continue;
        if (!links.includes(link)) links.push(link);
        if (seen.has(itemKey(there))) continue;
        seen.add(itemKey(there));
        lit.set(itemKey(there), there);
        queue.push(there);
      }
    }
  };
  walk(selected, true);
  walk(selected, false);
  lit.delete(itemKey(selected));
  return { links, lit: [...lit.values()] };
}

const quoted = (names: string[]): string =>
  names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]!}`;

/** The item's name as the map shows it. */
export function nameOfItem(doc: WorkingAppSpec, item: MapItem): string {
  switch (item.kind) {
    case "answer":
      return doc.answers.find((a) => a.id === item.id)?.text ?? "";
    case "requirement":
      return doc.requirements.find((r) => r.id === item.id)?.description ?? "";
    case "dataType":
      return (doc.dataTypes ?? []).find((t) => t.id === item.id)?.name ?? "";
    case "component":
      return doc.components.find((c) => c.id === item.id)?.name ?? "";
    case "view":
      return doc.views.find((v) => v.id === item.id)?.name ?? "";
  }
}

const KIND_SAID: Record<MapKind, string> = {
  answer: "answer",
  requirement: "requirement",
  dataType: "data type",
  component: "component",
  view: "page",
};

/** The words for the items at the other end of `item`'s links, one way. */
function ends(doc: WorkingAppSpec, item: MapItem, links: TraceLink[], forward: boolean, kind: MapKind): string[] {
  return links
    .filter((l) => itemKey(forward ? l.from : l.to) === itemKey(item) && (forward ? l.to : l.from).kind === kind)
    .map((l) => `“${nameOfItem(doc, forward ? l.to : l.from)}”`);
}

/**
 * The sentence an item speaks after its name: its kind, then its direct connections, as in
 * "requirement, came from the answer “…”, built by “Item list”".
 */
export function spokenConnections(doc: WorkingAppSpec, item: MapItem): string {
  return [KIND_SAID[item.kind], ...connectionParts(doc, item)].join(", ");
}

/** The item's direct connections in words, each a phrase ("in the view “Home”"). */
export function connectionParts(doc: WorkingAppSpec, item: MapItem): string[] {
  const links = traceLinks(doc);
  const parts: string[] = [];
  const add = (lead: string, names: string[], many?: string): void => {
    if (names.length > 0) parts.push(`${names.length > 1 && many !== undefined ? many : lead} ${quoted(names)}`);
  };
  switch (item.kind) {
    case "answer":
      add("made into the requirement", ends(doc, item, links, true, "requirement"), "made into the requirements");
      break;
    case "requirement":
      add("came from the answer", ends(doc, item, links, false, "answer"), "came from the answers");
      add("uses", ends(doc, item, links, true, "dataType"));
      add("built by", ends(doc, item, links, true, "component"));
      break;
    case "dataType":
      add("used by the requirement", ends(doc, item, links, false, "requirement"), "used by the requirements");
      break;
    case "component":
      add("in the view", ends(doc, item, links, true, "view"), "in the views");
      add("came from the requirement", ends(doc, item, links, false, "requirement"), "came from the requirements");
      break;
    case "view":
      add("holds", ends(doc, item, links, false, "component"));
      break;
  }
  return parts;
}
