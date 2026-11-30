import { checkAnswer } from "../engine/answer-checks";
import { newId, takenIdProblems } from "../engine/ids";
import type { NavConfig } from "../types/appspec";
import type { Card, CardAnswer, Control, ListedItem } from "./cards";
import {
  isNavComponent,
  offeredValueProblems,
  refusal,
  topLevelViewIds,
  type AnswerPath,
  type Choice,
  type SessionState,
  type Template,
  type WorkingAppSpec,
} from "./support";

/**
 * `componentId` is the nav component's id: where none exists yet, a new one's, made by the
 * engine when absent (`schema/v0.md` § Validity, *Ids*); where one exists, its own.
 */
export type T10Answer =
  | { decision: "decline" }
  | { decision: "remove" }
  | { decision: "keep-default"; componentId?: string; name?: string; nav?: NavConfig }
  | { decision: "customize"; componentId?: string; name?: string; nav: NavConfig };

/**
 * The views a nav config references — items / pageOrder / links, per branch — each with
 * the path, inside the config, of the first place that names it.
 */
function navViewRefs(nav: NavConfig): Map<string, AnswerPath> {
  const refs = new Map<string, AnswerPath>();
  const add = (id: string, path: AnswerPath) => {
    if (!refs.has(id)) refs.set(id, path);
  };
  switch (nav.navControlType) {
    case "menu":
      nav.items.forEach((item, i) => add(item.viewId, ["items", i, "viewId"]));
      break;
    case "forward-back":
      nav.pageOrder.forEach((id, i) => add(id, ["pageOrder", i]));
      break;
    case "direct":
      nav.links.forEach((link, i) => {
        add(link.fromViewId, ["links", i, "fromViewId"]);
        add(link.toViewId, ["links", i, "toViewId"]);
      });
      break;
  }
  if (nav.landingViewId !== undefined) add(nav.landingViewId, ["landingViewId"]);
  return refs;
}

/** The views a nav config references — items / pageOrder / links, per branch. */
function navViewIds(nav: NavConfig): string[] {
  return [...navViewRefs(nav).keys()];
}

/** The top-level views navigation has not yet been offered over — what a firing is about. */
function addedViewIds(doc: WorkingAppSpec, session: SessionState): string[] {
  return topLevelViewIds(doc).filter((id) => !session.navViewSet.has(id));
}

/**
 * The proposed default (DQ-6: wizard-led; DQ-66: current-plus-new). With no nav yet: a
 * menu over every top-level view. With one: its CURRENT config with the newly added
 * top-level views appended — never the default menu over all views, so a plain keep
 * cannot overwrite a customized menu. Per branch, "appended" means: menu items; page-order
 * entries; direct links from the landing view (else the first link's source).
 */
export function proposedNav(doc: WorkingAppSpec, session: SessionState): NavConfig {
  const prev = doc.components.find(isNavComponent)?.bindings.nav;
  const added = addedViewIds(doc, session);
  if (prev === undefined) {
    return { navControlType: "menu", items: topLevelViewIds(doc).map((viewId) => ({ viewId })) };
  }
  switch (prev.navControlType) {
    case "menu": {
      const fresh = added.filter((id) => !prev.items.some((i) => i.viewId === id));
      return { ...prev, items: [...prev.items, ...fresh.map((viewId) => ({ viewId }))] };
    }
    case "forward-back":
      return { ...prev, pageOrder: [...prev.pageOrder, ...added.filter((id) => !prev.pageOrder.includes(id))] };
    case "direct": {
      const from = prev.landingViewId ?? prev.links[0]?.fromViewId ?? topLevelViewIds(doc)[0];
      const fresh = added.filter((id) => !prev.links.some((l) => l.toViewId === id));
      return {
        ...prev,
        links: [...prev.links, ...(from === undefined ? [] : fresh.map((toViewId) => ({ fromViewId: from, toViewId })))],
      };
    }
  }
}

function viewName(doc: WorkingAppSpec, id: string): string {
  return doc.views.find((v) => v.id === id)?.name ?? id;
}

/**
 * The choices, each with its value: keep the proposal, change it, or go without; once a
 * menu exists, also remove it.
 */
