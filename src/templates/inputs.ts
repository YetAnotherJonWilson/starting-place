/**
 * Typed inputs, the two sources, the multi-type return, the per-row facet and the declared
 * sort — the shared checks behind the DQ-69 + DQ-70 ruling (2026-09-04), used by every
 * question that declares one of them (T16, T13 for reads; T12 for components; T20 for
 * views) and by the questions that draw the live source (T11, T15's wire arm).
 *
 * The DQ-68 model throughout: refuse the mis-declaration and name the fix. Nothing here
 * writes the document; each caller writes after the checks pass.
 */

import type { Field, InputType, OrderBy, ReadReturns, RowFacet, StartingSource, TypedInput } from "../types/appspec";
import { findType, refusal, returnedTypeIds, under, type AnswerPath, type WorkingAppSpec, type WorkingDataType } from "./support";

/**
 * A fixed-value field (ruling point 8): an enum, a reference, or a list of references —
 * the only kinds a field-value input may be a value of. Free text is never a parameter
 * anyone asks for.
 */
export function isFixedValueField(f: Field): boolean {
  return f.type === "enum" || f.type === "reference" || f.type === "list-of-reference";
}

/** Two input types are the same type (the live-source check compares a control's own input with the input it fills). */
export function inputTypeEquals(a: InputType, b: InputType): boolean {
  if ("dataTypeId" in a) return "dataTypeId" in b && a.dataTypeId === b.dataTypeId;
  if ("field" in a) return "field" in b && a.field.dataTypeId === b.field.dataTypeId && a.field.field === b.field.field;
  return "enum" in b && a.enum.length === b.enum.length && a.enum.every((v) => b.enum.includes(v));
}

function describeType(t: InputType): string {
  if ("dataTypeId" in t) return `a record of ${t.dataTypeId}`;
  if ("field" in t) return `one value of ${t.field.dataTypeId}.${t.field.field}`;
  return `one of [${t.enum.join(" | ")}]`;
}

/** The field definition a field-value input is a value of (already checked to exist). */
function fieldOf(doc: WorkingAppSpec, ref: { dataTypeId: string; field: string }): Field | undefined {
  return findType(doc, ref.dataTypeId)?.fields.find((f) => f.name === ref.field);
}

/** The legal values of an input, where the type is a closed list (an enum field, or a fixed list). */
function legalValues(doc: WorkingAppSpec, t: InputType): string[] | undefined {
  if ("enum" in t) return t.enum;
  if ("field" in t) {
    const f = fieldOf(doc, t.field);
    return f?.type === "enum" ? f.values : undefined;
  }
  return undefined;
}

/**
 * A starting source fits the input's type (ruling point 2: "type-check both against the
 * input's type"). A saved field: the type must be a SINGLETON (the reader's one record —
 * a collection would leave the generator asking which record), and the field's kind and
 * value set must fit: an enum starts an enum-typed input whose legal values include every
 * saved value; a reference (or list of references) starts a same-kind input at the same
 * target, or a record-typed input at that target (single reference only). A constant is a
 * legal value of a closed-list input; a record is never a constant.
 */
