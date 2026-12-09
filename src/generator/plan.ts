/**
 * What the generator makes of each part of the AppSpec (`notes/build-log.md` entry 40
 * point 2, in appspec-design): the names the project's code uses for each data type, view and
 * component, and which kind of code each component becomes.
 *
 * `list`, `table`, `card` and `checklist` show the bound type's records; `form` adds one, or
 * edits the record its view is opened with; `detail` shows the record its view is opened
 * with; `image` shows that record's picture, large, and `gallery` every record's picture; a
 * `search` box narrows the list, table, gallery, checklist or calendar it is linked to, and is a
 * placeholder when it is linked to none; a `filter` narrows one to the records holding the
 * value picked of a choice field, and is a placeholder unless the component it is linked to
 * shows that field's type; a `calendar` puts each record on a month grid by a date field;
 * `menu`, `forward-back` and `direct` move between views; a content component is its
 * words; `group` shows its children in order. An Inlay component whose template compiles
 * (`./inlay.ts`) shows the record it is bound to through that template. An `open` component, an
 * Inlay component that doesn't compile or has components placed in it, and a component bound
 * to a read beyond the person's own records are placeholders.
 *
 * A read declared as drawing from the network still reads the person's own repo when it can
 * only mean their own record: one record, of a type each person keeps one of, with nothing to
 * say whose (`ownRecordRead`).
 */

import type { AppSpec, Component, DataType, NavConfig, Read, View } from "../types/appspec";
import { toCamelCase, toPascalCase } from "../engine/names";
import { recordTypeName, type Naming } from "./names";
import { holdsPicture } from "../engine/pictures";
import { compileInlay, type CompiledInlay, type InlayRecords } from "./inlay";

/** A data type as the project's code names it. */
export interface TypePlan {
  type: DataType;
  /** The key the store and the field descriptions use, such as `groceryItem`. */
  key: string;
  /** The type's name in code, such as `GroceryItem`. */
  pascal: string;
  /** The record type name. */
  nsid: string;
}

export type ComponentKind =
  | "list"
  | "table"
  | "card"
  | "checklist"
  | "image"
  | "gallery"
  | "search"
  | "filter"
  | "calendar"
  | "form"
  | "detail"
  | "menu"
  | "forward-back"
  | "direct"
  | "text"
  | "group"
  | "inlay"
  | "placeholder";

export interface ComponentPlan {
  component: Component;
  kind: ComponentKind;
  /** File name under `src/components/`, without extension. */
  file: string;
  /** The exported render function. */
  fn: string;
  /** The data types it shows or writes: the bound one, or a union's members. */
  types: TypePlan[];
  /** A drill-down's target view. */
  opensView?: string;
  /** A group's or composite's children, in order. */
  children: string[];
  /** A placeholder's line under the component's name. */
  note?: string;
  /** A checklist's resolved fields. */
  checklist?: { labelField: string; checkedField: string; checkedValue?: string; uncheckedValue?: string };
  /** An image's or gallery's resolved fields. */
  picture?: { imageField: string; captionField?: string };
  /** A search box's linked component: its id, which keys the words typed, and its short name. */
  search?: { target: string; targetName: string };
  /** A calendar's resolved fields: the date that puts each record on a day, and the text field labeling it, if not the record's name. */
  calendar?: { dateField: string; labelField?: string };
  /** A list, table, gallery, checklist or calendar a search box narrows, by the words typed into it. */
  searched?: boolean;
  /** A filter's linked component, its short name, and the choice field it narrows by with that field's values. */
  filter?: { target: string; targetName: string; field: string; values: string[] };
  /** A list, table, gallery, checklist or calendar a filter narrows: the choice field it narrows by. */
  filtered?: { field: string };
  /** A navigation component's settings. */
  nav?: NavConfig;
  /** An Inlay component's compiled template. */
  inlay?: CompiledInlay;
}

export interface ViewPlan {
  view: View;
  /** The view's address segment, such as `home`. */
  slug: string;
  file: string;
  fn: string;
  /** The heading shown above the view. */
  title: string;
}

export interface ProjectPlan {
  spec: AppSpec;
  types: TypePlan[];
  views: ViewPlan[];
  components: ComponentPlan[];
  landing: string;
  /** Types the app loads from the person's repo when it opens. */
  loaded: TypePlan[];
}

/** The ruled placeholder line for a part with no code yet (entry 40 point 2). */
export const NOT_BUILT = "Not built in this version";

/** A name's short part: before a dash that sets off a description ("home — the list" gives "home"). */
export function shortName(name: string): string {
  const short = name.split(/\s[—–-]\s/)[0]?.trim() ?? "";
  return short || name.trim();
}