function t10Choices(doc: WorkingAppSpec): Choice[] {
  const prev = doc.components.find(isNavComponent);
  if (prev === undefined) {
    return [
      { value: { decision: "keep-default" }, label: "Keep this menu" },
      { value: { decision: "customize" }, label: "Change the menu" },
      { value: { decision: "decline" }, label: "No menu", secondLine: "The pages are not linked from a menu." },
    ];
  }
  return [
    { value: { decision: "keep-default" }, label: "Keep this menu" },
    { value: { decision: "customize" }, label: "Change the menu" },
    { value: { decision: "decline" }, label: "Leave the menu as it was", secondLine: "The new page is not added to it." },
    { value: { decision: "remove" }, label: "Remove the menu", secondLine: "No page shows a menu." },
  ];
}

/** The name a new menu is given; the dialog never asks it. */
const NEW_MENU_NAME = "Menu";

/** The words of T10's card for the proposal, by its kind, and whether pages were added to an existing one. */
function t10Prompt(doc: WorkingAppSpec, session: SessionState, nav: NavConfig): string {
  const prev = doc.components.find(isNavComponent);
  const added = addedViewIds(doc, session).map((id) => `“${viewName(doc, id)}”`).join(", ");
  const lead = prev === undefined ? "" : `A page was added: ${added}. `;
  switch (nav.navControlType) {
    case "menu":
      return prev === undefined
        ? "Here is a menu linking your pages. Keep it as it is, or change it."
        : `${lead}Here is your menu with it added. Keep it as it is, or change it.`;
    case "forward-back":
      return `${lead}Here are your pages in the order the back and next buttons go through them. Keep it, or change the order.`;
    case "direct":
      return `${lead}It is linked from your first page.`;
  }
}

/** The pages of the proposal as a list to keep or adjust: a menu's items with their labels, or a page order. */
function t10Items(doc: WorkingAppSpec, nav: NavConfig): ListedItem[] | undefined {
  const item = (id: string, label?: string): ListedItem => {
    const name = viewName(doc, id);
    return { id, name, ...(label !== undefined ? { label } : {}), up: `Move “${name}” up`, down: `Move “${name}” down` };
  };
  if (nav.navControlType === "menu") return nav.items.map((i) => item(i.viewId, i.label ?? viewName(doc, i.viewId)));
  if (nav.navControlType === "forward-back") return nav.pageOrder.map((id) => item(id));
  return undefined;
}

function t10Card(doc: WorkingAppSpec, session: SessionState, nav: NavConfig): Card {
  const [keep, , ...ways] = t10Choices(doc);
  const items = t10Items(doc, nav);
  const controls: Control[] = [];
  if (items !== undefined) {
    controls.push({
      kind: "items",
      key: "items",
      label: nav.navControlType === "menu" ? "The menu, in order" : "The pages, in order",
      items,
    });
  } else {
    controls.push({ kind: "choice", key: "decision", sections: [{ options: [{ label: keep!.label, value: "keep-default" }] }] });
  }
  for (const way of ways) {
    controls.push({
      kind: "way-out",
      label: way.label,
      ...(way.secondLine !== undefined ? { secondLine: way.secondLine } : {}),
      value: { decision: way.value!.decision as string },
    });
  }
  return {
    step: "menu",
    title: "Pages",
    counter: "Menu",
    prompt: t10Prompt(doc, session, nav),
    ...(nav.navControlType === "menu"
      ? { explanation: "Rename an item, or move it up or down. Every page stays in the menu, so each one can be reached." }
      : {}),
    controls,
    button: "Next",
    place: { beside: "views" },
  };
}

/** The answer a T10 card gives: a way out, or the list kept as proposed, or the list changed. */
function t10Done(doc: WorkingAppSpec, proposal: NavConfig, card: CardAnswer): T10Answer {
  const fresh = doc.components.find(isNavComponent) === undefined;
  const name = fresh ? { name: NEW_MENU_NAME } : {};
  const decision = card.decision;
  if (decision === "decline" || decision === "remove") return { decision };
  const given = Array.isArray(card.items) ? (card.items as { id: string; label?: string }[]) : undefined;
  if (given === undefined) return { decision: "keep-default", ...name };
  let nav: NavConfig;
  if (proposal.navControlType === "menu") {
    const before = new Map(proposal.items.map((i) => [i.viewId, i]));
    nav = {
      ...proposal,
      items: given.map((g) => {
        const label = g.label?.trim();
        const keepsOwn = before.get(g.id)?.label;
        const page = viewName(doc, g.id);
        return label === undefined || label === "" || (label === page && keepsOwn === undefined) ? { viewId: g.id } : { viewId: g.id, label };
      }),
    };
  } else if (proposal.navControlType === "forward-back") {
    nav = { ...proposal, pageOrder: given.map((g) => g.id) };
  } else {
    nav = proposal;
  }
  return JSON.stringify(nav) === JSON.stringify(proposal) ? { decision: "keep-default", ...name } : { decision: "customize", ...name, nav };
}

