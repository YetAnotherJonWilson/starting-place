/**
 * The one incomplete list (`builder/ui-spec.md` § 3 item 3, "One incomplete list", in
 * appspec-design): every record of what is unfinished, computed from the document and the
 * session. It feeds the Generate gate's modal, the map's marks and their hover text, the
 * delete confirm and the data type form's check at Save. Each record names the item, says
 * what is missing in one sentence, and offers one fix line in the voice of `ui-02`'s
 * (build-log entry 16).
 *
 * The groups: the fifteen holes emission refuses (their sentences are `schema/v0.md`'s,
 * from `Engine.holes`); the three the gate asks about (a requirement nothing builds, a
 * component on no page, a page nothing leads to); § 1 item 18's dangling cases (a data type
 * nothing uses, a component whose data type, read or requirement is gone, a composite with a
 * gone child, a menu leading to a gone page); an answer not yet a requirement nor left as a
 * note (2026-11-22); a list sorted by, filtered by or started from a gone field
 * (2026-11-23); and any other reference to an item that is gone, which emission refuses.
 */

import type { Problem } from "./problems";
import type { Read, TypedInput } from "../types/appspec";
import {
  boundRequirementIds,
  isNavComponent,
  placedComponentIds,
  reachableViewIds,
  returnedTypeIds,
  type SessionState,
  type TriggerHit,
  type WorkingAppSpec,
} from "../templates/support";
import {
  allIds,
  componentIdsNamedBy,
  typeIdsNamedByRead,
  typeIdsNamedByType,
  viewIdsNamedBy,
  type ItemKind,
} from "./document-edits";

/** What a record is about. */
export type IncompleteCase =
  // The fifteen holes, in `schema/v0.md`'s order.
  | "no-name"
  | "no-kind"
  | "no-cardinality"
  | "no-identity"
  | "no-realization"
  | "no-choices"
  | "no-sub-fields"
  | "no-input-chosen"
  | "open-not-accepted"
  | "no-data"
  | "no-fields"
  | "no-review"
  | "no-checklist-roles"
  | "empty-page"
  | "no-answers"
  // The gate's three.
  | "not-built"
  | "not-placed"
  | "not-reached"
  // § 1 item 18's dangling cases.
  | "unused-type"
  | "type-gone"
  | "read-gone"
  | "requirement-gone"
  | "slot-gone"
  | "page-gone"
  // 2026-11-22 and 2026-11-23.
  | "not-a-requirement"
  | "field-gone"
  // Any other reference to a gone item.
  | "reference-gone";

/** One record of the incomplete list. */
export interface Incomplete extends Problem {
  where: "document";
  /** The item the record is about; `app` for the app as a whole (its name, kind, answers). */
  item: { kind: ItemKind | "app"; id?: string };
  /** The item's name as the person wrote it (an answer's text, a requirement's wording). */
  name: string;
  case: IncompleteCase;
  /** The fix offered, one sentence (or two joined by a semicolon). */
  fix: string;
  /**
   * The delete confirm's phrase after the item's quoted name, as `ui-04` draws it ("will
   * have no requirement"): the confirm reads “Name” plus this, the phrases joined by
   * semicolons after "Marked incomplete:".
   */
  soon: string;
}