/** Names unique within one list, made by `make` and numbered on a clash. */
function uniqueNames<T>(items: readonly T[], make: (item: T) => string): string[] {
  const used = new Map<string, number>();
  return items.map((item) => {
    const base = make(item);
    const count = used.get(base) ?? 0;
    used.set(base, count + 1);
    return count === 0 ? base : `${base}${count + 1}`;
  });
}

/** A code name from a person's name: letters and digits only, starting with a letter, at most 40 characters. */
function codeName(name: string, fallback: string, camel: boolean): string {
  const words = shortName(name).replace(/([a-z0-9])([A-Z])/g, "$1 $2");
  let n = (camel ? toCamelCase : toPascalCase)(words).slice(0, 40);
  if (!n) n = fallback;
  if (!/^[a-zA-Z]/.test(n)) n = (camel ? "n" : "N") + n;
  return n;
}

/** Every component reached from a view, directly or through a group's or composite's slots, in reading order. */
function reachable(spec: AppSpec): Component[] {
  const byId = new Map(spec.components.map((c) => [c.id, c]));
  const out: Component[] = [];
  const seen = new Set<string>();
  const visit = (id: string): void => {
    const c = byId.get(id);
    if (!c || seen.has(id)) return;
    seen.add(id);
    out.push(c);
    for (const fill of Object.values(c.bindings.slots ?? {})) {
      if ("componentIds" in fill) fill.componentIds.forEach(visit);
    }
  };
  for (const v of spec.views) v.componentIds.forEach(visit);
  return out;
}

function childrenOf(c: Component): string[] {
  return Object.values(c.bindings.slots ?? {}).flatMap((fill) => ("componentIds" in fill ? fill.componentIds : []));
}

/**
 * Whether a read can only mean the signed-in person's own record, so the app reads it from
 * their repo even when it is declared as drawing from the network: it returns one record of
 * one type, the type is one each person keeps one of (its record key `self`, as a profile), and
 * nothing says whose (no inputs, scope or follow). A read of a list, or of a record picked by
 * an input, is of other people's records too.
 */
export function ownRecordRead(spec: AppSpec, read: Read): boolean {
  if (read.derived === true || read.from !== "network") return false;
  const returns = read.returns;
  if (!returns || !("dataTypeId" in returns) || returns.list) return false;
  if ((read.inputs ?? []).length > 0 || read.scope !== undefined || read.inputFollows !== undefined || read.rowFacet !== undefined) return false;
  return (spec.dataTypes ?? []).find((t) => t.id === returns.dataTypeId)?.cardinality === "singleton";
}

/** Whether the component reads beyond the person's own repo, through a declared read from the network, a set of repos, or a derivation. */
function readsBeyondSelf(spec: AppSpec, c: Component): boolean {
  return (c.bindings.readIds ?? []).some((id) => {
    const read = (spec.reads ?? []).find((r) => r.id === id);
    if (!read) return false;
    if (ownRecordRead(spec, read)) return false;
    return read.derived === true || (read.from !== undefined && read.from !== "self");
  });
}

/** The types a component shows: its union's members, or its first bound type, or else the type of the person's own record its read returns. */
function boundTypes(spec: AppSpec, c: Component, typeById: Map<string, TypePlan>): TypePlan[] {
  let ids = c.bindings.union ? c.bindings.union.memberTypeIds : (c.bindings.dataTypeIds ?? []).slice(0, 1);
  if (ids.length === 0) {
    const read = (spec.reads ?? []).find((r) => (c.bindings.readIds ?? []).includes(r.id) && ownRecordRead(spec, r));
    if (read?.returns && "dataTypeId" in read.returns) ids = [read.returns.dataTypeId];
  }
  return ids.map((id) => typeById.get(id)).filter((t): t is TypePlan => t !== undefined);
}

