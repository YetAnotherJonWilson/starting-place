import { checkAnswer } from "../engine/answer-checks";
import { entriesAt, idMaker, newId, takenIdProblems } from "../engine/ids";
import { SIZES, componentsIn, reorderIn, treesOf } from "../engine/layout-tree";
import type { Problem } from "../engine/problems";
import type { TypedInput, View } from "../types/appspec";
import { checkTypedInputs, inputsAt } from "./inputs";
import type { Card, CardAnswer } from "./cards";
import {
  askedKey,
  hasRealization,
  isNavComponent,
  offeredValueProblems,
  placedComponentIds,
  refusal,
  topLevelViewIds,
  type Choice,
  type SessionState,
  type Template,
  type WorkingAppSpec,
} from "./support";

/**
 * A view's id names an existing view or a new one. Without it a new view is made, its id
 * made by the engine (`schema/v0.md` § Validity, *Ids*).
 */
export type T20Answer =
  | { decision: "keep-default"; viewId?: string; viewName: string }
  /** A view may declare its own typed inputs (DQ-69 + DQ-70, 2026-09-04) with the same checks as a read's; no example does yet. */
  | { decision: "split"; views: Array<{ id?: string; name: string; componentIds: string[]; inputs?: TypedInput[] }> }
  /** The order card's answer: the page's top-level components, every one, in their new order. */
  | { decision: "order"; viewId: string; componentIds: string[] };

/** The records refusing a supplied id for a new view that already appears in the snapshot. */
function newViewIdProblems(doc: WorkingAppSpec, session: SessionState, answer: unknown) {
  const views = doc.views.map((v) => v.id);
  const decision = (answer as { decision?: unknown } | null)?.decision;
  if (decision === "keep-default") return takenIdProblems({ doc, session }, answer, ["viewId"], views);
  if (decision === "split") {
    return entriesAt(answer, "views").flatMap((_, i) => takenIdProblems({ doc, session }, answer, ["views", i, "id"], views));
  }
  return [];
}

/** The two choices offered; the answer holds one of them. */
const T20_CHOICES: Choice[] = [
  { value: { decision: "keep-default" }, label: "keep the one-view default" },
  { value: { decision: "split" }, label: "split into views" },
];

/** The one choice an order question offers. */
const ORDER_CHOICES: Choice[] = [{ value: { decision: "order" }, label: "keep or change the order of the page's parts" }];

// The first page's card (`notes/experiment-log.md` entries 4 and 32, in appspec-design):
// asked once, at the first component, with one page holding everything and its name
// pre-filled. Later components join that page silently; more pages are the manual workflow's.
const T20_PROMPT = "Your app starts with one page. Every part goes on it for now; you can add more pages later, on the map.";
const T20_EXPLANATION = "What should this first page be called?";
const T20_FIRST_PAGE = "Home";

function t20Card(): Card {
  return {
    step: "the-page",
    title: "Pages",
    counter: "The page",
    prompt: T20_PROMPT,
    explanation: T20_EXPLANATION,
    controls: [{ kind: "line", key: "viewName", label: "Page name", required: true, prefill: T20_FIRST_PAGE }],
    button: "Next",
    place: { beside: "views" },
  };
}

// ---------------------------------------------------------------------------
// The order card (`notes/experiment-log.md` entry 32, in appspec-design)
// ---------------------------------------------------------------------------

/** The trigger note of an order question. */
export const ORDER_NOTE = "order";

/** Between the page's id and its parts' ids in an order question's target. */
const ORDER_MARK = ".order:";

/**
 * The parts of a page whose order the card asks: its top-level components but a menu (which
 * sits at the top of the page by itself), in the order they sit in, read row by row at the
 * tablet size when the page has a layout of its own.
 */
function orderedParts(doc: WorkingAppSpec, view: View): string[] {
  const nav = new Set(doc.components.filter(isNavComponent).map((c) => c.id));
  const read = view.layout === undefined ? view.componentIds : componentsIn(treesOf(view).tablet);
  return read.filter((id) => view.componentIds.includes(id) && !nav.has(id));
}

/**
 * An order question's target: the page and the parts it asks about, so the asked ledger
 * remembers which parts each asking covered (`<view id>.order:<part ids, sorted>`). It
 * starts with the page's id, so the door keeps the ledger key while the page is there.
 */
function orderTargetOf(viewId: string, parts: readonly string[]): string {
  return `${viewId}${ORDER_MARK}${[...parts].sort().join(",")}`;
}

/** The page an order question's target names, or undefined for a placement target. */
export function orderViewId(target: string | undefined): string | undefined {
  const at = target?.lastIndexOf(ORDER_MARK) ?? -1;
  return at < 0 ? undefined : target!.slice(0, at);
}

/**
 * The order question due for a page, if any: it holds two or more parts, and some part has
 * joined it since its order was last asked (none was asked yet, or a later asking's parts
 * leave this one out). A part leaving the page asks nothing.
 */