/** The words of each case: the fix line and the confirm's phrase. Sentences are per record. */
const WORDS: Record<Exclude<IncompleteCase, "field-gone">, { fix: string; soon: string }> = {
  "no-name": { fix: "Name the app; the dialog will ask.", soon: "will have no name" },
  "no-kind": { fix: "Choose what kind of app it is; the dialog will ask.", soon: "will have no kind" },
  "no-cardinality": { fix: "Open the data type and choose whether you keep several or one.", soon: "will not say whether you keep several" },
  "no-identity": { fix: "Open the data type and choose.", soon: "will not say whether people work on the same records" },
  "no-realization": { fix: "Choose how it shows; the dialog will ask.", soon: "will not say how it shows" },
  "no-choices": { fix: "Open the data type and add the choices.", soon: "will have a choice with no choices" },
  "no-sub-fields": { fix: "Open the data type and add what each one has.", soon: "will have a list with no fields" },
  "no-input-chosen": { fix: "Choose which input the selected item fills; the dialog will ask.", soon: "will not say which input it fills" },
  "open-not-accepted": { fix: "Accept it as described, or choose another way to show it.", soon: "will not be accepted as it stands" },
  "no-data": { fix: "Attach a data type to it, or mark it covered; the dialog will ask.", soon: "will have no data" },
  "no-fields": { fix: "Open the data type and add a field.", soon: "will have no fields" },
  "no-review": { fix: "Set up the review of conflicts; the dialog will ask.", soon: "will have no review set up" },
  "no-checklist-roles": { fix: "Choose each row's text and the field its checkbox sets; the dialog will ask.", soon: "will not say which fields it uses" },
  "empty-page": { fix: "Put a component on it, or delete it.", soon: "will have no components" },
  "no-answers": { fix: "Tell the wizard one thing a person should be able to do in it.", soon: "will have no answers" },
  "not-built": { fix: "Build it, remove it, or mark it covered; the Generate list will ask.", soon: "will be built by nothing" },
  "not-placed": { fix: "Place it on a page, or delete it; the Generate list will ask.", soon: "will be in no view" },
  "not-reached": { fix: "Link it from the menu, or delete it; the Generate list will ask.", soon: "will be reached by nothing" },
  "unused-type": { fix: "Bind it to a requirement, or delete it; the Generate list will ask.", soon: "will be used by nothing" },
  "type-gone": { fix: "Bind it to a data type, or delete it; the Generate list will ask.", soon: "will have no data" },
  "read-gone": { fix: "Bind it to a data type, or delete it; the Generate list will ask.", soon: "will have no data" },
  "requirement-gone": { fix: "Point it at a requirement, or delete it; the Generate list will ask.", soon: "will have no requirement" },
  "slot-gone": { fix: "Fill the slot again, or empty it; the Generate list will ask.", soon: "will have an empty slot" },
  "page-gone": { fix: "Point it at another page, or remove that link; the Generate list will ask.", soon: "will lead to a page that is gone" },
  "not-a-requirement": { fix: "Decide whether this is something the app must do, or leave it as a note.", soon: "will have no requirement" },
  "reference-gone": { fix: "Open it and choose again, or delete it.", soon: "will point at something that is gone" },
};

/** The sentence of each dangling and new case (holes and gate items keep their own). */
const SENTENCE: Partial<Record<IncompleteCase, string>> = {
  "unused-type": "Nothing uses this data type now.",
  "type-gone": "Its data type was deleted.",
  "read-gone": "The data it reads was deleted.",
  "requirement-gone": "Its requirement was deleted.",
  "slot-gone": "A component in one of its slots was deleted.",
  "page-gone": "It leads to a page that was deleted.",
  "not-a-requirement": "Not yet a requirement.",
  "reference-gone": "It points at something that was deleted.",
};

/** The fifteen holes' cases, by the shape of the hole's path. */
function holeCase(path: readonly (string | number)[]): IncompleteCase | undefined {
  const [top, , slot, , sub] = path;
  if (path.length === 1) return top === "app" ? "no-name" : top === "archetype" ? "no-kind" : top === "answers" ? "no-answers" : undefined;
  if (top === "requirements" && path.length === 2) return "no-data";
  if (top === "components" && path.length === 2) return "no-realization";
  if (top === "components") {
    return slot === "parameterizes" ? "no-input-chosen" : slot === "acceptedAsTerminal" ? "open-not-accepted" : slot === "componentConfig" ? "no-checklist-roles" : undefined;
  }
  if (top === "views") return "empty-page";
  if (top === "dataTypes") {
    if (slot === "cardinality") return "no-cardinality";
    if (slot === "mergeIdentity") return "no-identity";
    if (slot === "origin") return "no-review";
    if (slot === "fields" && path.length === 3) return "no-fields";
    if (slot === "fields" && sub === "values") return "no-choices";
    if (slot === "fields" && sub === "fields") return "no-sub-fields";
  }
  return undefined;
}

