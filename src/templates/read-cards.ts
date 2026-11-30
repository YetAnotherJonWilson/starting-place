/**
 * The cards the two questions that declare a read share (T13, a set of people; T16, the
 * network or worked out): what it returns, its inputs, its sort and its name
 * (`mockups/ui-09-question-cards.html` scenario A, steps 3 to 5, in appspec-design; the name
 * card is undrawn, `notes/experiment-log.md` entry 3). Each card's answer is turned into the
 * answer's parts here too, so the two runs read them alike.
 *
 * A run over these cards walks a list of steps, each shown only when the answers before it
 * call for it (`walkSteps`).
 */

import type { InputType, OrderBy, ReadReturns, StartingSource, TypedInput } from "../types/appspec";
import type { Card, CardAnswer, ChoiceOption, ChoiceSection, FormItem, FormOption, Place, RepeatItem } from "./cards";
import { returnedTypeIds, type WorkingAppSpec, type WorkingDataType } from "./support";

/** The title of every card that declares a read (scenario A). */
export const READ_TITLE = "Declaring the read";

/** Where a read's cards sit: beside Data, where the read's type is drawn. */
export const READ_PLACE: Place = { beside: "data" };

/**
 * The type a read's cards sit beside: the read's own returned type when it is declared, else
 * the first type the requirement it serves is attached to.
 */
export function readTypeOf(doc: WorkingAppSpec, target: string | undefined): string | undefined {
  const rd = (doc.reads ?? []).find((r) => r.id === target);
  if (rd?.returns !== undefined) return "dataTypeIds" in rd.returns ? rd.returns.dataTypeIds[0] : rd.returns.dataTypeId;
  return doc.requirements.find((r) => r.id === target)?.dataTypeIds?.[0];
}

/** A read's card placed beside its type's card on the map, when the type is known. */
export function besideReadType(step: { card: Card }, typeId: string | undefined): { card: Card } {
  if (typeId === undefined || step.card.place !== READ_PLACE) return step;
  return { card: { ...step.card, place: { beside: "data", item: typeId } } };
}

// ---------------------------------------------------------------------------
// A run as a list of steps
// ---------------------------------------------------------------------------

/** The card answers given so far, by step. */
export type Got = Record<string, CardAnswer>;

/** One step of a run: its card, shown only when `applies` says the answers so far call for it. */
export interface StepDef {
  step: string;
  applies?: (got: Got) => boolean;
  card: (got: Got) => Card;
}

/** The next card of a run of steps, or every step's answer once each applying step has one. */
export function walkSteps(steps: readonly StepDef[], sofar: readonly CardAnswer[]): { card: Card } | { got: Got } {
  const got: Got = {};
  let used = 0;
  for (const def of steps) {
    if (def.applies !== undefined && !def.applies(got)) continue;
    const answer = sofar[used];
    if (answer === undefined) return { card: def.card(got) };
    got[def.step] = answer;
    used += 1;
  }
  return { got };
}

// ---------------------------------------------------------------------------
// Names
// ---------------------------------------------------------------------------

export function typeName(doc: WorkingAppSpec, id: string): string {
  return (doc.dataTypes ?? []).find((t) => t.id === id)?.name ?? id;
}

/** A requirement's words, as the cards quote them. */
export function requirementWords(doc: WorkingAppSpec, requirementId: string | undefined): string {
  return doc.requirements.find((r) => r.id === requirementId)?.description ?? "";
}

/** The app's data types, the requirement's own first. */
function typesFor(doc: WorkingAppSpec, requirementId: string | undefined): WorkingDataType[] {
  const own = new Set(doc.requirements.find((r) => r.id === requirementId)?.dataTypeIds ?? []);
  const types = doc.dataTypes ?? [];
  return [...types.filter((t) => own.has(t.id)), ...types.filter((t) => !own.has(t.id))];
}

// ---------------------------------------------------------------------------
// What it returns
// ---------------------------------------------------------------------------

