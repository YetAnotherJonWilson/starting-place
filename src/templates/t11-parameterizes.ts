import { checkAnswer } from "../engine/answer-checks";
import { newId, takenIdProblems } from "../engine/ids";
import { assertDoUiPiece, componentInputs, inputTypeEquals } from "./inputs";
import type { TypedInput } from "../types/appspec";
import type { Card, CardAnswer, ChoiceOption, ChoiceSection, RunContext, RunStep } from "./cards";
import { askedKey, findType, labelsOnly, refusal, type Template, type WorkingAppSpec } from "./support";

export type T11Answer =
  | { species: "drill-down"; open: false }
  /**
   * `detailViewId` names the detail view: an existing one, or a new one. Without it a new
   * view is made, its id made by the engine (`schema/v0.md` § Validity, *Ids*).
   */
  /**
   * `detailComponentName`, given with a new view, also makes the page's one component: a
   * `detail` of the list's own data, named so, made and placed with no question of its own,
   * so the page shows the selected item in full. The card path gives it; without it the new
   * page starts empty and its components are placed at T20.
   */
  | { species: "drill-down"; open: true; detailViewId?: string; detailViewName?: string; detailComponentName?: string }
  /**
   * Species B (typed 2026-09-04, DQ-69 + DQ-70): this do-ui piece's value is the LIVE
   * source of `input` on the read component, when it names one. Without `input` the edge is
   * bare: the piece narrows what the component shows on screen (a search box, DQ-24 / rider 4),
   * complete whatever inputs the component declares (ruled 2026-12-11). The source must be a
   * do-ui piece: a form that stores something is refused (DQ-70's bug, fixed).
   */
  | { species: "input-to-read"; readComponentId: string; input?: string };

// ---------------------------------------------------------------------------
// The run (`notes/build-log.md` entry 3, in appspec-design): no scenario draws it.
// ---------------------------------------------------------------------------

const nameOf = (doc: WorkingAppSpec, id: string | undefined): string => doc.components.find((c) => c.id === id)?.name ?? "";

/** Whether a component shows saved information: it answers a read, or binds one. */
function showsRead(doc: WorkingAppSpec, c: WorkingAppSpec["components"][number]): boolean {
  if ((c.bindings.readIds ?? []).length > 0) return true;
  return (c.bindings.requirementIds ?? []).some((rid) => doc.requirements.find((r) => r.id === rid)?.type === "read");
}

function t11Card(componentId: string, step: string, counter: string, prompt: string, controls: Card["controls"], extra: Partial<Card> = {}): Card {
  return { step, title: "Connecting components", counter, prompt, controls, button: "Next", place: { beside: "components", item: componentId }, ...extra };
}

/**
 * The pages a list's item could open that already exist: each page holding a detail of one
 * of the list's data types (wizard-flow T11, "linking to it, or creating it"), other than a
 * page the list itself is on.
 */
function detailPages(doc: WorkingAppSpec, c: WorkingAppSpec["components"][number] | undefined): WorkingAppSpec["views"] {
  if (c === undefined) return [];
  const types = c.bindings.dataTypeIds ?? [];
  return doc.views.filter(
    (v) =>
      !v.componentIds.includes(c.id) &&
      v.componentIds.some((id) => {
        const shown = doc.components.find((comp) => comp.id === id);
        return shown?.componentType === "detail" && (shown.bindings.dataTypeIds ?? []).some((t) => types.includes(t));
      }),
  );
}