const KIND_OF_LIST: Record<string, ItemKind> = {
  answers: "answer",
  requirements: "requirement",
  dataTypes: "dataType",
  reads: "read",
  methods: "method",
  components: "component",
  views: "view",
};

/** An item's name as the person wrote it. */
export function nameOf(doc: WorkingAppSpec, kind: ItemKind | "app", id?: string): string {
  if (kind === "app") return doc.app?.name ?? "The app";
  const item = ((doc as unknown as Record<string, Record<string, unknown>[] | undefined>)[
    Object.keys(KIND_OF_LIST).find((k) => KIND_OF_LIST[k] === kind)!
  ] ?? []).find((i) => i.id === id);
  if (item === undefined) return id ?? "";
  const text = kind === "answer" ? item.text : kind === "requirement" ? item.description : (item.name ?? item.description);
  return typeof text === "string" ? text : (id ?? "");
}

/**
 * The views nothing reaches, as the gate reports them (DQ-66): only where chrome navigation
 * exists, and only views navigation has been offered over (T10 is about to ask otherwise).
 */
export function unreachableViews(doc: WorkingAppSpec, session: SessionState): TriggerHit[] {
  if (doc.views.length < 2 || !doc.components.some(isNavComponent)) return [];
  const reached = reachableViewIds(doc);
  return doc.views
    .filter((v) => !reached.has(v.id) && session.navViewSet.has(v.id))
    .map((v) => ({ target: v.id, note: "unreachable view" }));
}

/** A data type is used when a requirement, a component or a read names it (T19's first dangling case). */
export function unusedTypeIds(doc: WorkingAppSpec): string[] {
  const used = new Set<string>();
  for (const r of doc.requirements) for (const id of r.dataTypeIds ?? []) used.add(id);
  for (const c of doc.components) {
    for (const id of c.bindings.dataTypeIds ?? []) used.add(id);
    for (const id of c.bindings.union?.memberTypeIds ?? []) used.add(id);
  }
  for (const r of doc.reads ?? []) for (const id of typeIdsNamedByRead(r)) used.add(id);
  return (doc.dataTypes ?? []).map((t) => t.id).filter((id) => !used.has(id));
}

/** A record before its words are filled in. */
interface Found {
  case: IncompleteCase;
  kind: ItemKind | "app";
  id?: string;
  path: (string | number)[];
  sentence?: string;
  fix?: string;
  soon?: string;
}

/** A component's dangling cases, in the order the gate asks about them. */
export function componentDangling(doc: WorkingAppSpec, componentId: string): IncompleteCase[] {
  const c = doc.components.find((x) => x.id === componentId);
  if (c === undefined) return [];
  const ids = allIds(doc);
  const out: IncompleteCase[] = [];
  const gone = (list: readonly string[] | undefined): boolean => (list ?? []).some((id) => !ids.has(id));
  if (gone(c.bindings.dataTypeIds) || gone(c.bindings.union?.memberTypeIds)) out.push("type-gone");
  if (gone(c.bindings.readIds)) out.push("read-gone");
  if (gone(c.bindings.requirementIds)) out.push("requirement-gone");
  const fills = Object.values(c.bindings.slots ?? {}).flatMap((f) => ("componentIds" in f ? f.componentIds : []));
  if (gone(fills)) out.push("slot-gone");
  if (gone(viewIdsNamedBy(c))) out.push("page-gone");
  if (typeof c.parameterizes === "object" && !ids.has(c.parameterizes.target)) out.push("reference-gone");
  if (
    (c.inputs ?? []).some((i) => typeIdsOfInput(i).some((id) => !ids.has(id))) &&
    !out.includes("reference-gone")
  ) {
    out.push("reference-gone");
  }
  return out;
}