export function returnsCard(doc: WorkingAppSpec, requirementId: string | undefined, more: ChoiceSection[] = []): Card {
  const types = typesFor(doc, requirementId);
  const options: ChoiceOption[] = types.flatMap((t) => [
    { label: `A list of ${t.name}`, value: { dataTypeId: t.id, list: true } },
    { label: `One ${t.name}`, value: { dataTypeId: t.id, list: false } },
  ]);
  const sections: ChoiceSection[] = [{ header: "Returns", options }];
  if (types.length >= 2) {
    sections.push({
      header: "Or",
      options: [{ label: "Several kinds, as one list", secondLine: "rows of each kind, mixed together", value: "several" }],
    });
  }
  return {
    step: "returns",
    title: READ_TITLE,
    counter: "What it returns",
    prompt: "What does it return?",
    explanation: "Pick one of the app’s data types. The list grows as you add types.",
    controls: [{ kind: "choice", key: "returns", sections: [...sections, ...more] }],
    button: "Next",
    place: READ_PLACE,
  };
}

/** The kinds of a list of several kinds: an entry of kinds, two at least, each once. */
export function kindsCard(doc: WorkingAppSpec, requirementId: string | undefined): Card {
  return {
    step: "kinds",
    title: READ_TITLE,
    counter: "What it returns",
    prompt: "Which kinds does the list mix?",
    explanation: "Rows of each kind come back as one list, mixed together where the records are gathered, like a feed of posts and replies.",
    controls: [
      {
        kind: "repeat",
        key: "kinds",
        listLabel: "Kinds so far",
        rows: [
          {
            id: "kind",
            header: "Add a kind",
            fields: [
              {
                kind: "select",
                key: "type",
                label: "Kind",
                placeholder: "pick a kind…",
                options: typesFor(doc, requirementId).map((t) => ({ value: t.id, label: t.name })),
              },
            ],
            addLabel: "Add",
            itemNote: "",
            once: true,
          },
        ],
        done: { label: "No more kinds", hint: "two kinds at least", min: 2 },
      },
    ],
    button: "Next",
    place: READ_PLACE,
  };
}

/** The read's returns, from the returns card and, for several kinds, the kinds card. */
export function returnsOf(got: Got): ReadReturns | undefined {
  const picked = got.returns?.returns;
  if (picked === "several") {
    const kinds = (got.kinds?.kinds ?? []) as RepeatItem[];
    return { dataTypeIds: kinds.map((k) => k.type ?? ""), list: true };
  }
  if (picked !== null && typeof picked === "object" && !Array.isArray(picked)) return picked as unknown as ReadReturns;
  return undefined;
}

/** True once the returns card (and the kinds card, when asked) is answered with a list. */
export function returnsList(got: Got): boolean {
  return returnsOf(got)?.list === true;
}

// ---------------------------------------------------------------------------
// Inputs
// ---------------------------------------------------------------------------

/** A typed input's type, as its select gives it. */
function typeValue(t: InputType): string {
  if ("dataTypeId" in t) return `record|${t.dataTypeId}`;
  if ("field" in t) return `field|${t.field.dataTypeId}|${t.field.field}`;
  return "list";
}

/** The type options: a record of each type, one value of each fixed-value field, a fixed list. */
export function inputTypeOptions(doc: WorkingAppSpec, recordsOnly = false): FormOption[] {
  const types = doc.dataTypes ?? [];
  const records = types.map((t) => ({ value: typeValue({ dataTypeId: t.id }), label: `a record of ${t.name}` }));
  if (recordsOnly) return records;
  const fields = types.flatMap((t) =>
    t.fields
      .filter((f) => f.type === "enum" || f.type === "reference" || f.type === "list-of-reference")
      .map((f) => ({ value: typeValue({ field: { dataTypeId: t.id, field: f.name } }), label: `one value of ${t.name}.${f.name}` })),
  );
  return [...fields, ...records, { value: "list", label: "a fixed list" }];
}

/**
 * Where an input's value starts: nothing, a field of the reader's one saved record (a
 * singleton) that fits the input's type, or, for a choice, one of its values. Each option is
 * shown only for the input types it fits (the engine's starting-source rule).
 */