function planComponent(
  spec: AppSpec,
  c: Component,
  typeById: Map<string, TypePlan>,
  viewIds: Set<string>,
  inlayRecords: InlayRecords,
): Omit<ComponentPlan, "file" | "fn"> {
  const base = { component: c, types: [] as TypePlan[], children: childrenOf(c) };
  const placeholder = (note: string): Omit<ComponentPlan, "file" | "fn"> => ({ ...base, kind: "placeholder", note });

  if (c.contentNodes) return { ...base, kind: "text" };
  if (c.inlayComponentRef) {
    // A composite keeps its placeholder, the components placed in it shown below it.
    if (base.children.length > 0 || readsBeyondSelf(spec, c)) return placeholder(NOT_BUILT);
    const inlay = compileInlay(inlayRecords.get(c.inlayComponentRef));
    if (!inlay) return placeholder(NOT_BUILT);
    return { ...base, kind: "inlay", inlay, types: boundTypes(spec, c, typeById).slice(0, 1) };
  }
  const type = c.componentType;
  if (type === undefined) return placeholder(NOT_BUILT);
  if (type === "open") return placeholder(c.openDescription ?? NOT_BUILT);
  if (type === "group") return { ...base, kind: "group" };
  // A search box is resolved once every component is planned (`linkSearches`).
  if (type === "search") return placeholder(NOT_BUILT);
  // So is a filter (`linkFilters`).
  if (type === "filter") return placeholder(NOT_BUILT);
  if (type === "text") return { ...base, kind: "text" };
  if (type === "menu" || type === "forward-back" || type === "direct") {
    return c.bindings.nav ? { ...base, kind: type, nav: c.bindings.nav } : { ...base, kind: type };
  }

  // The data components.
  const types = boundTypes(spec, c, typeById);
  if (types.length === 0 || readsBeyondSelf(spec, c)) return placeholder(NOT_BUILT);
  const drill = typeof c.parameterizes === "string" && viewIds.has(c.parameterizes) ? c.parameterizes : undefined;
  const withTypes = { ...base, types, ...(drill ? { opensView: drill } : {}) };

  if (type === "form") {
    if (c.componentConfig?.mode === "reconcile" || c.bindings.union) return placeholder(NOT_BUILT);
    return { ...withTypes, kind: "form" };
  }
  if (type === "detail") return c.bindings.union ? placeholder(NOT_BUILT) : { ...withTypes, kind: "detail" };
  if (type === "checklist") {
    const checklist = c.bindings.union ? undefined : checklistFields(c, types[0]!.type);
    return checklist ? { ...withTypes, kind: "checklist", checklist } : placeholder(NOT_BUILT);
  }
  if (type === "image" || type === "gallery") {
    const picture = c.bindings.union ? undefined : pictureFields(c, types[0]!.type);
    return picture ? { ...withTypes, kind: type, picture } : placeholder(NOT_BUILT);
  }
  if (type === "calendar") {
    const calendar = c.bindings.union ? undefined : calendarFields(c, types[0]!.type);
    return calendar ? { ...withTypes, kind: "calendar", calendar } : placeholder(NOT_BUILT);
  }
  return { ...withTypes, kind: type };
}

/** A calendar's date and label fields: its settings, or the type's first date field (build-log entry 68). */
function calendarFields(c: Component, type: DataType): ComponentPlan["calendar"] {
  const cfg = c.componentConfig ?? {};
  const isDate = (f: DataType["fields"][number]): boolean => f.type === "date" || f.type === "created";
  const date = type.fields.find((f) => isDate(f) && (cfg.dateField === undefined || f.name === cfg.dateField));
  if (!date) return undefined;
  const label = type.fields.find((f) => f.type === "text" && f.name === cfg.labelField);
  return { dateField: date.name, ...(label ? { labelField: label.name } : {}) };
}

/** An image's or gallery's picture and caption fields: its settings, or the type's first field that can hold a picture. */
function pictureFields(c: Component, type: DataType): ComponentPlan["picture"] {
  const cfg = c.componentConfig ?? {};
  const image = type.fields.find((f) => holdsPicture(f) && (cfg.imageField === undefined || f.name === cfg.imageField));
  if (!image) return undefined;
  const caption = type.fields.find((f) => f.type === "text" && f.name === cfg.captionField);
  return { imageField: image.name, ...(caption ? { captionField: caption.name } : {}) };
}

/** A checklist's label and checkbox fields: its settings, or the type's first text and yes-or-no fields. */
function checklistFields(c: Component, type: DataType): ComponentPlan["checklist"] {
  const cfg = c.componentConfig ?? {};
  const label = type.fields.find((f) => (cfg.labelField ? f.name === cfg.labelField : f.type === "text"));
  const checked = type.fields.find((f) => (cfg.checkedField ? f.name === cfg.checkedField : f.type === "yes-no"));
  if (!label || !checked) return undefined;
  if (checked.type === "yes-no") return { labelField: label.name, checkedField: checked.name };
  if (checked.type !== "enum" || !cfg.checkedValue || !cfg.uncheckedValue) return undefined;
  return { labelField: label.name, checkedField: checked.name, checkedValue: cfg.checkedValue, uncheckedValue: cfg.uncheckedValue };
}

/** The kinds a search box narrows. */
const SEARCHED_KINDS: ReadonlySet<ComponentKind> = new Set(["list", "table", "gallery", "checklist", "calendar"]);

/**
 * Each search box linked by its `parameterizes` edge to a planned list, table, gallery,
 * checklist or calendar becomes a search box, and the component it links to is marked searched; a
 * search box linked to nothing else stays a placeholder. In place.
 */