function typeIdsOfInput(i: { type: object; startsFrom?: object }): string[] {
  const out: string[] = [];
  const t = i.type as { dataTypeId?: string; field?: { dataTypeId: string } };
  if (t.dataTypeId !== undefined) out.push(t.dataTypeId);
  if (t.field !== undefined) out.push(t.field.dataTypeId);
  const s = i.startsFrom as { dataTypeId?: string } | undefined;
  if (s?.dataTypeId !== undefined) out.push(s.dataTypeId);
  return out;
}

/** A field gone from a list: where it was named, the slot's path, and how it was used. */
export interface GoneField {
  /** The read, component or view that names it. */
  kind: "read" | "component" | "view";
  id: string;
  path: (string | number)[];
  field: string;
  how: "sorted" | "filtered" | "started" | "valued" | "people" | "followed" | "deduped" | "labeled" | "checked" | "pictured" | "captioned" | "dated" | "merged";
}

/**
 * The places a list names a field its data type no longer has: a read's sort, its scope
 * (filtered by), and a typed input's starting value (started from), on a read, a component
 * or a view (decisions 2026-11-23, second); and every other slot that names a field, which
 * the working document accepts the same way: an input taking its values from a field, a
 * read's people taken from a field, its follow and the field it drops repeats by, a
 * checklist's two fields, an image's or gallery's picture and caption fields, a calendar's date and label fields, and the field a merged list is merged by. A data type that is
 * itself gone is a gone reference, not a gone field.
 */