/**
 * T10 — Navigation sub-flow: chrome navigation over the views.
 *
 * Auto-default (wizard leads): a menu linking the top-level views is proposed; the user
 * keeps, customizes, declines, or removes. DECLINABLE (DQ-34): nav is an optional overlay —
 * ≥2 views with no nav is a legal terminal state (`view:multi`). View audience is NOT
 * elicited here (DQ-36): owner-view vs visitor-view is implied by the read/write posture +
 * requirement-actor and routed by the runtime.
 *
 * Re-offer on growth (DQ-66, decisions.md 2026-08-27): T10 has NO once-ever ledger key —
 * it re-opens itself (the DQ-53 hook, applied to the answering template) and its trigger is
 * the only guard: it fires while a top-level view exists that navigation has not been
 * offered over (`session.navViewSet`; a drill-down detail view is not top-level). The
 * worklist holds a queued T10 behind every pending T20 (invariant 7), so the menu is never
 * proposed before the pages it would link exist. Each firing proposes the CURRENT menu plus
 * the new pages; a keep/customize supersedes the nav component whole, keeping its id and
 * its placement — and places it on the newly added views too (the `menuVisibleOn` "all
 * views" default; an explicit `menuVisibleOn` is respected instead); a decline leaves the
 * menu exactly as it is; `remove` is the explicit removal. No forward references: a nav
 * answer names only views that exist.
 */