function checkStartingSource(doc: WorkingAppSpec, where: string, input: TypedInput, src: StartingSource, path: AnswerPath): void {
  const at = `${where}: input ${input.name}`;
  if ("constant" in src) {
    const values = legalValues(doc, input.type);
    if (values === undefined) {
      throw refusal(path, `${at} starts from a constant, but its type (${describeType(input.type)}) is a record identity, not a value — name a saved field instead`);
    }
    if (!values.includes(src.constant)) {
      throw refusal(under(path, "constant"), `${at} starts from the constant "${src.constant}", which is not one of its legal values [${values.join(" | ")}]`);
    }
    return;
  }
  const t = findType(doc, src.dataTypeId);
  if (t === undefined) throw refusal(under(path, "dataTypeId"), `${at}: startsFrom names no data type ${src.dataTypeId}`);
  if (t.cardinality !== "singleton") {
    throw refusal(under(path, "dataTypeId"), `${at}: startsFrom must name a field of a SINGLETON type (the reader's one saved record, e.g. Settings) — ${t.id} is a ${t.cardinality ?? "type of unknown cardinality"}`);
  }
  const f = t.fields.find((ff) => ff.name === src.field);
  if (f === undefined) throw refusal(under(path, "field"), `${at}: startsFrom: ${t.id} has no field ${src.field}`);
  const it = input.type;
  if ("dataTypeId" in it) {
    if (f.type !== "reference" || f.refTarget !== it.dataTypeId) {
      throw refusal(path, `${at} is ${describeType(it)}, so its starting source must be a reference field to ${it.dataTypeId} — ${t.id}.${f.name} is ${f.type === "reference" || f.type === "list-of-reference" ? `a ${f.type} to ${f.refTarget}` : f.type}`);
    }
    return;
  }
  if ("enum" in it) {
    if (f.type !== "enum") throw refusal(path, `${at} is ${describeType(it)}, so its starting source must be an enum field — ${t.id}.${f.name} is ${f.type}`);
    const outside = f.values.filter((v) => !it.enum.includes(v));
    if (outside.length > 0) throw refusal(path, `${at}: ${t.id}.${f.name} can hold [${outside.join(" | ")}], which the input's list does not include`);
    return;
  }
  const target = fieldOf(doc, it.field);
  if (target === undefined) return; // already refused by checkInputType
  if (target.type === "enum") {
    if (f.type !== "enum") throw refusal(path, `${at} is ${describeType(it)} (a choice), so its starting source must be an enum field — ${t.id}.${f.name} is ${f.type}`);
    const outside = f.values.filter((v) => !target.values.includes(v));
    if (outside.length > 0) {
      throw refusal(path, `${at}: ${t.id}.${f.name} can hold [${outside.join(" | ")}], which ${it.field.dataTypeId}.${it.field.field} cannot — the saved field's values must all be legal values of the input`);
    }
    return;
  }
  // reference / list-of-reference: same kind, same target.
  if (f.type !== target.type || !("refTarget" in target) || !("refTarget" in f) || f.refTarget !== target.refTarget) {
    throw refusal(path, `${at} is ${describeType(it)} (a ${target.type}${"refTarget" in target ? ` to ${target.refTarget}` : ""}), so its starting source must be the same kind of field at the same target — ${t.id}.${f.name} is ${f.type}${"refTarget" in f ? ` to ${f.refTarget}` : ""}`);
  }
}

/** One input's type is well-formed against the modeled types. */
function checkInputType(doc: WorkingAppSpec, where: string, input: TypedInput, path: AnswerPath): void {
  const at = `${where}: input ${input.name}`;
  const t = input.type;
  if ("dataTypeId" in t) {
    if (findType(doc, t.dataTypeId) === undefined) throw refusal(under(path, "type", "dataTypeId"), `${at} names no data type ${t.dataTypeId} (a read's input may not forward-reference an unmodeled type, DQ-60 — the revisit-read door adds it later)`);
    return;
  }
  if ("field" in t) {
    const dt = findType(doc, t.field.dataTypeId);
    if (dt === undefined) throw refusal(under(path, "type", "field", "dataTypeId"), `${at}: type.field names no data type ${t.field.dataTypeId}`);
    const f = dt.fields.find((ff) => ff.name === t.field.field);
    if (f === undefined) throw refusal(under(path, "type", "field", "field"), `${at}: ${dt.id} has no field ${t.field.field}`);
    if (!isFixedValueField(f)) {
      throw refusal(under(path, "type", "field"), `${at}: a field-value input is one value of a FIXED-VALUE field — an enum, a reference, or a list of references — and ${dt.id}.${f.name} is ${f.type} (free text is not a parameter anyone asks for; ruling point 8)`);
    }
    return;
  }
  if (t.enum.length === 0) throw refusal(under(path, "type", "enum"), `${at}: a fixed list must name at least one value`);
  if (new Set(t.enum).size !== t.enum.length) throw refusal(under(path, "type", "enum"), `${at}: a fixed list's values must be distinct`);
}

/**
 * Where an answer holds each of a node's inputs and each input's starting source, by the
 * input's position in the list checked. A path is empty where the answer does not hold
 * the part (an input the node declared before this answer).
 */
export type InputPaths = (index: number) => { input: AnswerPath; startsFrom: AnswerPath };

/** The paths of a list of inputs the answer holds whole, at `base`. */
export function inputsAt(base: AnswerPath): InputPaths {
  return (index) => ({ input: [...base, index], startsFrom: [...base, index, "startsFrom"] });
}