export function goneFields(doc: WorkingAppSpec): GoneField[] {
  const types = new Map((doc.dataTypes ?? []).map((t) => [t.id, t]));
  const has = (typeId: string, field: string): boolean | undefined => {
    const t = types.get(typeId);
    return t === undefined ? undefined : t.fields.some((f) => f.name === field);
  };
  const out: GoneField[] = [];
  const starts = (kind: GoneField["kind"], id: string, at: (string | number)[], inputs: readonly TypedInput[] | undefined): void => {
    (inputs ?? []).forEach((i, n) => {
      const valued = "field" in i.type ? i.type.field : undefined;
      if (valued !== undefined && has(valued.dataTypeId, valued.field) === false) {
        out.push({ kind, id, path: [...at, "inputs", n, "type", "field", "field"], field: valued.field, how: "valued" });
      }
      const s = i.startsFrom as { dataTypeId?: string; field?: string } | undefined;
      if (s?.dataTypeId !== undefined && s.field !== undefined && has(s.dataTypeId, s.field) === false) {
        out.push({ kind, id, path: [...at, "inputs", n, "startsFrom", "field"], field: s.field, how: "started" });
      }
    });
  };
  /** The data type of a read's record-typed input: the one named, else its first. */
  const recordType = (r: Read, name: string | undefined): string | undefined => {
    const records = (r.inputs ?? []).flatMap((i) => ("dataTypeId" in i.type ? [{ name: i.name, typeId: i.type.dataTypeId }] : []));
    return (name !== undefined ? records.find((i) => i.name === name) : records[0])?.typeId;
  };
  (doc.reads ?? []).forEach((r, i) => {
    const returned = returnedTypeIds(r.returns).filter((id) => types.has(id));
    const missingOnSome = (field: string): boolean => returned.some((id) => has(id, field) === false);
    if (r.orderBy !== undefined && missingOnSome(r.orderBy.field)) {
      out.push({ kind: "read", id: r.id, path: ["reads", i, "orderBy", "field"], field: r.orderBy.field, how: "sorted" });
    }
    if (r.scope !== undefined) {
      if (typeof r.scope.by === "object" && missingOnSome(r.scope.by.field)) {
        out.push({ kind: "read", id: r.id, path: ["reads", i, "scope", "by"], field: r.scope.by.field, how: "filtered" });
      }
      const inField = r.scope.in.field;
      if (inField !== undefined && has(r.scope.in.dataTypeId, inField) === false) {
        out.push({ kind: "read", id: r.id, path: ["reads", i, "scope", "in", "field"], field: inField, how: "filtered" });
      }
    }
    const set = typeof r.from === "object" && !Array.isArray(r.from.set) && typeof r.from.set === "object" ? r.from.set : undefined;
    if (set !== undefined) {
      const typeId = recordType(r, set.input);
      if (typeId !== undefined && has(typeId, set.field) === false) {
        out.push({ kind: "read", id: r.id, path: ["reads", i, "from", "set", "field"], field: set.field, how: "people" });
      }
    }
    const follows = r.inputFollows;
    if (follows !== undefined) {
      const typeId = recordType(r, follows.input);
      for (const key of ["field", "reciprocal"] as const) {
        const field = follows[key];
        if (typeId !== undefined && field !== undefined && has(typeId, field) === false) {
          out.push({ kind: "read", id: r.id, path: ["reads", i, "inputFollows", key], field, how: "followed" });
        }
      }
      if (typeof follows.dedupeBy === "object" && missingOnSome(follows.dedupeBy.field)) {
        out.push({ kind: "read", id: r.id, path: ["reads", i, "inputFollows", "dedupeBy", "field"], field: follows.dedupeBy.field, how: "deduped" });
      }
    }
    starts("read", r.id, ["reads", i], r.inputs);
  });
  doc.components.forEach((c, i) => {
    starts("component", c.id, ["components", i], c.inputs);
    const config = ["checklist", "image", "gallery", "calendar"].includes(c.componentType ?? "") ? c.componentConfig : undefined;
    const bound = (c.bindings.dataTypeIds ?? []).filter((id) => types.has(id));
    const union = c.bindings.union;
    if (union !== undefined && (union.memberTypeIds ?? []).some((id) => has(id, union.renderBy) === false)) {
      out.push({ kind: "component", id: c.id, path: ["components", i, "bindings", "union", "renderBy"], field: union.renderBy, how: "merged" });
    }
    for (const [key, how] of [["labelField", "labeled"], ["checkedField", "checked"], ["imageField", "pictured"], ["captionField", "captioned"], ["dateField", "dated"]] as const) {
      const field = config?.[key];
      if (typeof field === "string" && bound.length > 0 && bound.every((id) => has(id, field) === false)) {
        out.push({ kind: "component", id: c.id, path: ["components", i, "componentConfig", key], field, how });
      }
    }
  });
  doc.views.forEach((v, i) => starts("view", v.id, ["views", i], v.inputs));
  return out;
}

const HOW: Record<GoneField["how"], { sentence: string; fix: string; soon: string }> = {
  sorted: { sentence: "It is sorted by “%”, a field that is gone.", fix: "Choose another field to sort it by, or stop sorting it.", soon: "is sorted by “%”, which you removed" },
  filtered: { sentence: "It is filtered by “%”, a field that is gone.", fix: "Choose another field to filter it by, or stop filtering it.", soon: "is filtered by “%”, which you removed" },
  started: { sentence: "It starts from “%”, a field that is gone.", fix: "Choose another field to start it from, or a fixed value.", soon: "starts from “%”, which you removed" },
  valued: { sentence: "It takes its choices from “%”, a field that is gone.", fix: "Choose another field to take its choices from.", soon: "takes its choices from “%”, which you removed" },
  people: { sentence: "It takes its people from “%”, a field that is gone.", fix: "Choose another field to take its people from.", soon: "takes its people from “%”, which you removed" },
  followed: { sentence: "It follows links through “%”, a field that is gone.", fix: "Choose another field to follow links through.", soon: "follows links through “%”, which you removed" },
  deduped: { sentence: "It drops repeats by “%”, a field that is gone.", fix: "Choose another field to drop repeats by, or stop dropping them.", soon: "drops repeats by “%”, which you removed" },
  labeled: { sentence: "Each row shows “%”, a field that is gone.", fix: "Choose another field for each row’s text.", soon: "shows “%” on each row, which you removed" },
  checked: { sentence: "Its checkbox sets “%”, a field that is gone.", fix: "Choose another field for its checkbox to set.", soon: "sets “%” with its checkbox, which you removed" },
  pictured: { sentence: "Its picture is “%”, a field that is gone.", fix: "Choose another field for its picture.", soon: "shows “%” as its picture, which you removed" },
  dated: { sentence: "It puts records on the calendar by “%”, a field that is gone.", fix: "Choose another date field for it.", soon: "puts records on the calendar by “%”, which you removed" },
  captioned: { sentence: "Its caption is “%”, a field that is gone.", fix: "Choose another field for its caption, or none.", soon: "shows “%” under its picture, which you removed" },
  merged: { sentence: "It merges its data types by “%”, a field that is gone.", fix: "Choose another field to merge them by.", soon: "merges its data types by “%”, which you removed" },
};