export const t10: Template<T10Answer> = {
  id: "T10",
  title: "Navigation sub-flow: chrome navigation over the views",
  grounding:
    "grounded — decisions.md 2026-05-27 / DQ-6; config shape DQ-37 (2026-06-23); enum completed DQ-45 (2026-07-03); re-offer on growth DQ-66 (2026-08-27)",
  trigger: (doc, session) => (doc.views.length >= 2 && addedViewIds(doc, session).length > 0 ? [{}] : []),
  prompt: (doc, session) => {
    const proposal = proposedNav(doc, session);
    const linked = navViewIds(proposal).map((id) => viewName(doc, id)).join(", ");
    const added = addedViewIds(doc, session).map((id) => viewName(doc, id)).join(", ");
    const prev = doc.components.find(isNavComponent);
    if (session.navViewSet.size === 0) {
      return `Here's a menu linking your pages (${linked}) — keep it, change it, or skip it? (Kinds: a menu, forward/back paging, or direct view-to-view links.)`;
    }
    if (prev === undefined) {
      return `A page was added (${added}), so navigation is offered again: here's a menu linking your pages (${linked}) — keep it, change it, or skip it again? Declining leaves things as they are (no menu).`;
    }
    return `A page was added (${added}), so the menu is offered again: your current menu with ${added} appended (${linked}) — keep it, change it, leave it as it is, or remove the menu? Declining keeps the current menu exactly as it is.`;
  },
  guidance:
    "Pages opened by selecting an item in a list (detail pages) are left out of the proposed menu — add one by hand under customize if you want it linked directly. Every page named here must already exist.",
  responseMode: ["closed-choice", "select-from-prior-text"],
  options: {
    kind: "computed",
    describe: "keep the proposed menu, change it, or go without; once a menu exists, also remove it",
    choices: (doc) => t10Choices(doc),
  },
  proposal: (doc, session) => proposedNav(doc, session),
  // With fewer than two pages to link (one page and a detail page) no menu is needed, and
  // the question is not asked: the run declines it.
  run: ({ doc, session }, sofar) => {
    const proposal = proposedNav(doc, session);
    if (doc.components.find(isNavComponent) === undefined && navViewIds(proposal).length < 2) {
      return { done: { decision: "decline" } };
    }
    const card = sofar[0];
    if (card === undefined) return { card: t10Card(doc, session, proposal) };
    return { done: t10Done(doc, proposal, card) };
  },
  // The answer's `decision` is one of the offered choices' values (`remove` only once a menu
  // exists); it is also read to know which other keys its arm needs. What is inside `nav`, and the component's id and name where none exists yet, `mutate` checks.
  // A supplied `componentId` where no nav component exists yet is a new component's id,
  // refused when it already appears in the snapshot.
  checks: (doc, session, answer) => {
    let fresh = false;
    const problems = checkAnswer(answer, (a) => {
      if (!a.present("decision")) return;
      const decision = a.value("decision");
      if (decision === "decline" || decision === "remove") return;
      a.id("componentId", true);
      a.name("name", true);
      a.namedValues("nav", decision === "keep-default");
      fresh = doc.components.find(isNavComponent) === undefined;
    });
    return [
      ...problems,
      ...(fresh ? takenIdProblems({ doc, session }, answer, ["componentId"]) : []),
      ...offeredValueProblems(answer, t10Choices(doc)),
    ];
  },
  mutate: (doc, session, a) => {
    const prev = doc.components.find(isNavComponent);
    const added = addedViewIds(doc, session);
    const proposal = proposedNav(doc, session);
    // This firing is over the current top-level views; only further growth re-offers.
    session.navViewSet = new Set(topLevelViewIds(doc));
    if (a.decision === "decline") return; // leaves the menu (or its absence) exactly as it is
    if (a.decision === "remove") {
      if (prev === undefined) return;
      doc.components.splice(doc.components.indexOf(prev), 1);
      for (const v of doc.views) v.componentIds = v.componentIds.filter((id) => id !== prev.id);
      return;
    }
    const nav = a.decision === "keep-default" ? (a.nav ?? proposal) : a.nav;
    for (const [id, at] of navViewRefs(nav)) {
      if (!doc.views.some((v) => v.id === id)) {
        // The path leads into the answer's own config; the proposed default is not in the answer.
        throw refusal(a.nav !== undefined ? ["nav", ...at] : [], `T10: nav names view ${id}, which does not exist — a navigation answer names only views that exist (DQ-66)`);
      }
    }
    if (prev !== undefined && a.componentId !== undefined && a.componentId !== prev.id) {
      throw refusal(["componentId"], `T10: the nav component keeps its id across re-offers (${prev.id}) — answer with that id or omit it`);
    }
    const id = prev?.id ?? a.componentId ?? newId({ doc, session }, "component");
    const name = a.name ?? prev?.name;
    if (name === undefined) {
      throw refusal(["name"], "T10: a name is required when no nav component exists yet");
    }
    const next = {
      id,
      name,
      // Must-match rule (DQ-45): the nav component's componentType equals its
      // navControlType — the T12 realization is determined, set here directly.
      componentType: nav.navControlType,
      origin: "first-party" as const,
      bindings: { viewIds: navViewIds(nav), nav },
    };
    if (prev === undefined) {
      doc.components.push(next); // realized-but-unplaced: T20 re-fires targeting it
      return;
    }
    // Supersede whole, id and placement retained — and placed on the newly added views
    // (the "all views" default), unless an explicit menuVisibleOn says where it shows.
    doc.components.splice(doc.components.indexOf(prev), 1, next);
    const visibleOn = nav.navControlType === "menu" ? nav.menuVisibleOn : undefined;
    for (const v of doc.views) {
      if (!added.includes(v.id) || v.componentIds.includes(id)) continue;
      if (visibleOn === undefined || visibleOn.includes(v.id)) v.componentIds.push(id);
    }
  },
  queues: () => [],
  // No once-ever ledger: the engine ledgers every answered invocation, so T10 re-opens
  // itself (DQ-53's hook); the trigger's top-level-view comparison is the only guard.
  reopens: () => [{ templateId: "T10" }],
  mayQueue: [],
  notes: [
    "Every domain value is a VIEW REFERENCE, never free text; validation: views in items/pageOrder/links ⊆ bindings.viewIds (step-3 validator); each must exist at answer time (no forward references, DQ-66).",
    "A chrome `direct` link is its own nav.links[] construct, distinct from `parameterizes`: chrome = fixed/no-parameter, drill-down = data-determined (DQ-37 boundary).",
    "Navigation is view-level structure, not a requirement — the nav component binds no requirementIds.",
    "A declined re-offer leaves a top-level view unreachable; T19's unreachable-view gate item is the backstop (DQ-66).",
  ],
};