/**
 * A node's declared inputs: names non-empty and unique on the node; each type well-formed;
 * each starting source, where given, fitting the type. `where` names the node for the
 * refusal ("read getBoard", "component c-picker", "view v-division"); `paths` says where the
 * answer holds each input.
 */
export function checkTypedInputs(doc: WorkingAppSpec, where: string, inputs: readonly TypedInput[] | undefined, paths: InputPaths): void {
  if (inputs === undefined) return;
  const seen = new Set<string>();
  inputs.forEach((input, index) => {
    const at = paths(index);
    if (typeof input.name !== "string" || input.name.trim() === "") throw refusal(under(at.input, "name"), `${where}: every input needs a name`);
    if (seen.has(input.name)) throw refusal(under(at.input, "name"), `${where}: input ${input.name} is declared twice — names are unique on a node`);
    seen.add(input.name);
    if (input.type === undefined || typeof input.type !== "object") throw refusal(under(at.input, "type"), `${where}: input ${input.name} needs a type — a record ({dataTypeId}), one value of a fixed-value field ({field:{dataTypeId, field}}), or a fixed list ({enum:[…]})`);
    checkInputType(doc, where, input, at.input);
    if (input.startsFrom !== undefined) checkStartingSource(doc, where, input, input.startsFrom, at.startsFrom);
  });
}

/**
 * The record-typed input a follow or a data-derived set is relative to: the named one,
 * or the read's only one. Refuses by name when there are several and none is named.
 * `path` is where the answer holds the follow or the set; its `input` key names the input.
 */
export function recordInput(inputs: readonly TypedInput[] | undefined, name: string | undefined, purpose: string, path: AnswerPath): TypedInput {
  const records = (inputs ?? []).filter((i) => "dataTypeId" in i.type);
  if (name !== undefined) {
    const named = (inputs ?? []).find((i) => i.name === name);
    if (named === undefined) throw refusal(under(path, "input"), `${purpose}: the read declares no input ${name}`);
    if (!("dataTypeId" in named.type)) throw refusal(under(path, "input"), `${purpose}: input ${name} is ${describeType(named.type)}, not a record — only a record-typed input has links to follow`);
    return named;
  }
  if (records.length === 0) throw refusal(path, `${purpose} is relative to a record-typed caller parameter — declare one in inputs, or leave it out`);
  if (records.length > 1) throw refusal(under(path, "input"), `${purpose}: the read declares several record-typed inputs (${records.map((i) => i.name).join(", ")}) — name which one with \`input\``);
  return records[0]!;
}

/** (a) A multi-type return names ≥2 distinct modeled types and is always a list. */
/** `path` is where the answer holds the returns. */
export function checkReturns(doc: WorkingAppSpec, returns: ReadReturns | undefined, path: AnswerPath): void {
  if (returns === undefined) return;
  if (!("dataTypeIds" in returns)) {
    if (findType(doc, returns.dataTypeId) === undefined) throw refusal(under(path, "dataTypeId"), `returns names no data type ${returns.dataTypeId}`);
    return;
  }
  const ids = [...new Set(returns.dataTypeIds)];
  if (ids.length < 2) throw refusal(under(path, "dataTypeIds"), `returns.dataTypeIds: a multi-type return names at least two distinct types (got ${ids.length}) — use returns.dataTypeId for one`);
  for (const id of ids) if (findType(doc, id) === undefined) throw refusal(under(path, "dataTypeIds", returns.dataTypeIds.indexOf(id)), `returns.dataTypeIds names no data type ${id}`);
  if (returns.list !== true) throw refusal(under(path, "list"), "returns.dataTypeIds: a multi-type return is always a list (list must be true)");
}

/** A field points at a type: a reference or a list of references whose target is that type. */
function pointsAt(f: Field, typeId: string): boolean {
  return (f.type === "reference" || f.type === "list-of-reference") && f.refTarget === typeId;
}