/**
 * The dangling records: § 1 item 18's cases, the gone fields, and every other reference to a
 * gone item. Emission refuses a document with any of these but the unused data type.
 */
function dangling(doc: WorkingAppSpec): Found[] {
  const ids = allIds(doc);
  const found: Found[] = [];
  const goneIn = (list: readonly string[] | undefined): boolean => (list ?? []).some((id) => !ids.has(id));

  doc.requirements.forEach((r, i) => {
    if (goneIn(r.answerIds) || goneIn(r.dataTypeIds) || goneIn(r.readIds)) {
      found.push({ case: "reference-gone", kind: "requirement", id: r.id, path: ["requirements", i] });
    }
  });
  (doc.dataTypes ?? []).forEach((t, i) => {
    if (goneIn(typeIdsNamedByType(t))) found.push({ case: "reference-gone", kind: "dataType", id: t.id, path: ["dataTypes", i] });
  });
  (doc.reads ?? []).forEach((r, i) => {
    if (goneIn(typeIdsNamedByRead(r))) found.push({ case: "reference-gone", kind: "read", id: r.id, path: ["reads", i] });
  });
  (doc.methods ?? []).forEach((m, i) => {
    const named = [m.input.dataTypeId, ...(typeof m.output === "object" ? [m.output.dataTypeId] : [])];
    if (goneIn(named)) found.push({ case: "reference-gone", kind: "method", id: m.id, path: ["methods", i] });
  });
  doc.components.forEach((c, i) => {
    for (const k of componentDangling(doc, c.id)) found.push({ case: k, kind: "component", id: c.id, path: ["components", i, "bindings"] });
  });
  doc.views.forEach((v, i) => {
    if (goneIn(v.componentIds) || (v.inputs ?? []).some((n) => typeIdsOfInput(n).some((id) => !ids.has(id)))) {
      found.push({ case: "reference-gone", kind: "view", id: v.id, path: ["views", i] });
    }
  });

  for (const g of goneFields(doc)) {
    const words = HOW[g.how];
    const fill = (s: string): string => s.replace("%", g.field);
    // A read is shown by the components bound to it: the record is about each of them (the
    // ruled confirm names the list, "“Item list” is sorted by …"), or the read if none is.
    const shownBy = g.kind === "read" ? doc.components.filter((c) => (c.bindings.readIds ?? []).includes(g.id)) : [];
    const about = shownBy.length > 0 ? shownBy.map((c) => ({ kind: "component" as const, id: c.id })) : [{ kind: g.kind, id: g.id }];
    for (const a of about) {
      found.push({ case: "field-gone", kind: a.kind, id: a.id, path: g.path, sentence: fill(words.sentence), fix: words.fix, soon: fill(words.soon) });
    }
  }
  return found;
}

/**
 * The dangling records emission refuses (§ 3 item 3: "emit alone refuses it"), as plain
 * records: every dangling case but the data type nothing uses.
 */