export function orderTarget(doc: WorkingAppSpec, session: SessionState, view: View): string | undefined {
  const parts = orderedParts(doc, view);
  if (parts.length < 2) return undefined;
  const lead = askedKey("T20", `${view.id}${ORDER_MARK}`);
  for (const key of session.asked) {
    if (!key.startsWith(lead)) continue;
    const covered = new Set(key.slice(lead.length).split(","));
    if (parts.every((id) => covered.has(id))) return undefined;
  }
  return orderTargetOf(view.id, parts);
}

function orderCard(doc: WorkingAppSpec, view: View): Card {
  const name = (id: string) => doc.components.find((c) => c.id === id)?.name ?? id;
  return {
    step: "order",
    title: "Pages",
    counter: "Order",
    prompt: `Here's the order the parts sit in on ${view.name}. Move any up or down.`,
    explanation: "You can also drag them around on the map later.",
    controls: [
      {
        kind: "items",
        key: "items",
        label: "The parts, in order",
        items: orderedParts(doc, view).map((id) => ({ id, name: name(id), up: `Move “${name(id)}” up`, down: `Move “${name(id)}” down` })),
      },
    ],
    button: "Next",
    place: { beside: "views" },
  };
}

/**
 * The order card's answer: the page's top-level components with its parts in the order
 * given, a menu keeping its place; the page's components as they are when the order is kept.
 */
function orderDone(doc: WorkingAppSpec, view: View, card: CardAnswer): T20Answer {
  const before = orderedParts(doc, view);
  const given = Array.isArray(card.items) ? (card.items as { id: string }[]).map((g) => g.id) : before;
  if (given.join(",") === before.join(",")) return { decision: "order", viewId: view.id, componentIds: [...view.componentIds] };
  const moving = new Set(given);
  let i = 0;
  return { decision: "order", viewId: view.id, componentIds: view.componentIds.map((id) => (moving.has(id) ? given[i++]! : id)) };
}

/** The record refusing an order answer whose components are not the page's, each once. */
function orderProblems(doc: WorkingAppSpec, answer: unknown): Problem[] {
  const a = answer as { decision?: unknown; viewId?: unknown; componentIds?: unknown } | null;
  if (a?.decision !== "order" || !Array.isArray(a.componentIds)) return [];
  const view = doc.views.find((v) => v.id === a.viewId);
  if (view === undefined) return [];
  const sorted = (ids: readonly unknown[]) => JSON.stringify([...ids].map(String).sort());
  return sorted(a.componentIds) === sorted(view.componentIds)
    ? []
    : [{ where: "answer", path: ["componentIds"], sentence: `The order must hold every component on the page ${view.name}, each once.` }];
}

/**
 * T20's answer when it is not asked: a menu goes at the top of every page it shows on; any
 * other component joins the app's first page, at the bottom.
 */
function silentAnswer(doc: WorkingAppSpec, target: string | undefined): T20Answer | undefined {
  const top = topLevelViewIds(doc);
  const component = doc.components.find((c) => c.id === target);
  if (component !== undefined && isNavComponent(component)) {
    const nav = component.bindings.nav;
    const shownOn = nav?.navControlType === "menu" && nav.menuVisibleOn !== undefined ? nav.menuVisibleOn : top;
    const views = doc.views.filter((v) => shownOn.includes(v.id));
    if (views.length > 0) {
      return {
        decision: "split",
        views: views.map((v) => ({ id: v.id, name: v.name, componentIds: [component.id, ...v.componentIds.filter((id) => id !== component.id)] })),
      };
    }
  }
  const first = doc.views.find((v) => v.id === top[0]);
  return first === undefined ? undefined : { decision: "keep-default", viewId: first.id, viewName: first.name };
}

/**
 * T20 — Form views: name views and place components on them.
 *
 * The view-layer parallel of T15 — forms view nodes from realized components (previously
 * implicit: every example's views[] was authored silently; the inherited ViewsPanel's
 * "+ New View" + name input + component chips + "Unassigned Components — N remaining"
 * tracker is this step's grounded UI). Default (wizard leads): ONE VIEW holding all
 * components in authoring order — the `view:single` outcome, the slate's commonest shape.
 * The user keeps, renames, or splits; a component may sit on several views
 * (`card:component-reuse` — #7's c-header, #10's c-profile-display).
 */