function linkSearches(components: ComponentPlan[]): void {
  for (const p of components) {
    const c = p.component;
    if (c.componentType !== "search" || c.parameterizes === undefined) continue;
    const id = typeof c.parameterizes === "string" ? c.parameterizes : c.parameterizes.target;
    const target = components.find((t) => t.component.id === id && SEARCHED_KINDS.has(t.kind));
    if (!target) continue;
    target.searched = true;
    p.kind = "search";
    delete p.note;
    p.search = { target: id, targetName: shortName(target.component.name) };
  }
}

/**
 * Each filter linked by its `parameterizes` edge to an input of a planned list, table,
 * gallery, checklist or calendar becomes a filter, when that input, and the filter's own, is one value
 * of a choice field of a type the component shows; the component it links to is marked
 * filtered by that field. Any other filter stays a placeholder. In place.
 */
function linkFilters(spec: AppSpec, components: ComponentPlan[]): void {
  for (const p of components) {
    const c = p.component;
    const edge = c.parameterizes;
    if (c.componentType !== "filter" || edge === undefined || typeof edge === "string") continue;
    const target = components.find((t) => t.component.id === edge.target && SEARCHED_KINDS.has(t.kind));
    const input = target?.component.inputs?.find((i) => i.name === edge.input);
    if (!target || !input || !("field" in input.type)) continue;
    const { dataTypeId, field: name } = input.type.field;
    if (!(c.inputs ?? []).some((i) => "field" in i.type && i.type.field.dataTypeId === dataTypeId && i.type.field.field === name)) continue;
    if (!target.types.some((t) => t.type.id === dataTypeId)) continue;
    const field = (spec.dataTypes ?? []).find((t) => t.id === dataTypeId)?.fields.find((f) => f.name === name);
    if (field?.type !== "enum") continue;
    target.filtered = { field: name };
    p.kind = "filter";
    delete p.note;
    p.filter = { target: target.component.id, targetName: shortName(target.component.name), field: name, values: [...field.values] };
  }
}

/** The view the app opens on: a navigation component's landing view, a sequence's first page, or the first view. */
function landingOf(spec: AppSpec, components: readonly ComponentPlan[]): string {
  for (const p of components) {
    const nav = p.nav;
    if (!nav) continue;
    if (nav.landingViewId) return nav.landingViewId;
    if (nav.navControlType === "forward-back" && nav.pageOrder[0]) return nav.pageOrder[0];
  }
  return spec.views[0]?.id ?? "";
}

/**
 * The project's plan. `inlay` holds the Inlay component records fetched at Generate
 * (`fetchInlayRecords`); without them every Inlay component is a placeholder.
 */
export function planProject(spec: AppSpec, naming: Naming, inlay: InlayRecords = new Map()): ProjectPlan {
  const dataTypes = spec.dataTypes ?? [];
  const keys = uniqueNames(dataTypes, (t) => codeName(t.name, "record", true));
  const types: TypePlan[] = dataTypes.map((type, i) => {
    const key = keys[i]!;
    return { type, key, pascal: key.charAt(0).toUpperCase() + key.slice(1), nsid: recordTypeName(spec, type.id, naming) };
  });
  const typeById = new Map(types.map((t) => [t.type.id, t]));

  const slugs = uniqueNames(spec.views, (v) => codeName(v.name, "view", true));
  const viewFiles = uniqueNames(spec.views, (v) => codeName(v.name, "View", false));
  const views: ViewPlan[] = spec.views.map((view, i) => ({
    view,
    slug: slugs[i]!,
    file: viewFiles[i]!,
    fn: `render${viewFiles[i]!}View`,
    title: shortName(view.name),
  }));
  const viewIds = new Set(spec.views.map((v) => v.id));

  const placed = reachable(spec);
  const files = uniqueNames(placed, (c) => codeName(c.name, "Component", false));
  const components: ComponentPlan[] = placed.map((c, i) => ({
    ...planComponent(spec, c, typeById, viewIds, inlay),
    file: files[i]!,
    fn: `render${files[i]!}`,
  }));

  linkSearches(components);
  linkFilters(spec, components);

  // Loaded at start: every type a component shows or writes, and the types their references point at.
  const loadedIds = new Set<string>();
  for (const p of components) {
    for (const t of p.types) {
      loadedIds.add(t.type.id);
      for (const f of t.type.fields) {
        if (f.type === "reference" || f.type === "list-of-reference") loadedIds.add(f.refTarget);
        if (f.type === "object-list") {
          for (const s of f.fields) if (s.type === "reference" || s.type === "list-of-reference") loadedIds.add(s.refTarget);
        }
      }
    }
  }
  const loaded = types.filter((t) => loadedIds.has(t.type.id));

  return { spec, types, views, components, landing: landingOf(spec, components), loaded };
}