export function danglingProblems(doc: WorkingAppSpec): Problem[] {
  return dangling(doc).map((f) => ({ where: "document", path: f.path, sentence: f.sentence ?? SENTENCE[f.case]! }));
}

/** The answers neither made a requirement nor left as a note. */
export function answersNotYetRequirements(doc: WorkingAppSpec, session: SessionState): string[] {
  const said = new Set(doc.requirements.flatMap((r) => r.answerIds));
  return doc.answers.filter((a) => !said.has(a.id) && !session.answerZero.has(a.id)).map((a) => a.id);
}

/** The column order a list is sorted into: the app, then left to right on the map. */
const ORDER: readonly (ItemKind | "app")[] = ["app", "answer", "requirement", "dataType", "read", "method", "component", "view"];

/**
 * The whole incomplete list for a document and session, given the holes `Engine.holes`
 * reports for it. Sorted by column, in document order within a column.
 */
export function incompleteList(doc: WorkingAppSpec, session: SessionState, holes: readonly Problem[]): Incomplete[] {
  const found: Found[] = [];
  for (const h of holes) {
    const c = holeCase(h.path);
    if (c === undefined) continue;
    const top = h.path[0] as string;
    const kind = h.path.length === 1 ? "app" : KIND_OF_LIST[top]!;
    const id = kind === "app" ? undefined : ((doc as unknown as Record<string, { id: string }[]>)[top]![h.path[1] as number]!.id);
    found.push({ case: c, kind, ...(id !== undefined ? { id } : {}), path: h.path, sentence: h.sentence });
  }
  // The gate's three.
  const bound = boundRequirementIds(doc);
  doc.requirements.forEach((r, i) => {
    if (!bound.has(r.id) && r.realization !== "implicit") {
      found.push({ case: "not-built", kind: "requirement", id: r.id, path: ["requirements", i], sentence: "Nothing in the app is built for this requirement yet." });
    }
  });
  const placed = placedComponentIds(doc);
  doc.components.forEach((c, i) => {
    if (!placed.has(c.id)) found.push({ case: "not-placed", kind: "component", id: c.id, path: ["components", i], sentence: "This component is not on any page yet." });
  });
  for (const hit of unreachableViews(doc, session)) {
    const i = doc.views.findIndex((v) => v.id === hit.target);
    found.push({ case: "not-reached", kind: "view", id: hit.target!, path: ["views", i], sentence: "Nothing leads to this page yet." });
  }
  // The dangling cases.
  for (const id of unusedTypeIds(doc)) {
    found.push({ case: "unused-type", kind: "dataType", id, path: ["dataTypes", (doc.dataTypes ?? []).findIndex((t) => t.id === id)] });
  }
  found.push(...dangling(doc));
  for (const id of answersNotYetRequirements(doc, session)) {
    found.push({ case: "not-a-requirement", kind: "answer", id, path: ["answers", doc.answers.findIndex((a) => a.id === id)] });
  }

  const records = found.map((f): Incomplete => {
    const words = f.case === "field-gone" ? undefined : WORDS[f.case];
    return {
      where: "document",
      path: f.path,
      sentence: f.sentence ?? SENTENCE[f.case]!,
      item: { kind: f.kind, ...(f.id !== undefined ? { id: f.id } : {}) },
      name: nameOf(doc, f.kind, f.id),
      case: f.case,
      fix: f.fix ?? words!.fix,
      soon: f.soon ?? words!.soon,
    };
  });
  const rank = (r: Incomplete): number => ORDER.indexOf(r.item.kind);
  return records
    .map((r, i) => ({ r, i }))
    .sort((a, b) => rank(a.r) - rank(b.r) || a.i - b.i)
    .map((x) => x.r);
}

/** A record's identity across two versions of a document: its case, its item and its sentence. */
export function recordKey(r: Incomplete): string {
  return `${r.case}|${r.item.kind}|${r.item.id ?? ""}|${r.sentence}`;
}