export const t20: Template<T20Answer> = {
  id: "T20",
  title: "Form views: name views and place components",
  grounding: "grounded — decisions.md 2026-07-03 / DQ-48; composite clause DQ-49",
  // Two kinds of hit: a component placed on no page, and a page whose parts' order is due
  // (the order card, entry 32). The worklist holds an order question until every other
  // question but the menu's has drained, and the menu's waits for it (invariant 7).
  trigger: (doc, session) => {
    const placed = placedComponentIds(doc);
    return [
      ...doc.components
        .filter((c) => hasRealization(c) && !placed.has(c.id))
        .map((c) => ({ target: c.id, note: "unassigned" })),
      ...doc.views.flatMap((v) => {
        const target = orderTarget(doc, session, v);
        return target === undefined ? [] : [{ target, note: ORDER_NOTE }];
      }),
    ];
  },
  prompt: (doc, _session, target) => {
    const view = doc.views.find((v) => v.id === orderViewId(target));
    return view !== undefined
      ? `Here's the order the parts sit in on ${view.name}. Move any up or down.`
      : "One page holds everything so far — keep it that way, rename it, or split into more views and place each piece?";
  },
  responseMode: ["closed-choice", "free-text", "select-from-prior-text"],
  options: {
    kind: "computed",
    describe: "keep the one-view default or split into views; for a page's order, keep or change it",
    choices: (_doc, _session, target) => (orderViewId(target) !== undefined ? ORDER_CHOICES : T20_CHOICES),
  },
  run: ({ doc, target }, sofar) => {
    const ordered = doc.views.find((v) => v.id === orderViewId(target));
    if (ordered !== undefined) {
      const card = sofar[0];
      return card === undefined ? { card: orderCard(doc, ordered) } : { done: orderDone(doc, ordered, card) };
    }
    const silent = silentAnswer(doc, target);
    if (silent !== undefined) return { done: silent };
    const given = sofar[0]?.viewName;
    if (typeof given === "string") return { done: { decision: "keep-default", viewName: given.trim() } };
    return { card: t20Card() };
  },
  // `decision` is read to know which other keys its arm needs. A view's typed inputs,
  // `mutate` checks.
  // A supplied view id that names no existing view is a new view's id, refused when it
  // already appears in the snapshot.
  // An order answer names the page its question is about, and holds that page's top-level
  // components, each once.
  checks: (doc, session, answer, target) => [
    ...checkAnswer(answer, (a) => {
      if (a.value("decision") === "order") {
        a.oneOf("viewId", [orderViewId(target) ?? ""]);
        a.texts("componentIds");
      } else if (a.value("decision") === "keep-default") {
        a.id("viewId", true);
        a.name("viewName");
      } else if (a.value("decision") === "split") {
        a.each("views", (v) => {
          v.id("id", true);
          v.name("name");
          v.allExisting("componentIds", doc.components.map((c) => c.id), "component");
          v.list("inputs", true);
        });
      }
    }),
    ...newViewIdProblems(doc, session, answer),
    ...orderProblems(doc, answer),
    ...offeredValueProblems(answer, orderViewId(target) !== undefined ? ORDER_CHOICES : T20_CHOICES),
  ],
  mutate: (doc, session, a) => {
    if (a.decision === "order") {
      // A page laid out by hand keeps its rows and columns; its parts fill them in the new order.
      const view = doc.views.find((v) => v.id === a.viewId);
      if (view === undefined) throw refusal(["viewId"], `T20: there is no view ${a.viewId}`);
      if (a.componentIds.join(",") === view.componentIds.join(",")) return;
      view.componentIds = [...a.componentIds];
      if (view.layout !== undefined) {
        const nav = new Set(doc.components.filter(isNavComponent).map((c) => c.id));
        const parts = view.componentIds.filter((id) => !nav.has(id));
        for (const size of SIZES) view.layout[size] = reorderIn(view.layout[size], parts);
      }
    } else if (a.decision === "keep-default") {
      const placed = placedComponentIds(doc);
      const unplaced = doc.components.filter((c) => hasRealization(c) && !placed.has(c.id)).map((c) => c.id);
      const existing = a.viewId === undefined ? undefined : doc.views.find((v) => v.id === a.viewId);
      if (existing) {
        existing.componentIds.push(...unplaced);
      } else {
        doc.views.push({ id: a.viewId ?? newId({ doc, session }, "view"), name: a.viewName, componentIds: unplaced });
      }
    } else {
      a.views.forEach((view, index) => checkTypedInputs(doc, `view ${view.id ?? view.name}`, view.inputs, inputsAt(["views", index, "inputs"])));
      const make = idMaker({ doc, session }, a.views.map((view) => view.id));
      for (const view of a.views) {
        const existing = view.id === undefined ? undefined : doc.views.find((v) => v.id === view.id);
        const inputs = view.inputs !== undefined && view.inputs.length > 0 ? { inputs: view.inputs } : {};
        if (existing) {
          existing.name = view.name;
          existing.componentIds = view.componentIds;
          if (view.inputs !== undefined && view.inputs.length > 0) existing.inputs = view.inputs;
        } else {
          doc.views.push({ id: make("view", view.id), name: view.name, componentIds: view.componentIds, ...inputs });
        }
      }
    }
  },
  queues: (doc) => (doc.views.length >= 2 ? ["T10"] : []),
  mayQueue: ["T10"],
  notes: [
    "A view's componentIds is the page's TOP LEVEL only (DQ-49): a component filled into a composite's slot leaves this list while staying first-class in components[]; a slotted child needs no placement here. Array order = render order.",
    "Interplay: T11 (species A) may create a detail view directly — it lands in views[] and is renameable here; ≥2 views unlocks T10; T19's gate catches any component left unplaced at generation.",
    "Revisable: re-enterable to move components between views, rename, merge, or split (an evolution event — stubbed in v1).",
  ],
};
