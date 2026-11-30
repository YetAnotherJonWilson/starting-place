import { checkAnswer } from "../engine/answer-checks";
import { deleteItem } from "../engine/document-edits";
import {
  answersNotYetRequirements,
  componentDangling,
  goneFields,
  incompleteList,
  unreachableViews,
  unusedTypeIds,
  type GoneField,
  type IncompleteCase,
} from "../engine/incomplete";
import type { Card, ChoiceOption, Place, Quote } from "./cards";
import { besideType } from "./data-cards";
import {
  boundRequirementIds,
  returnedTypeIds,
  offeredValueProblems,
  placedComponentIds,
  type Choice,
  type SessionState,
  type Template,
  type TriggerHit,
  type WorkingAppSpec,
} from "./support";

export type T19Answer =
  | { subject: "requirement"; action: "build" | "remove" | "already-covered" }
  | { subject: "component"; action: "place" | "remove" }
  | { subject: "view"; action: "link" | "remove" }
  | { subject: "dangling"; action: "fix" | "remove" }
  | { subject: "answer"; action: "decide" | "note" | "remove" }
  | { subject: "field"; action: "fix" | "remove" };

/**
 * T19 — Generation gate: resolve unbound requirements + unplaced components.
 *
 * Authoring order is free — an unbound requirement is legal WORKING state and this gate
 * never interrupts mid-flow; only generation demands the ledger be clean (#1/#2's r2: "keep
 * multiple named lists" bound by nothing — the generated picker could never show one).
 * One gate, not two (DQ-48): the same check catches components placed on no view and in no
 * composite slot. Deliberately NO implicit option for components — an unplaced component
 * simply never renders, so there is no honest "already covered" claim; the asymmetry with
 * requirements is the point.
 *
 * Third item (DQ-66, decisions.md 2026-08-27): an UNREACHABLE VIEW — one that no menu
 * item, page-order entry, direct link, or `parameterizes` edge reaches and that is not the
 * landing (or sole) view — the backstop for a declined navigation re-offer. Reported only
 * where chrome navigation exists: with no nav component at all, several views is the legal
 * `view:multi` state (DQ-34) the runtime routes by audience (DQ-36), not a defect. `link`
 * un-marks the view in `session.navViewSet` so T10 re-offers the current menu with it
 * appended; `remove` drops the view (its components return to the placement pass).
 */
/**
 * The choices for the gate's item, by the kind of thing it is about: the target is looked
 * up among the document's requirements, components and views, and only that kind's
 * choices are offered.
 */
function t19Choices(doc: WorkingAppSpec, session: SessionState, target?: string): Choice[] {
  const original = originalHits(doc).some((h) => h.target === target);
  if (original && doc.requirements.some((r) => r.id === target)) {
    return [
      { value: { subject: "requirement", action: "build" }, label: "build it" },
      { value: { subject: "requirement", action: "remove" }, label: "remove it" },
      { value: { subject: "requirement", action: "already-covered" }, label: "it's already covered (requirements only)" },
    ];
  }
  if (original && doc.components.some((c) => c.id === target)) {
    return [
      { value: { subject: "component", action: "place" }, label: "place it" },
      { value: { subject: "component", action: "remove" }, label: "remove it" },
    ];
  }
  if (unreachableViews(doc, session).some((h) => h.target === target)) {
    return [
      { value: { subject: "view", action: "link" }, label: "link it (views only — re-opens the navigation question)" },
      { value: { subject: "view", action: "remove" }, label: "remove it" },
    ];
  }
  // The later entries (Browser UI § 1 item 18; § 3 item 3, 2026-11-07, 2026-11-22,
  // 2026-11-23): remove, or fix it by hand, which opens the item's form.
  if (doc.answers.some((a) => a.id === target)) {
    return [
      { value: { subject: "answer", action: "decide" }, label: "decide now" },
      { value: { subject: "answer", action: "note" }, label: "leave it as a note" },
      ...(doc.answers[0]?.id === target ? [] : [{ value: { subject: "answer", action: "remove" }, label: "remove it" }]),
    ];
  }
  if ((doc.reads ?? []).some((r) => r.id === target) || goneFieldHolder(doc, target)) {
    return [
      { value: { subject: "field", action: "fix" }, label: "fix it by hand" },
      ...(onlyDroppable(doc, target) ? [{ value: { subject: "field" as const, action: "remove" as const }, label: "remove it" }] : []),
    ];
  }
  if (target !== undefined) {
    return [
      { value: { subject: "dangling", action: "fix" }, label: "fix it by hand" },
      { value: { subject: "dangling", action: "remove" }, label: "remove it" },
    ];
  }
  return [];
}