function drillRun(doc: WorkingAppSpec, componentId: string, sofar: readonly CardAnswer[]): RunStep<T11Answer> {
  const c = doc.components.find((comp) => comp.id === componentId);
  const typeName = (c?.bindings.dataTypeIds ?? []).map((id) => findType(doc, id)?.name).find((n) => n !== undefined) ?? "";
  const name = nameOf(doc, componentId);
  const pages = detailPages(doc, c);
  const open = sofar[0]?.open;
  if (open === undefined) {
    const option = (label: string, secondLine: string, value: boolean | string): ChoiceOption => ({ label, secondLine, value });
    const sections: ChoiceSection[] = [
      {
        options: [
          option("Open a page for the item", typeName !== "" ? `a new page that shows one ${typeName} in full` : "a new page that shows it in full", true),
          option("Nothing", "the list only shows them", false),
        ],
      },
    ];
    if (pages.length > 0) {
      sections.push({
        header: "Or open a page you already have",
        options: pages.map((v) => option(v.name, typeName !== "" ? `already shows one ${typeName} in full` : "already shows one in full", v.id)),
      });
    }
    return {
      card: t11Card(componentId, "selects", "Selecting an item", `When someone selects an item in “${name}”, what happens?`, [
        { kind: "choice", key: "open", sections },
      ], { explanation: "A list often opens a page with the whole record. That page is reached from the list, not from the menu." }),
    };
  }
  if (typeof open === "string" && pages.some((v) => v.id === open)) return { done: { species: "drill-down", open: true, detailViewId: open } };
  if (open !== true) return { done: { species: "drill-down", open: false } };
  const pageName = sofar[1]?.detailViewName;
  if (typeof pageName !== "string") {
    return {
      card: t11Card(componentId, "page-name", "Selecting an item", "What is the new page called?", [
        { kind: "line", key: "detailViewName", label: "Page name", required: true, prefill: typeName !== "" ? `${typeName} details` : "Details" },
      ], { button: "Done" }),
    };
  }
  return { done: { species: "drill-down", open: true, detailViewName: pageName, detailComponentName: pageName } };
}

/** The kinds a search box or a filter narrows: the ones that show rows of records. */
export const SEARCHED_KINDS: ReadonlySet<string> = new Set(["list", "table", "gallery", "checklist", "calendar"]);

type Comp = WorkingAppSpec["components"][number];

/** A filter's own input: one value of a choice field, which the component it narrows must show. */
function filterInput(c: Comp | undefined): (TypedInput & { type: { field: { dataTypeId: string; field: string } } }) | undefined {
  if (c?.componentType !== "filter") return undefined;
  return (c.inputs ?? []).find((i): i is TypedInput & { type: { field: { dataTypeId: string; field: string } } } => "field" in i.type);
}

/** Whether a filter can narrow `c`: it shows the type of the filter's choice field. */
function filterNarrows(own: ReturnType<typeof filterInput>, c: Comp): boolean {
  return own !== undefined && (c.bindings.dataTypeIds ?? []).includes(own.type.field.dataTypeId);
}

function inputRun(doc: WorkingAppSpec, componentId: string, sofar: readonly CardAnswer[]): RunStep<T11Answer> {
  const name = nameOf(doc, componentId);
  const readComponentId = sofar[0]?.readComponentId;
  if (typeof readComponentId !== "string") {
    const shows = doc.components.filter((c) => c.id !== componentId && showsRead(doc, c));
    // A search box narrows a list, table, gallery, checklist or calendar; anything else it would leave
    // as it is. Offered all when none is formed yet, so the question can still be answered.
    // A filter, the ones of these that show its choice field's type.
    const self = doc.components.find((c) => c.id === componentId);
    const narrows = self?.componentType === "search" || self?.componentType === "filter";
    let searched = narrows ? shows.filter((c) => c.componentType !== undefined && SEARCHED_KINDS.has(c.componentType)) : [];
    const own = filterInput(self);
    if (own !== undefined && searched.some((c) => filterNarrows(own, c))) searched = searched.filter((c) => filterNarrows(own, c));
    const options: ChoiceOption[] = (searched.length > 0 ? searched : shows).map((c) => ({ label: c.name, value: c.id }));
    return {
      card: t11Card(componentId, "drives", "What it drives", `When someone sets “${name}”, which component does it change?`, [
        { kind: "choice", key: "readComponentId", sections: [{ options }] },
      ], { explanation: "Pick the component that shows saved information and changes with this control’s value. It stays on screen; nothing opens." }),
    };
  }
  const consumer = doc.components.find((c) => c.id === readComponentId);
  const declared = consumer === undefined ? [] : componentInputs(doc, consumer);
  // A filter fills the input of its own type, which it adds when the component has none.
  const own = filterInput(doc.components.find((c) => c.id === componentId));
  if (own !== undefined && consumer !== undefined && filterNarrows(own, consumer)) {
    const same = declared.filter((i) => inputTypeEquals(i.type, own.type));
    if (same.length === 1) return { done: { species: "input-to-read", readComponentId, input: same[0]!.name } };
    if (same.length === 0) return { done: { species: "input-to-read", readComponentId } };
  }
  // A search box fills no input: its words narrow what the component shows on screen (ruled 2026-12-11).
  const self = doc.components.find((c) => c.id === componentId);
  if (declared.length === 0 || self?.componentType === "search") return { done: { species: "input-to-read", readComponentId } };
  const input = sofar[1]?.input;
  if (typeof input !== "string") {
    return {
      card: t11Card(componentId, "which-input", "What it drives", `Which of “${consumer?.name ?? ""}”’s settings does “${name}” fill?`, [
        { kind: "choice", key: "input", sections: [{ options: declared.map((i) => ({ label: i.name, value: i.name })) }] },
      ], { button: "Done" }),
    };
  }
  return { done: { species: "input-to-read", readComponentId, input } };
}