export function startOptions(doc: WorkingAppSpec): FormOption[] {
  const types = doc.dataTypes ?? [];
  const fieldOf = (id: string, name: string) => types.find((t) => t.id === id)?.fields.find((f) => f.name === name);
  const typeOptions = inputTypeOptions(doc).map((o) => o.value);
  const fits = (saved: WorkingDataType["fields"][number]): string[] =>
    typeOptions.filter((value) => {
      const [kind, id = "", name = ""] = value.split("|");
      if (kind === "record") return saved.type === "reference" && saved.refTarget === id;
      if (kind !== "field") return false;
      const target = fieldOf(id, name);
      if (target === undefined) return false;
      if (target.type === "enum") return saved.type === "enum" && saved.values.every((v) => target.values.includes(v));
      if (target.type === "reference" || target.type === "list-of-reference") {
        return saved.type === target.type && saved.refTarget === target.refTarget;
      }
      return false;
    });
  const saved = types
    .filter((t) => t.cardinality === "singleton")
    .flatMap((t) =>
      t.fields.flatMap((f): FormOption[] => {
        const values = fits(f);
        return values.length === 0 ? [] : [{ value: `saved|${t.id}|${f.name}`, label: `this person’s ${t.name}.${f.name}`, shownWhen: { key: "type", values } }];
      }),
    );
  const constants = typeOptions.flatMap((value): FormOption[] => {
    const [kind, id = "", name = ""] = value.split("|");
    const target = kind === "field" ? fieldOf(id, name) : undefined;
    return target?.type === "enum"
      ? target.values.map((v) => ({ value: `constant|${v}`, label: `always “${v}”`, shownWhen: { key: "type", values: [value] } }))
      : [];
  });
  return [{ value: "none", label: "nothing; it starts empty" }, ...saved, ...constants];
}

/** The read's inputs, from the inputs card's items. */
export function inputsOf(items: readonly FormItem[]): TypedInput[] {
  return items.map((item) => {
    const [kind, id = "", name = ""] = (item.type ?? "").split("|");
    const type: InputType =
      kind === "record"
        ? { dataTypeId: id }
        : kind === "field"
          ? { field: { dataTypeId: id, field: name } }
          : { enum: (item.values ?? "").split(",").map((v) => v.trim()).filter((v) => v !== "") };
    const startsFrom = startOf(item.starts);
    return { name: item.name ?? "", type, ...(startsFrom !== undefined ? { startsFrom } : {}) };
  });
}

/** A starting source, as the starts select gives it. */
export function startOf(value: string | undefined): StartingSource | undefined {
  const [kind, a = "", b = ""] = (value ?? "none").split("|");
  if (kind === "saved") return { dataTypeId: a, field: b };
  if (kind === "constant") return { constant: a };
  return undefined;
}

export interface InputsCardOptions {
  /** At least one input must be a record (T13's list kept in the app's own records). */
  needsRecord?: true;
  /** The card's step name (the revisit door's own). */
  step?: string;
  /** At least one input (the revisit door, where adding one is the point). */
  atLeastOne?: true;
}

export function inputsCard(doc: WorkingAppSpec, options: InputsCardOptions = {}): Card {
  const recordValues = inputTypeOptions(doc, true).map((o) => o.value);
  return {
    step: options.step ?? "inputs",
    title: READ_TITLE,
    counter: "Inputs",
    prompt: "Does the read take a value from the caller?",
    explanation: "An input narrows the read: a record to start from, one value of a field, or a fixed list. Each input also says where its value starts.",
    controls: [
      {
        kind: "form",
        key: "inputs",
        fields: [
          { kind: "text", key: "name", label: "Name", required: true },
          { kind: "select", key: "type", label: "What it is", options: inputTypeOptions(doc) },
          { kind: "text", key: "values", label: "Its values, separated by commas", required: true, shownWhen: { key: "type", values: ["list"] } },
          { kind: "select", key: "starts", label: "Where its value starts", options: startOptions(doc) },
        ],
        many: {
          listLabel: "Added so far",
          header: "Add an input",
          addLabel: "Add",
          done:
            options.needsRecord === true
              ? { label: "No more inputs", hint: "one of them a record, which the list of people starts from", min: 1, minOf: { key: "type", values: recordValues, min: 1 } }
              : options.atLeastOne === true
                ? { label: "No more inputs", hint: "one input at least", min: 1 }
                : { label: "No more inputs", min: 0 },
        },
      },
    ],
    button: "Next",
    place: READ_PLACE,
  };
}

/** The inputs card's inputs. */
export function inputsGot(got: Got, step = "inputs"): TypedInput[] {
  return inputsOf((got[step]?.inputs ?? []) as FormItem[]);
}