/** The gate's first two items: a requirement nothing builds, a component on no page. */
function originalHits(doc: WorkingAppSpec): TriggerHit[] {
  const bound = boundRequirementIds(doc);
  const placed = placedComponentIds(doc);
  return [
    ...doc.requirements
      .filter((r) => !bound.has(r.id) && r.realization !== "implicit")
      .map((r) => ({ target: r.id, note: "unbound requirement" })),
    ...doc.components.filter((c) => !placed.has(c.id)).map((c) => ({ target: c.id, note: "unplaced component" })),
  ];
}

/** Whether the target is a component or view a gone field is named on (its starting value). */
function goneFieldHolder(doc: WorkingAppSpec, target?: string): boolean {
  return goneFields(doc).some((g) => g.kind !== "read" && g.id === target && componentDangling(doc, g.id).length === 0);
}

/**
 * The later gate entries, one per item no original entry names: a data type nothing uses, a
 * component left dangling by a deletion, an answer not yet a requirement nor left as a note,
 * a list naming a field that is gone.
 */
function laterHits(doc: WorkingAppSpec, session: SessionState, taken: Set<string>): TriggerHit[] {
  const hits: TriggerHit[] = [];
  const add = (target: string, note: string): void => {
    if (taken.has(target)) return;
    taken.add(target);
    hits.push({ target, note });
  };
  for (const id of unusedTypeIds(doc)) add(id, "unused data type");
  for (const c of doc.components) {
    const cases = componentDangling(doc, c.id);
    if (cases.length > 0) add(c.id, "dangling component");
  }
  for (const g of goneFields(doc)) add(g.id, "gone field");
  for (const id of answersNotYetRequirements(doc, session)) add(id, "answer not yet a requirement");
  return hits;
}

/** Remove what a dangling component points at that is gone: slot fills and links to gone pages. */
function removeDanglingLinks(doc: WorkingAppSpec, componentId: string): "kept" | "emptied" {
  const c = doc.components.find((x) => x.id === componentId);
  if (c === undefined) return "kept";
  const ids = new Set([...doc.components.map((x) => x.id), ...doc.views.map((v) => v.id)]);
  for (const fill of Object.values(c.bindings.slots ?? {})) {
    if ("componentIds" in fill) fill.componentIds = fill.componentIds.filter((id) => ids.has(id));
  }
  const nav = c.bindings.nav;
  if (c.bindings.viewIds !== undefined) c.bindings.viewIds = c.bindings.viewIds.filter((id) => ids.has(id));
  if (nav !== undefined) {
    if (nav.landingViewId !== undefined && !ids.has(nav.landingViewId)) delete nav.landingViewId;
    if (nav.navControlType === "menu") {
      nav.items = nav.items.filter((i) => ids.has(i.viewId));
      if (nav.menuVisibleOn !== undefined) nav.menuVisibleOn = nav.menuVisibleOn.filter((id) => ids.has(id));
      if (nav.items.length === 0) return "emptied";
    } else if (nav.navControlType === "forward-back") {
      nav.pageOrder = nav.pageOrder.filter((id) => ids.has(id));
      if (nav.pageOrder.length === 0) return "emptied";
    } else {
      nav.links = nav.links.filter((l) => ids.has(l.fromViewId) && ids.has(l.toViewId));
      if (nav.links.length === 0) return "emptied";
    }
  }
  if (typeof c.parameterizes === "string" && !ids.has(c.parameterizes)) delete c.parameterizes;
  return "kept";
}

/**
 * The gone fields a list can stop using and keep working: a sort, a filter, a starting value
 * and the field repeats are dropped by. A field that gives an input its choices, a read its
 * people or its links, or a checklist its rows is the list's own shape: it is fixed by hand.
 */
const DROPPABLE: ReadonlySet<GoneField["how"]> = new Set(["sorted", "filtered", "started", "deduped"]);

/** Whether every gone field on the item is one it can stop using. */
function onlyDroppable(doc: WorkingAppSpec, target: string | undefined): boolean {
  return goneFields(doc).every((g) => g.id !== target || DROPPABLE.has(g.how));
}