/** T11's run: the drill-down's two cards, or the one or two cards of a control that drives a read. */
function t11Run({ doc, target }: RunContext, sofar: readonly CardAnswer[]): RunStep<T11Answer> {
  const componentId = target ?? "";
  const c = doc.components.find((comp) => comp.id === componentId);
  // Species A's target is a list (the trigger's note "drill-down"); species B's is the input piece.
  return c?.componentType === "list" && c.parameterizes === undefined && !isInputPiece(doc, c)
    ? drillRun(doc, componentId, sofar)
    : inputRun(doc, componentId, sofar);
}

function isInputPiece(doc: WorkingAppSpec, c: WorkingAppSpec["components"][number]): boolean {
  const ids = c.bindings.requirementIds ?? [];
  return ids.length > 0 && ids.every((rid) => doc.requirements.find((r) => r.id === rid)?.type === "do-ui");
}

/**
 * T11 — Parameter edge: a component's output parameterizes a read.
 *
 * Two species by two triggers: (A) drill-down — a collection component's item selection
 * opens a detail view (view-target; the master-detail edge, view-level structure); (B) a
 * `do-ui` input feeding a SEPARATE read component (component-target — T15 chose two, and the
 * tie is modeled structure, superseding DQ-20b's "app-level wiring"). The target id resolves
 * by namespace (a view vs a component), and that determines whether the edge navigates —
 * not stored separately.
 */