// ---------------------------------------------------------------------------
// Sort
// ---------------------------------------------------------------------------

/** The fields every returned type carries, by name, with the first type's field kind. */
export function commonFields(doc: WorkingAppSpec, returns: ReadReturns | undefined): WorkingDataType["fields"] {
  const types = returnedTypeIds(returns).map((id) => (doc.dataTypes ?? []).find((t) => t.id === id));
  const [first, ...rest] = types;
  if (first === undefined) return [];
  return first.fields.filter((f) => rest.every((t) => t?.fields.some((g) => g.name === f.name)));
}

export function sortCard(doc: WorkingAppSpec, returns: ReadReturns | undefined): Card {
  const ids = returnedTypeIds(returns);
  // A date first: newest first is the usual sort.
  const common = commonFields(doc, returns);
  const fields = [...common.filter((f) => f.type === "date"), ...common.filter((f) => f.type !== "date")];
  const fieldLabel = (name: string): string => (ids.length === 1 ? `${typeName(doc, ids[0]!)}.${name}` : `${name} (every kind)`);
  const of = (kinds: (f: WorkingDataType["fields"][number]) => boolean): string[] => fields.filter(kinds).map((f) => f.name);
  const dates = of((f) => f.type === "date");
  const numbers = of((f) => f.type === "number");
  const others = of((f) => f.type !== "date" && f.type !== "number");
  return {
    step: "sort",
    title: READ_TITLE,
    counter: "Sort",
    prompt: "How should the rows be sorted?",
    explanation: "Optional. The sort is declared here so every component that shows this read agrees.",
    controls: [
      {
        kind: "form",
        key: "sort",
        fields: [
          { kind: "select", key: "field", label: "Sort by", options: fields.map((f) => ({ value: f.name, label: fieldLabel(f.name) })) },
          {
            kind: "select",
            key: "direction",
            label: "Which way",
            options: [
              { value: "desc", label: "newest first", shownWhen: { key: "field", values: dates } },
              { value: "asc", label: "oldest first", shownWhen: { key: "field", values: dates } },
              { value: "desc", label: "highest first", shownWhen: { key: "field", values: numbers } },
              { value: "asc", label: "lowest first", shownWhen: { key: "field", values: numbers } },
              { value: "asc", label: "A to Z", shownWhen: { key: "field", values: others } },
              { value: "desc", label: "Z to A", shownWhen: { key: "field", values: others } },
            ],
          },
        ],
      },
      { kind: "way-out", label: "No sort", value: { sort: null } },
    ],
    button: "Next",
    place: READ_PLACE,
  };
}

/** The declared sort, or `undefined` for "No sort". */
export function sortOf(got: Got): OrderBy | undefined {
  const s = got.sort?.sort as FormItem | null | undefined;
  if (s === null || s === undefined || s.field === undefined) return undefined;
  return { field: s.field, direction: s.direction === "desc" ? "desc" : "asc" };
}

// ---------------------------------------------------------------------------
// Name and description
// ---------------------------------------------------------------------------

export function nameCard(words: string, prefill?: string): Card {
  return {
    step: "name",
    title: READ_TITLE,
    counter: "Name",
    prompt: "What is this read called?",
    explanation: "A short name, and a sentence on what it gives. The sentence starts as the requirement’s words; say more if it helps.",
    controls: [
      { kind: "line", key: "name", label: "Name", required: false },
      { kind: "box", key: "description", label: "What it gives", prefill: prefill ?? words },
    ],
    button: "Done",
    place: READ_PLACE,
  };
}

/** The name and description, each left out when empty. */
export function nameOf(got: Got): { name?: string; description?: string } {
  const name = typeof got.name?.name === "string" ? got.name.name.trim() : "";
  const description = typeof got.name?.description === "string" ? got.name.description.trim() : "";
  return { ...(name !== "" ? { name } : {}), ...(description !== "" ? { description } : {}) };
}

/** The input list's part of an answer, left out when empty. */
export function inputsPart(inputs: readonly TypedInput[]): { inputs?: TypedInput[] } {
  return inputs.length > 0 ? { inputs: [...inputs] } : {};
}

export { typeValue as inputTypeValue };