/** Remove the sorts, filters, starting values and repeat checks that name a gone field on the item. */
function removeGoneFields(doc: WorkingAppSpec, target: string): void {
  for (const g of goneFields(doc)) {
    if (g.id !== target) continue;
    if (g.kind === "read") {
      const r = (doc.reads ?? []).find((x) => x.id === target)!;
      if (g.how === "sorted") delete r.orderBy;
      else if (g.how === "filtered") delete r.scope;
      else if (g.how === "deduped") delete r.inputFollows!.dedupeBy;
      else if (g.how === "started") for (const i of r.inputs ?? []) if (i.startsFrom !== undefined && "field" in i.startsFrom && i.startsFrom.field === g.field) delete i.startsFrom;
    } else {
      const holder = g.kind === "component" ? doc.components.find((x) => x.id === target) : doc.views.find((x) => x.id === target);
      if (g.how === "started") for (const i of holder?.inputs ?? []) if (i.startsFrom !== undefined && "field" in i.startsFrom && i.startsFrom.field === g.field) delete i.startsFrom;
    }
  }
}

// ---------------------------------------------------------------------------
// The card (no drawing: `notes/experiment-log.md` entries 3 and 16): one small card per gate
// item, beside the item, quoting its name. The question is the incomplete list's sentence for
// the item; the choices are the gate's for its kind, in the card's own words, remove last.
// ---------------------------------------------------------------------------

const T19_TITLE = "Before generating";

/** The words of each choice, by its subject and action. */
const T19_ROWS: Record<string, { label: string; secondLine?: string }> = {
  "requirement:build": { label: "Build it", secondLine: "The wizard asks what shows it and how." },
  "requirement:already-covered": { label: "It’s already covered", secondLine: "The app as a whole does this, with no piece of its own." },
  "requirement:remove": { label: "Remove it", secondLine: "Its answer stays." },
  "component:place": { label: "Place it on a page", secondLine: "The wizard asks which page." },
  "component:remove": { label: "Remove it" },
  "view:link": { label: "Link it from the menu", secondLine: "The menu question comes back with this page added." },
  "view:remove": { label: "Remove the page", secondLine: "Its components go back to be placed." },
  "dangling:fix": { label: "Fix it by hand", secondLine: "Takes you to it in the manual workflow." },
  "dangling:remove": { label: "Remove it" },
  "answer:decide": { label: "Decide now", secondLine: "The questions about this answer come back." },
  "answer:note": { label: "Leave it as a note", secondLine: "It stays among your answers; nothing is built for it." },
  "answer:remove": { label: "Remove it" },
  "field:fix": { label: "Fix it by hand", secondLine: "Takes you to it in the manual workflow." },
  "field:remove": { label: "Stop using that field", secondLine: "The list keeps its other settings." },
};

/** "Remove what is gone": a component that only lost a slot's fill or a page it led to keeps the rest. */
const REMOVE_LINKS = { label: "Remove what is gone", secondLine: "The rest of it stays." };

/** The incomplete list's cases each subject's card is about. */
const T19_CASES: Record<T19Answer["subject"], readonly IncompleteCase[] | undefined> = {
  requirement: ["not-built"],
  component: ["not-placed"],
  view: ["not-reached"],
  answer: ["not-a-requirement"],
  field: ["field-gone"],
  dangling: undefined,
};

/** The words before the quoted name, by the kind of item. */
const T19_LEADS: Record<string, string> = {
  answer: "your answer:",
  requirement: "the requirement:",
  dataType: "the data type:",
  read: "the list:",
  component: "the component:",
  view: "the page:",
};

/** The kind of item a gate target is. */
function kindOf(doc: WorkingAppSpec, target: string | undefined): string | undefined {
  if (doc.answers.some((a) => a.id === target)) return "answer";
  if (doc.requirements.some((r) => r.id === target)) return "requirement";
  if ((doc.dataTypes ?? []).some((t) => t.id === target)) return "dataType";
  if ((doc.reads ?? []).some((r) => r.id === target)) return "read";
  if (doc.components.some((c) => c.id === target)) return "component";
  if (doc.views.some((v) => v.id === target)) return "view";
  return undefined;
}

/** Beside the item: its text card, its data type's card (a list's, the type it returns), its tile, or the views. */
function t19Place(doc: WorkingAppSpec, kind: string | undefined, target: string | undefined): Place {
  switch (kind) {
    case "answer":
      return { beside: "answers", item: target! };
    case "requirement":
      return { beside: "requirements", item: target! };
    case "dataType":
      return besideType(doc, target);
    case "read":
      return besideType(doc, returnedTypeIds((doc.reads ?? []).find((r) => r.id === target)?.returns)[0]);
    case "component":
      return { beside: "components", item: target! };
    default:
      return { beside: "views" };
  }
}