/** (b) A per-row facet rides a collect with a declared returns, over a collection pointing at every returned type. */
export function checkRowFacet(doc: WorkingAppSpec, facet: RowFacet | undefined, derived: boolean, returns: ReadReturns | undefined, path: AnswerPath): void {
  if (facet === undefined) return;
  if (derived) throw refusal(path, "rowFacet is a collect's slot — a derived read returns derived values outright (the collect-vs-derive line, DQ-26, redrawn at the row)");
  const ids = returnedTypeIds(returns);
  if (ids.length === 0) throw refusal(path, "rowFacet needs a declared returns (the facet is carried by each returned row)");
  const t = findType(doc, facet.dataTypeId);
  if (t === undefined) throw refusal(under(path, "dataTypeId"), `rowFacet names no data type ${facet.dataTypeId}`);
  if (t.cardinality !== undefined && t.cardinality !== "collection") throw refusal(under(path, "dataTypeId"), `rowFacet: ${t.id} is a ${t.cardinality}, not a collection`);
  for (const id of ids) {
    if (!t.fields.some((f) => pointsAt(f, id))) {
      throw refusal(under(path, "dataTypeId"), `rowFacet: ${t.id} has no reference (or list of references) pointing at returned type ${id} — "records of a second type pointing at the row" needs one for every returned type`);
    }
  }
  if (facet.count !== true && facet.authors !== true) throw refusal(path, "rowFacet must carry count and/or authors (set at least one to true)");
}

/** (c) The declared sort names a field every returned type carries. */
export function checkOrderBy(doc: WorkingAppSpec, orderBy: OrderBy | undefined, derived: boolean, returns: ReadReturns | undefined, path: AnswerPath): void {
  if (orderBy === undefined) return;
  if (derived) throw refusal(path, "orderBy rides a collect — a derived read's ordering is part of what it derives");
  const ids = returnedTypeIds(returns);
  if (ids.length === 0) throw refusal(path, "orderBy needs a declared returns (the sort field is a field of the returned records)");
  if (orderBy.direction !== "asc" && orderBy.direction !== "desc") throw refusal(under(path, "direction"), `orderBy.direction must be "asc" or "desc" (got ${String(orderBy.direction)})`);
  for (const id of ids) {
    const t = findType(doc, id);
    if (t !== undefined && !t.fields.some((f) => f.name === orderBy.field)) {
      throw refusal(under(path, "field"), `orderBy: returned type ${id} has no field ${orderBy.field} — on a multi-type return the sort field must exist on every returned type`);
    }
  }
}

/**
 * The inputs a component can have filled through the edge: its own, plus those of every
 * read it binds (a read component's parameter lives on the read; the edge names it by name).
 */
export function componentInputs(doc: WorkingAppSpec, c: { inputs?: TypedInput[]; bindings: { readIds?: string[] } }): TypedInput[] {
  const own = c.inputs ?? [];
  const fromReads = (c.bindings.readIds ?? []).flatMap((id) => (doc.reads ?? []).find((r) => r.id === id)?.inputs ?? []);
  return [...own, ...fromReads];
}

/**
 * The live-source rule (DQ-62, DQ-58(b), DQ-24 — DQ-70's fix): a `parameterizes` edge's
 * source is a `do-ui` piece — it binds at least one `do-ui` requirement and NO `do-data`
 * one. A form that stores something points at the wrong thing: a generator reads the
 * saved record's field (the starting source), not the form. `path` is where the answer
 * names the component; empty when the answer does not (the question's own target).
 */
export function assertDoUiPiece(doc: WorkingAppSpec, componentId: string, requirementIds: readonly string[], role: string, path: AnswerPath): void {
  const types = requirementIds.map((rid) => doc.requirements.find((r) => r.id === rid)?.type);
  const storing = requirementIds.filter((_, i) => types[i] === "do-data");
  if (storing.length > 0) {
    throw refusal(path, `${role}: ${componentId} stores something (it realizes do-data ${storing.join(", ")}) — a live source is a control the reader operates (do-ui), never a form. A saved value that a display should START from is the input's startsFrom, declared at the read question (DQ-70)`);
  }
  if (!types.some((t) => t === "do-ui")) {
    throw refusal(path, `${role}: ${componentId} realizes no do-ui requirement — the live source of an input is a control the reader operates (DQ-62)`);
  }
}

/** The fixed-value fields of a type, as `<type>.<field>` — the read question's candidate list (ruling point 8). */
export function fixedValueFieldEntries(t: WorkingDataType): string[] {
  return t.fields.filter(isFixedValueField).map((f) => `${t.id}.${f.name}`);
}