export const t11: Template<T11Answer> = {
  id: "T11",
  title: "Parameter edge: drill-down / input→read",
  grounding: "grounded — decisions.md 2026-05-27 / DQ-6; generalized 2026-06-07; both species exercised by #6 (DQ-24)",
  trigger: (doc, session) =>
    // Species A is doc-computable: a collection-bound list with no parameterizes, not yet
    // asked ("nothing" leaves no trace — finding 10). Species B is queue-driven from T15.
    doc.components
      .filter(
        (c) =>
          c.componentType === "list" &&
          c.parameterizes === undefined &&
          (c.bindings.dataTypeIds ?? []).some((id) => findType(doc, id)?.cardinality === "collection") &&
          !session.asked.has(askedKey("T11", c.id)),
      )
      .map((c) => ({ target: c.id, note: "drill-down" })),
  prompt:
    "A — When someone selects an item in <this list>, what happens? B — When someone supplies a value in <this input>, which read does it drive?",
  responseMode: ["closed-choice", "select-from-prior-text"],
  run: t11Run,
  options: { kind: "static", choices: labelsOnly(["open a detail view", "nothing"]) },
  // The offered choices ("open a detail view", "nothing") are not the answer's values, so
  // `species` and `open` are not checked, only that each is there; they are read to know
  // which other keys the arm needs. That `readComponentId` names a component, `mutate` checks.
  // A supplied `detailViewId` that names no existing view is a new view's id, refused when
  // it already appears in the snapshot.
  checks: (doc, session, answer) => {
    let detailView = false;
    const problems = checkAnswer(answer, (a) => {
      if (!a.present("species")) return;
      if (a.value("species") === "drill-down") {
        if (!a.present("open")) return;
        if (a.value("open") === false) return;
        a.id("detailViewId", true);
        a.name("detailViewName", true);
        a.name("detailComponentName", true);
        detailView = true;
      } else {
        a.id("readComponentId");
        a.text("input", true);
      }
    });
    return detailView
      ? [...problems, ...takenIdProblems({ doc, session }, answer, ["detailViewId"], doc.views.map((v) => v.id))]
      : problems;
  },
  mutate: (doc, session, a, target) => {
    const c = doc.components.find((comp) => comp.id === target);
    if (!c) return;
    if (a.species === "drill-down") {
      if (!a.open) return; // "nothing" — recorded only in the asked ledger
      const detailViewId = a.detailViewId ?? newId({ doc, session }, "view");
      c.parameterizes = detailViewId;
      if (!doc.views.some((v) => v.id === detailViewId)) {
        const componentIds: string[] = [];
        if (a.detailComponentName !== undefined) {
          // The page's detail of the selected item: the list's own requirements and data.
          const id = newId({ doc, session }, "component");
          doc.components.push({
            id,
            name: a.detailComponentName,
            componentType: "detail",
            origin: "first-party",
            bindings: structuredClone(c.bindings),
          });
          componentIds.push(id);
        }
        doc.views.push({ id: detailViewId, name: a.detailViewName ?? "detail", componentIds });
      }
    } else {
      // The live source (DQ-62/DQ-70): only a do-ui piece may drive a read in place.
      assertDoUiPiece(doc, c.id, c.bindings.requirementIds ?? [], "the live source", []);
      const consumer = doc.components.find((comp) => comp.id === a.readComponentId);
      if (consumer === undefined) throw refusal(["readComponentId"], `input-to-read: no component ${a.readComponentId}`);
      let declared = componentInputs(doc, consumer);
      // A filter narrowing a component that shows its choice field's type, with no input of
      // that type yet: the component gets one, named as the filter's own (numbered on a clash),
      // and the filter fills it (ruled 2026-12-06).
      const filterOwn = filterInput(c);
      let input = a.input;
      if (input === undefined && filterOwn !== undefined && filterNarrows(filterOwn, consumer) && !declared.some((i) => inputTypeEquals(i.type, filterOwn.type))) {
        let name = filterOwn.name;
        for (let n = 2; declared.some((i) => i.name === name); n++) name = `${filterOwn.name}${n}`;
        consumer.inputs = [...(consumer.inputs ?? []), { name, type: structuredClone(filterOwn.type) }];
        declared = componentInputs(doc, consumer);
        input = name;
      }
      if (input === undefined) {
        c.parameterizes = a.readComponentId; // the consumer stays on screen; nothing navigates — the bare edge, a narrowing on screen
        return;
      }
      const filled = declared.find((i) => i.name === input);
      if (filled === undefined) {
        throw refusal(["input"], `${consumer.id} declares no input ${input}${declared.length > 0 ? ` (it declares ${declared.map((i) => i.name).join(", ")})` : " (it declares none — leave input out for a search over a plain self read)"}`);
      }
      // A control that declares its own typed input passes that value along: the types must agree.
      const own = c.inputs ?? [];
      if (own.length > 0 && !own.some((i) => inputTypeEquals(i.type, filled.type))) {
        throw refusal(["input"], `${c.id}'s own inputs (${own.map((i) => i.name).join(", ")}) are not the type of ${consumer.id}'s input ${filled.name} — the live source's value must be one of the same type`);
      }
      c.parameterizes = { target: consumer.id, input: filled.name };
    }
  },
  queues: (_doc, _session, a) => (a.species === "drill-down" && a.open ? ["T20", "T10"] : []),
  mayQueue: ["T20", "T10"],
  notes: [
    "A directly-created detail view lands in views[] and is renameable at T20; reaching ≥2 views unlocks T10.",
    "With detailComponentName (the card path), the new detail view gets its one component: a `detail` bound as the list is, so the page is never left empty.",
    "The edge is not a requirement and not chrome.",
    "A filter (componentType 'filter', ruled 2026-12-06) is offered the lists, tables, galleries, checklists and calendars that show its choice field's type; one with no input of that type gets one, named as the filter's own, and the filter fills it.",
    "Species B is the LIVE source of a typed input (DQ-69 + DQ-70, 2026-09-04): its source must be a do-ui piece — one that realizes no do-data requirement (a settings form is refused by name; a saved value a display should START from is the input's startsFrom, declared at the read question); it may name an input the target declares, and without one its edge is bare, a narrowing on screen, complete whatever the target declares (ruled 2026-12-11); a control with its own typed input must pass a value of the same type.",
  ],
};