/** The item's name and the sentence of what is missing, from the one incomplete list. */
function t19Said(doc: WorkingAppSpec, session: SessionState, subject: T19Answer["subject"], target: string | undefined): { name: string; sentence: string } {
  const cases = T19_CASES[subject];
  const readAt = (doc.reads ?? []).findIndex((r) => r.id === target);
  const record = incompleteList(doc, session, []).find(
    (r) =>
      (cases === undefined || cases.includes(r.case)) &&
      (r.item.id === target || (r.case === "field-gone" && r.path[0] === "reads" && r.path[1] === readAt)),
  );
  const name = record?.item.id === target ? record!.name : nameOfTarget(doc, target);
  return { name, sentence: record?.sentence ?? "" };
}

function nameOfTarget(doc: WorkingAppSpec, target: string | undefined): string {
  const named = [...doc.answers.map((a) => ({ id: a.id, name: a.text })), ...doc.requirements.map((r) => ({ id: r.id, name: r.description })), ...(doc.dataTypes ?? []), ...(doc.reads ?? []).map((r) => ({ id: r.id, name: r.name ?? r.id })), ...doc.components, ...doc.views];
  return named.find((i) => i.id === target)?.name ?? target ?? "";
}

/** The card for the gate item `target`. */
export function t19Card(doc: WorkingAppSpec, session: SessionState, target: string | undefined): Card {
  const choices = t19Choices(doc, session, target);
  const subject = (choices[0]?.value as T19Answer | undefined)?.subject ?? "dangling";
  const onlyLinks =
    subject === "dangling" &&
    doc.components.some((c) => c.id === target) &&
    componentDangling(doc, target!).every((k) => k === "slot-gone" || k === "page-gone");
  // Remove always last (wizard-flow T19, the dangling clause).
  const ordered = [...choices.filter((c) => (c.value as T19Answer).action !== "remove"), ...choices.filter((c) => (c.value as T19Answer).action === "remove")];
  const options: ChoiceOption[] = ordered.map((c) => {
    const value = c.value as T19Answer;
    const words = onlyLinks && value.action === "remove" ? REMOVE_LINKS : (T19_ROWS[`${value.subject}:${value.action}`] ?? { label: c.label });
    return { label: words.label, ...(words.secondLine !== undefined ? { secondLine: words.secondLine } : {}), value: { ...value } };
  });
  const kind = kindOf(doc, target);
  const { name, sentence } = t19Said(doc, session, subject, target);
  const left = t19.trigger(doc, { ...session, generationRequested: true }).length;
  const quote: Quote = { lead: T19_LEADS[kind ?? ""] ?? "", text: name };
  return {
    step: "gate",
    title: T19_TITLE,
    counter: `${Math.max(left, 1)} left`,
    prompt: `${sentence === "Not yet a requirement." ? "This answer is not yet a requirement." : sentence} What should happen?`.trim(),
    quote,
    controls: [{ kind: "choice", key: "choice", sections: [{ options }] }],
    button: "Next",
    place: t19Place(doc, kind, target),
  };
}

export const t19: Template<T19Answer> = {
  id: "T19",
  title: "Generation gate: unbound requirements + unplaced components",
  grounding: "grounded — decisions.md 2026-07-03 / DQ-47; extended same day / DQ-48; slot placement DQ-49",
  trigger: (doc, session) => {
    if (!session.generationRequested) return [];
    const original = [...originalHits(doc), ...unreachableViews(doc, session)];
    return [...original, ...laterHits(doc, session, new Set(original.map((h) => h.target!)))];
  },
  prompt:
    "Nothing in the app is built yet to <description>. What should happen? (component: <name> isn't shown anywhere — place it or remove it? view: nothing leads to <page> — link it from the menu, or remove the page?)",
  responseMode: "closed-choice",
  run: ({ doc, session, target }, sofar) => {
    const picked = sofar[0]?.choice;
    if (picked !== undefined && picked !== null && typeof picked === "object" && !Array.isArray(picked)) return { done: picked as unknown as T19Answer };
    return { card: t19Card(doc, session, target) };
  },
  options: {
    kind: "computed",
    describe: "the choices for the kind of thing the gate item is about: a requirement, a component or a view",
    choices: (doc, session, target) => t19Choices(doc, session, target),
  },
  checks: (doc, session, answer, target) => [
    ...checkAnswer(answer, () => {}),
    ...offeredValueProblems(answer, t19Choices(doc, session, target)),
  ],
  mutate: (doc, session, a, target) => {
    if (a.subject === "dangling" || a.subject === "answer" || a.subject === "field") {
      // "fix it by hand" writes nothing: the builder opens the item's form, and the item
      // is reported again until it is fixed (`reopens`, below).
      if (target === undefined || a.action === "fix") return;
      if (a.subject === "answer") {
        if (a.action === "note") session.answerZero.add(target);
        else if (a.action === "remove") deleteItem(doc, session, { kind: "answer", id: target });
        // "decide now" re-opens the classification (`reopens`).
        return;
      }
      if (a.subject === "field") {
        removeGoneFields(doc, target);
        return;
      }
      if ((doc.dataTypes ?? []).some((t) => t.id === target)) {
        deleteItem(doc, session, { kind: "dataType", id: target });
        return;
      }
      // A component: a gone slot fill or page link goes (the fill or the link, not the
      // component; a menu left with no pages goes whole); a gone data type, read or
      // requirement takes the component with it.
      const cases = componentDangling(doc, target);
      const onlyLinks = cases.every((k) => k === "slot-gone" || k === "page-gone");
      if (onlyLinks && removeDanglingLinks(doc, target) === "kept") return;
      deleteItem(doc, session, { kind: "component", id: target });
      return;
    }
    if (a.subject === "requirement") {
      const r = doc.requirements.find((req) => req.id === target);
      if (!r) return;
      if (a.action === "already-covered") {
        r.realization = "implicit"; // the recorded sign-off — the only writer of this slot
      } else if (a.action === "remove") {
        // The engine's own deletion: its answer stays, and the questions about what pointed
        // at it (its answer's classification, a component's) are forgotten.
        deleteItem(doc, session, { kind: "requirement", id: r.id });
      }
      // "build" mutates nothing — it queues T15/T12 over the requirement.
    } else if (a.subject === "component") {
      if (a.action !== "remove" || target === undefined) return; // "place" queues T20
      deleteItem(doc, session, { kind: "component", id: target });
    } else if (a.action === "link") {
      // Offer navigation over this view again: T10's trigger sees a top-level view it has
      // not been offered over and proposes the current menu with it appended (DQ-66).
      if (target !== undefined) session.navViewSet.delete(target);
    } else {
      if (target === undefined) return;
      deleteItem(doc, session, { kind: "view", id: target });
      // An unreachable view can still be a direct link's SOURCE or a menu's visibility
      // entry; drop those references so the nav config stays closed over views[].
      for (const c of doc.components) {
        const nav = c.bindings.nav;
        if (nav === undefined) continue;
        if (nav.navControlType === "direct") nav.links = nav.links.filter((l) => l.fromViewId !== target);
        if (nav.navControlType === "menu" && nav.menuVisibleOn !== undefined) {
          nav.menuVisibleOn = nav.menuVisibleOn.filter((id) => id !== target);
        }
        if (c.bindings.viewIds !== undefined) c.bindings.viewIds = c.bindings.viewIds.filter((id) => id !== target);
      }
      // Its components lose their placement here; T20's trigger picks them up again.
    }
  },
  queues: (_doc, _session, a) => {
    if (a.subject === "requirement" && a.action === "build") return ["T15"];
    if (a.subject === "component" && a.action === "place") return ["T20"];
    if (a.subject === "view" && a.action === "link") return ["T10"];
    return [];
  },
  // `link` re-opens T10 (its trigger does the work; the key is cleared for clarity) and
  // this gate item itself, so a still-unreachable view is reported again if the re-offer
  // is declined — the gate never falls silent on a standing defect.
  //
  // The later entries re-open themselves, so an item still incomplete after the answer
  // (fixed by hand or not, or with a second gone reference) is reported again; "decide
  // now" re-opens the answer's classification.
  reopens: (_doc, _session, a, target) => {
    const self = { templateId: "T19" as const, ...(target !== undefined ? { target } : {}) };
    if (a.subject === "view" && a.action === "link") return [{ templateId: "T10" }, self];
    if (a.subject === "answer" && a.action === "decide") return [{ templateId: "T3", ...(target !== undefined ? { target } : {}) }, self];
    if (a.subject === "dangling" || a.subject === "answer" || a.subject === "field") return [self];
    return [];
  },
  mayQueue: ["T15", "T20", "T10"],
  notes: [
    "The implicit mark is a DELIBERATE CLAIM, not an escape hatch: if the intent names a capability nothing realizes, the honest choice is build it; the mark is for genuinely emergent coverage (a 'see X' fully subsumed by a broader view).",
    "generationRequested is a session event (the user asks to generate / marks the spec done) — no document trace.",
    "The unreachable-view item is the backstop for a declined navigation re-offer (DQ-66): `link` re-opens T10 with the page appended to the current menu; the item re-opens itself so a second decline is reported again at the gate.",
  ],
};
