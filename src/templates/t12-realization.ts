import { checkAnswer } from "../engine/answer-checks";
import type {
  ComponentConfig,
  ComponentType,
  ContentNode,
  Field,
  SlotFill,
  TypedInput,
  UnionRender,
} from "../types/appspec";
import type { Card, CardAnswer, ChoiceOption, Control, FormItem, RepeatItem, RunContext, RunStep } from "./cards";
import type { FoundInlayComponent, InlaySearchWords } from "./inlay-cards";
import { checkTypedInputs, inputsAt } from "./inputs";
import { holdsPicture } from "../engine/pictures";
import {
  findRead,
  findType,
  hasRealization,
  offeredValueProblems,
  refusal,
  type Choice,
  type InlayDefinition,
  type PublishedDefinition,
  type Template,
  type WorkingAppSpec,
  type WorkingDataType,
} from "./support";

/**
 * DQ-19 projection: fields the user picked from the consulted lexicon for this binding,
 * each snapshotted as a v0 closed-set field type; merged (union over binding components)
 * into the existing-lexicon type's `fields[]`.
 */
export interface LexiconFieldPick {
  dataTypeId: string;
  fields: Field[];
  /**
   * Snapshotted from the consulted lexicon's record-key scheme, not asked (finding 15
   * resolved, decisions.md 2026-07-27): `literal:self` ⇒ "singleton", else "collection".
   * Written once — a later binding of an already-snapshotted type leaves it untouched.
   */
  cardinality: "collection" | "singleton";
}

/**
 * A component's OWN typed inputs (DQ-69 + DQ-70, 2026-09-04) — declared with its
 * realization, the question that says how the piece looks and works: a control's value
 * (#25's division picker: one value of `Resource.division`, starting from the reader's
 * `Settings.defaultDivision`) or a display's parameter (a profile picture's `size`, a
 * fixed list). Rides any realization but composed content. The same checks as a read's;
 * a name may not collide with an input of a read the component binds (the edge resolves
 * names across both).
 */
interface WithInputs {
  inputs?: TypedInput[];
}

export type T12Answer =
  | ({
      realization: "componentType";
      /**
       * "open" goes through the `open` variant so the block-or-accept confirm is explicit;
       * "group" is event-minted only (DQ-57) — created by the combine-components user
       * event, never offered on this menu.
       */
      componentType: Exclude<ComponentType, "open" | "group">;
      /** Field→role map some primitives need — incl. the reconcile-`form` (DQ-43): {mode:"reconcile", snapshotField}. */
      componentConfig?: ComponentConfig;
      /** Heterogeneous-union render (DQ-31), when the read surfaces several member types. */
      union?: UnionRender;
      lexiconFieldPicks?: LexiconFieldPick[];
    } & WithInputs)
  | ({
      realization: "inlay";
      inlayComponentRef: string;
      /**
       * The component's definition, as the UI fetched it when the component was chosen
       * (`builder/ui-spec.md` § 3 item 6): the session keeps it, and the validator checks the
       * slot names against it. Never written into the document (DQ-49, thin reference).
       */
      definition: InlayDefinition;
      /** Slot-filling sub-flow (DQ-49), when the referenced definition declares a slot contract. */
      slots?: Record<string, SlotFill>;
      lexiconFieldPicks?: LexiconFieldPick[];
    } & WithInputs)
  | { realization: "contentNodes"; contentNodes: ContentNode[] }
  | ({
      realization: "open";
      /** The user's description of the uncovered component kind. */
      description: string;
      /** The block-or-accept confirm: terminal (completion permits it) vs a blocking hole. */
      acceptAsTerminal: boolean;
      /**
       * DQ-56 (2026-08-14): the pick payload rides ANY data-binding realization — an
       * open-realized compound over an existing-lexicon type still authors the projection.
       */
      lexiconFieldPicks?: LexiconFieldPick[];
    } & WithInputs);

/**
 * The tiles, in order: the building blocks, and "text", the tile for composed content, which
 * is no building block (build-log entry 73).
 */
const TILES = ["list", "detail", "form", "table", "card", "image", "gallery", "menu", "text", "checklist", "search", "filter", "calendar", "forward-back", "direct"];

/** The fourteen building blocks, offered by name. */
const BUILDING_BLOCKS = TILES.filter((kind) => kind !== "text");

/** The choices offered: each building block, then the three other realizations. */
const T12_CHOICES: Choice[] = [
  ...BUILDING_BLOCKS.map((componentType) => ({ value: { realization: "componentType", componentType }, label: componentType })),
  { value: { realization: "inlay" }, label: "an Inlay component (by reference)" },
  {
    value: { realization: "contentNodes" },
    label: "composed content blocks (heading / paragraph / infoBox / image / external-media)",
  },
  { value: { realization: "open" }, label: "something not covered yet (open)" },
];

// ---------------------------------------------------------------------------
// The run: scenario B of `mockups/ui-09-question-cards.html` (the wide card of the built-in
// kinds as tiles, with a filter; it draws ten, image and gallery came later, build-log entry
// 64, the search box, the filter and the calendar after them), then a card for what the kind needs, then a fit
// confirm; `notes/build-log.md` entry 3 for the cards scenario B does not draw. An
// Inlay component is found on the Inlay list's card (§ 1 item 15), its slots filled on
// scenario B's slots card. A component's own inputs are not on the cards yet.
// ---------------------------------------------------------------------------

/** Each built-in kind's name and second line on its tile, as scenario B draws them. */
const KIND_WORDS: Record<string, [string, string]> = {
  list: ["List", "rows of one type"],
  detail: ["Detail", "one record, all fields"],
  form: ["Form", "create or edit a record"],
  table: ["Table", "rows with columns"],
  card: ["Card", "one record, compact"],
  image: ["Image", "one record’s picture, large"],
  gallery: ["Gallery", "every record’s picture, in a grid"],
  menu: ["Menu", "links to views"],
  text: ["Text", "headings, paragraphs, pictures and media"],
  checklist: ["Checklist", "rows you tick off"],
  search: ["Search box", "type words to narrow a list"],
  filter: ["Filter", "pick a value to narrow a list"],
  calendar: ["Calendar", "records on a month grid"],
  "forward-back": ["Forward / back", "page through views"],
  direct: ["Direct", "a link to one view"],
};

/** The kinds that show rows of records, which can merge several data types into one list. */
const ROW_KINDS = new Set(["list", "table"]);

/** The kinds of content block, in the order the add row lists them. */
const BLOCK_KINDS: { value: string; label: string }[] = [
  { value: "heading", label: "Heading" },
  { value: "paragraph", label: "Paragraph" },
  { value: "infoBox", label: "Info box" },
  { value: "image", label: "Picture" },
  { value: "video", label: "Video" },
  { value: "audio", label: "Audio" },
];

interface T12Moment {
  doc: WorkingAppSpec;
  componentId: string;
  name: string;
  types: WorkingDataType[];
  /**
   * An adopted type's published fields, by type id: the fields this question's own field pick
   * can still add, so a kind that needs a field is offered before the pick is made.
   */
  published: Map<string, PublishedDefinition>;
}

function momentOf({ doc, target, session }: RunContext): T12Moment {
  const c = doc.components.find((comp) => comp.id === target);
  const types = (c?.bindings.dataTypeIds ?? []).map((id) => findType(doc, id)).filter((t) => t !== undefined);
  const published = new Map<string, PublishedDefinition>();
  for (const t of types) {
    const definition = t.source === "existing-lexicon" ? session.publishedTypes.get(t.id) : undefined;
    if (definition !== undefined) published.set(t.id, definition);
  }
  return { doc, componentId: target ?? "", name: c?.name ?? "", types, published };
}

/** The fields of the bound types of one field type, each name once: a type's own, then the published ones it can still pick. */
function fieldsOf(m: T12Moment, accept: (f: Field) => boolean): { field: Field; type: WorkingDataType }[] {
  const seen = new Set<string>();
  const out: { field: Field; type: WorkingDataType }[] = [];
  for (const type of m.types) {
    for (const field of [...type.fields, ...(m.published.get(type.id)?.fields ?? [])]) {
      if (!accept(field) || seen.has(field.name)) continue;
      seen.add(field.name);
      out.push({ field, type });
    }
  }
  return out;
}

const isText = (f: Field): boolean => f.type === "text";
const isTick = (f: Field): boolean => f.type === "yes-no" || f.type === "enum";

/** The kinds that show a picture field (`notes/build-log.md` entry 64). */
const PICTURE_KINDS = new Set(["image", "gallery"]);

/** Whether an image or gallery has a file field that can hold a picture to show. */
function pictureFits(m: T12Moment): boolean {
  return fieldsOf(m, holdsPicture).length > 0;
}

const isDate = (f: Field): boolean => f.type === "date" || f.type === "created";

/** Whether a calendar has a date field to put each record on a day by (`notes/build-log.md` entry 68). */
function calendarFits(m: T12Moment): boolean {
  return fieldsOf(m, isDate).length > 0;
}

/** Whether a checklist can say which field is each row's text and which its checkbox sets. */
function checklistFits(m: T12Moment): boolean {
  return fieldsOf(m, isText).length > 0 && fieldsOf(m, isTick).length > 0;
}

/**
 * Whether the piece could only ever show one row: every data type it shows is one a person
 * keeps only one of, and it shows the person's own records, not other people's.
 */
function showsOneRecord(m: T12Moment): boolean {
  if (m.types.length === 0) return false;
  if (!m.types.every((t) => (t.cardinality ?? m.published.get(t.id)?.cardinality) === "singleton")) return false;
  const c = m.doc.components.find((comp) => comp.id === m.componentId);
  return !(c?.bindings.readIds ?? []).some((id) => {
    const read = findRead(m.doc, id);
    return read !== undefined && (read.derived === true || (read.from !== undefined && read.from !== "self"));
  });
}

/** The fields every bound type has, by the same name and of the same type: what a merged list can be ordered by. */
function sharedFields(m: T12Moment): Field[] {
  const [first, ...rest] = m.types;
  if (first === undefined) return [];
  return first.fields.filter((f) => rest.every((t) => t.fields.some((g) => g.name === f.name && g.type === f.type)));
}

/** Whether the component merges its several data types into one list (DQ-31): a row kind, over two types or more, with no read that already returns several. */
function mergesTypes(m: T12Moment, componentType: string): boolean {
  if (!ROW_KINDS.has(componentType) || m.types.length < 2) return false;
  const c = m.doc.components.find((comp) => comp.id === m.componentId);
  const multiRead = (c?.bindings.readIds ?? []).some((id) => {
    const returns = findRead(m.doc, id)?.returns;
    return returns !== undefined && "dataTypeIds" in returns;
  });
  return !multiRead && sharedFields(m).length > 0;
}

const typeNames = (m: T12Moment): string => {
  const names = m.types.map((t) => t.name);
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]!}`;
};

const fieldLine = (f: Field): string => {
  if (f.type === "yes-no") return "yes or no";
  if (f.type === "enum") return `one of: ${f.values.join(", ")}`;
  return f.type;
};

function card(m: T12Moment, step: string, counter: string, prompt: string, controls: Control[], extra: Partial<Card> = {}): Card {
  return {
    step,
    title: `Realizing “${m.name}”`,
    counter,
    prompt,
    controls,
    button: "Next",
    place: { beside: "components", item: m.componentId },
    ...extra,
  };
}

function realizationCard(m: T12Moment): Card {
  const fits = checklistFits(m);
  const pictured = pictureFits(m);
  const dated = calendarFits(m);
  const one = showsOneRecord(m);
  const tiles: ChoiceOption[] = TILES.map((componentType) => {
    const [label, secondLine] = KIND_WORDS[componentType] ?? [componentType, ""];
    // Text is composed content, for a piece that shows no saved information (DQ-46).
    if (componentType === "text") {
      if (m.types.length > 0) return { label, secondLine: "for a piece that shows no data", value: null, disabled: true };
      return { label, secondLine, value: { realization: "contentNodes" } };
    }
    if (ROW_KINDS.has(componentType) && one) {
      return { label, secondLine: "for a type a person keeps several of", value: null, disabled: true };
    }
    if (componentType === "checklist" && !fits) {
      return { label, secondLine: "needs a text field and a yes-or-no field", value: null, disabled: true };
    }
    if (PICTURE_KINDS.has(componentType) && !pictured) {
      return { label, secondLine: "needs a picture field", value: null, disabled: true };
    }
    if (componentType === "calendar" && !dated) {
      return { label, secondLine: "needs a date field", value: null, disabled: true };
    }
    // A search box is a control: it binds no data type, and narrows another component's list.
    if (componentType === "search" && m.types.length > 0) {
      return { label, secondLine: "for a piece that shows no data", value: null, disabled: true };
    }
    // So is a filter, and it narrows by a choice field of a data type of the app.
    if (componentType === "filter") {
      if (m.types.length > 0) return { label, secondLine: "for a piece that shows no data", value: null, disabled: true };
      if (choiceFields(m).length === 0) return { label, secondLine: "needs a choice field", value: null, disabled: true };
    }
    return { label, secondLine, value: { realization: "componentType", componentType } };
  });
  return card(m, "realization", "Realization", `How should “${m.name}” be shown?`, [
    {
      kind: "tiles",
      key: "realization",
      filterLabel: "filter…",
      header: "Built in",
      tiles,
      after: [
        {
          header: "Inlay components",
          options: [{ label: "An Inlay component", secondLine: "published by someone else; find one on the next card", value: { realization: "inlay" } }],
        },
        {
          options: [
            {
              label: "Something not covered yet",
              secondLine: "describe it in your words; the generator leaves a marked gap",
              value: { realization: "open" },
              wayOut: true,
            },
          ],
        },
      ],
    },
  ], {
    explanation: "Pick one. The built-in kinds are drawn by the generator. An Inlay component is published by someone else; when it has slots, the next card fills them.",
    wide: true,
  });
}

function checklistCard(m: T12Moment): Card {
  const rows = (accept: (f: Field) => boolean, line: (f: Field, t: WorkingDataType) => string): ChoiceOption[] =>
    fieldsOf(m, accept).map(({ field, type }) => ({ label: field.name, secondLine: line(field, type), value: field.name }));
  const many = m.types.length > 1;
  return card(
    m,
    "checklist",
    "Checklist",
    `Which fields does “${m.name}” use?`,
    [
      { kind: "choice", key: "labelField", label: "Each row’s text", sections: [{ options: rows(isText, (f, t) => (many ? `${t.name} · text` : "text")) }] },
      { kind: "choice", key: "checkedField", label: "What the checkbox sets", sections: [{ options: rows(isTick, (f, t) => (many ? `${t.name} · ${fieldLine(f)}` : fieldLine(f))) }] },
    ],
    { explanation: "Each row shows one field as its text, and ticking the row sets another. Pick a field for both to go on." },
  );
}

/** Every choice field of the app's data types, which a filter can narrow by, each with its type. */
function choiceFields(m: T12Moment): { field: Field & { type: "enum" }; type: WorkingDataType }[] {
  return (m.doc.dataTypes ?? []).flatMap((type) =>
    type.fields.filter((f): f is Field & { type: "enum" } => f.type === "enum").map((field) => ({ field, type })),
  );
}

/** The value of a filter's field choice: the type's id and the field's name. */
const filterValue = (type: WorkingDataType, field: Field): { dataTypeId: string; field: string } => ({ dataTypeId: type.id, field: field.name });

/** A filter's card: which choice field it narrows by, asked only when there is more than one. */
function filterCard(m: T12Moment): Card {
  return card(m, "filter", "Filter", `Which choice does “${m.name}” filter by?`, [
    {
      kind: "choice",
      key: "filterField",
      sections: [{ options: choiceFields(m).map(({ field, type }) => ({ label: `${type.name} · ${field.name}`, secondLine: `one of: ${field.values.join(", ")}`, value: filterValue(type, field) })) }],
    },
  ], { explanation: "The filter shows a button for each value of the field, and one for All. Picking one narrows a list to the records holding that value." });
}

/** The value of the caption choice that means no caption. */
const NO_CAPTION = "";

/**
 * An image's or gallery's card: which field is the picture, asked only when there is more
 * than one, and an optional caption, a text field shown under the picture. Undefined when
 * there is nothing to ask: one picture field and no text field.
 */
function pictureCard(m: T12Moment, kind: string): Card | undefined {
  const many = m.types.length > 1;
  const pictures = fieldsOf(m, holdsPicture);
  const texts = fieldsOf(m, isText);
  const controls: Control[] = [];
  if (pictures.length > 1) {
    controls.push({
      kind: "choice",
      key: "imageField",
      label: "The picture",
      sections: [{ options: pictures.map(({ field, type }) => ({ label: field.name, secondLine: many ? `${type.name} · file` : "file", value: field.name })) }],
    });
  }
  if (texts.length > 0) {
    controls.push({
      kind: "choice",
      key: "captionField",
      label: "Caption",
      sections: [
        {
          options: [
            { label: "No caption", value: NO_CAPTION },
            ...texts.map(({ field, type }) => ({ label: field.name, secondLine: many ? `${type.name} · text` : "text", value: field.name })),
          ],
        },
      ],
    });
  }
  if (controls.length === 0) return undefined;
  const label = KIND_WORDS[kind]?.[0] ?? kind;
  return card(m, "picture", label, pictures.length > 1 ? `Which picture does “${m.name}” show?` : `Does “${m.name}” show a caption?`, controls, {
    explanation: "A caption is a text field shown under the picture; it also describes the picture to people using a screen reader.",
  });
}

/**
 * A calendar's card: which date puts each record on a day, asked only when there is more than
 * one, and which text field labels each entry, asked only when there is more than one (the
 * record's name otherwise, as a list row's). Undefined when there is nothing to ask.
 */
function calendarCard(m: T12Moment): Card | undefined {
  const many = m.types.length > 1;
  // The created date last: a date the person added is the likelier pick.
  const dates = fieldsOf(m, isDate).sort((a, b) => Number(a.field.type === "created") - Number(b.field.type === "created"));
  const texts = fieldsOf(m, isText);
  const controls: Control[] = [];
  const line = (f: Field, t: WorkingDataType): string => {
    const kind = f.type === "created" ? "the date it was created" : "date";
    return many ? `${t.name} · ${kind}` : kind;
  };
  if (dates.length > 1) {
    controls.push({
      kind: "choice",
      key: "dateField",
      label: "The date",
      sections: [{ options: dates.map(({ field, type }) => ({ label: field.name, secondLine: line(field, type), value: field.name })) }],
    });
  }
  if (texts.length > 1) {
    controls.push({
      kind: "choice",
      key: "labelField",
      label: "Each entry’s text",
      sections: [{ options: texts.map(({ field, type }) => ({ label: field.name, secondLine: many ? `${type.name} · text` : "text", value: field.name })) }],
    });
  }
  if (controls.length === 0) return undefined;
  return card(
    m,
    "calendar",
    "Calendar",
    dates.length > 1 ? `Which date puts each ${dates[0]!.type.name} on the calendar?` : `Which field labels each entry on “${m.name}”?`,
    controls,
    { explanation: "Each record shows on the day of its date, in the viewer’s own time zone, labeled by a text field." },
  );
}

function enumValueCard(m: T12Moment, field: Field & { type: "enum" }, key: "checkedValue" | "uncheckedValue", taken?: string): Card {
  const values = field.values.filter((v) => v !== field.tombstoneValue && v !== taken);
  return card(
    m,
    key === "checkedValue" ? "ticked-value" : "unticked-value",
    "Checklist",
    key === "checkedValue" ? `Which value of “${field.name}” means a row is ticked?` : `And which value means it is not ticked?`,
    [{ kind: "choice", key, sections: [{ options: values.map((v) => ({ label: v, value: v })) }] }],
    key === "checkedValue" ? { explanation: `“${field.name}” is a list of choices, so ticking a row sets it to one of them.` } : {},
  );
}

function mergeCard(m: T12Moment): Card {
  return card(
    m,
    "merge",
    "Merged list",
    `“${m.name}” shows ${typeNames(m)} in one list. Which field do they share for it?`,
    [{ kind: "choice", key: "renderBy", sections: [{ options: sharedFields(m).map((f) => ({ label: f.name, secondLine: fieldLine(f), value: f.name })) }] }],
    { explanation: "Each of them has this field, so the list can order and show them together." },
  );
}

function contentCard(m: T12Moment): Card {
  return card(
    m,
    "content",
    "Content",
    `What does “${m.name}” show, block by block?`,
    [
      {
        kind: "repeat",
        key: "blocks",
        listLabel: "Blocks so far",
        rows: [
          {
            id: "block",
            header: "Next block",
            fields: [
              { kind: "box", key: "text", label: "Its words, or its web address", prefill: "" },
              { kind: "select", key: "type", label: "Kind of block", options: BLOCK_KINDS },
            ],
            addLabel: "Add",
            itemNote: "",
          },
        ],
        done: { label: "No more blocks", hint: "one block at least", min: 1 },
      },
    ],
    { explanation: "Add each block in the order it appears. A picture, a video or an audio clip takes its web address." },
  );
}

function describeCard(m: T12Moment): Card {
  return card(m, "describe", "Description", `Describe “${m.name}” in your words.`, [{ kind: "box", key: "description", label: `Describe “${m.name}” in your words.` }], {
    // The open realization's guidance, as ratified (wizard-flow T12, 2026-08-14).
    explanation:
      "Picking ‘something not covered yet’ means describing the component in your words — the framework then can’t derive its display the way it can for a building block. That’s a fair trade for a custom shape; accept it to finish with it, or choose a building block if one fits.",
  });
}

function acceptCard(m: T12Moment): Card {
  return card(
    m,
    "accept",
    "Description",
    `Finish “${m.name}” as you described it?`,
    [
      {
        kind: "choice",
        key: "accept",
        sections: [
          {
            options: [
              { label: "Accept it as it is", secondLine: "it counts as finished; the generator leaves a marked gap for it", value: true },
              { label: "Leave it unfinished", secondLine: "it stays marked until a built-in kind fits", value: false },
            ],
          },
        ],
      },
    ],
    { button: "Done" },
  );
}

/** The fields of a published type this component uses (DQ-19), picked one by one. */
function fieldPickCard(m: T12Moment, type: WorkingDataType, published: PublishedDefinition): Card {
  return card(
    m,
    `published-fields-${type.id}`,
    "Its fields",
    `Which of ${type.name}’s fields does “${m.name}” use?`,
    [
      {
        kind: "form",
        key: "fields",
        fields: [{ kind: "select", key: "field", label: "Field", options: published.fields.map((f) => ({ value: f.name, label: `${f.name} · ${fieldLine(f)}` })) }],
        many: { listLabel: "Picked so far", header: "Pick a field", addLabel: "Add", done: { label: "No more fields", hint: "pick one at least", min: 1 } },
      },
    ],
    { explanation: `${type.name} is published, so its fields are set by its definition. Pick each one “${m.name}” shows or sets.` },
  );
}

function confirmCard(m: T12Moment, prompt: string, explanation?: string): Card {
  return card(
    m,
    "confirm",
    "Confirm",
    prompt,
    [
      {
        kind: "choice",
        key: "fit",
        sections: [{ options: [{ label: "That fits", value: "fits" }, { label: "Change it", secondLine: "back to the kinds", value: "change" }] }],
      },
    ],
    { button: "Done", ...(explanation !== undefined ? { explanation } : {}) },
  );
}

/** The words of the Inlay list (§ 1 item 15, § 2 item 4). */
const INLAY_WORDS: InlaySearchWords = {
  filterLabel: "filter…",
  loading: "Fetching the Inlay components…",
  compatibleHeader: "Made to show {nsid}",
  noCompatible: "None of them says it shows {nsid}.",
  incompatibleHeader: "Others",
  showIncompatible: "Show incompatible",
  noResults: "No component matches.",
  resultsLabel: "Inlay components",
  by: "by {author}",
  slots: { none: "no slots", one: "1 slot", many: "{n} slots" },
  failed: {
    heading: "Couldn’t reach the Inlay components",
    sentence: "Retry asks again, or go back and pick a built-in kind.",
  },
  someFailed: "Couldn’t reach {authors}; their components are not listed.",
  retry: "Retry",
};

/** The published name of the first bound type that has one: what a compatible component accepts. */
function publishedNsid(m: T12Moment): string | null {
  for (const t of m.types) if (t.source === "existing-lexicon" && t.lexicon?.nsid !== undefined) return t.lexicon.nsid;
  return null;
}

/** An Inlay component's name: the last part of the name it implements. */
const inlayName = (found: FoundInlayComponent): string => found.nsid.split(".").pop() ?? found.nsid;

function inlayListCard(m: T12Moment): Card {
  const nsid = publishedNsid(m);
  const why =
    nsid !== null
      ? `Inlay components are published by other people. Those made to show ${nsid} come first; Show incompatible lists the rest.`
      : m.types.length > 0
        ? `Inlay components are published by other people. ${typeNames(m)} has no published name yet, so none is marked as made for it, and all are listed.`
        : "Inlay components are published by other people. All are listed.";
  return card(
    m,
    "inlay",
    "Inlay component",
    `Which Inlay component should show “${m.name}”?`,
    [{ kind: "inlay-search", key: "component", source: "inlay-components", publishedNsid: nsid, words: INLAY_WORDS }],
    { explanation: why, wide: true },
  );
}

const NUMBER_WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

/** What a slot takes, in words, after its name on the slots card. */
const TAKES_WORDS: Record<InlayDefinition["slots"][number]["takes"], string> = {
  "one-component": "one component",
  components: "an ordered list of components",
  value: "a value",
};

/** The key a slot's fill is given at on the slots card. */
const slotKey = (name: string): string => `slot:${name}`;

/** Scenario B's slots card: each slot the definition declares, filled with the app's components or a value. */
function slotsCard(m: T12Moment, found: FoundInlayComponent): Card {
  const n = found.definition.slots.length;
  const items = m.doc.components.filter((c) => c.id !== m.componentId).map((c) => ({ id: c.id, label: c.name }));
  const controls: Control[] = found.definition.slots.map((slot): Control => {
    const label = `${slot.name} · ${TAKES_WORDS[slot.takes]}`;
    if (slot.takes === "value") return { kind: "line", key: slotKey(slot.name), label, required: true };
    return {
      kind: "chips",
      key: slotKey(slot.name),
      label,
      items,
      min: 1,
      ...(slot.takes === "one-component" ? { max: 1 } : {}),
      add: "Add “{label}”",
      remove: "Remove “{label}”",
    };
  });
  return card(
    m,
    "slots",
    "Slots",
    `${inlayName(found)} has ${NUMBER_WORDS[n] ?? String(n)} ${n === 1 ? "slot. Fill it." : "slots. Fill them."}`,
    controls,
    { explanation: "A slot takes one of this app’s components, or a plain value. The definition says which and how many.", wide: true },
  );
}

/** The names, quoted, joined with commas and a last “and”. */
function andList(items: readonly string[]): string {
  return items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]!}`;
}

function quotedNames(names: string[]): string {
  const q = names.map((n) => `“${n}”`);
  return q.length <= 1 ? (q[0] ?? "") : `${q.slice(0, -1).join(", ")} and ${q[q.length - 1]!}`;
}

/**
 * The fields this component uses of each published type it binds (DQ-19), from the
 * definition consulted when the type was adopted, one card a type, from `at`; the same pick
 * snapshots its cardinality. The picks so far and the next card's place, or the next card.
 */
function publishedFieldPicks(
  ctx: RunContext,
  m: T12Moment,
  given: readonly CardAnswer[],
  at: number,
  fromComponent?: readonly string[],
): { card: Card } | { picks: LexiconFieldPick[]; at: number; taken?: { type: WorkingDataType; names: string[] } } {
  const picks: LexiconFieldPick[] = [];
  const publishedOf = (t: WorkingDataType) => (t.source === "existing-lexicon" ? ctx.session.publishedTypes.get(t.id) : undefined);
  // An Inlay component whose template reads fields of the record it shows: those fields, not
  // asked, when it binds one published type and some of the names are that type's fields
  // (build-log entry 49).
  const withFields = m.types.filter((t) => (publishedOf(t)?.fields.length ?? 0) > 0);
  let taken: { type: WorkingDataType; names: string[] } | undefined;
  if (fromComponent !== undefined && withFields.length === 1) {
    const t = withFields[0]!;
    const published = publishedOf(t)!;
    const names = fromComponent.filter((n) => published.fields.some((f) => f.name === n));
    if (names.length > 0) {
      taken = { type: t, names };
      const order = new Map(names.map((n, i) => [n, i]));
      picks.push({
        dataTypeId: t.id,
        cardinality: published.cardinality,
        fields: published.fields.filter((f) => order.has(f.name)),
      });
      return { picks, at, taken };
    }
  }
  for (const t of m.types) {
    const published = publishedOf(t);
    if (published === undefined || published.fields.length === 0) continue;
    const picked = given[at]?.fields as FormItem[] | undefined;
    if (picked === undefined) return { card: fieldPickCard(m, t, published) };
    at++;
    const names = new Set(picked.map((p) => p.field));
    picks.push({ dataTypeId: t.id, cardinality: published.cardinality, fields: published.fields.filter((f) => names.has(f.name)) });
  }
  return { picks, at };
}

/** The Inlay arm of the run: the list, the slots when the definition has some, the field picks, the confirm. */
function inlayRun(ctx: RunContext, m: T12Moment, given: readonly CardAnswer[]): RunStep<T12Answer> {
  const found = given[1]?.component as FoundInlayComponent | undefined;
  if (found === undefined) return { card: inlayListCard(m) };
  let at = 2;
  let slots: Record<string, SlotFill> | undefined;
  if (found.definition.slots.length > 0) {
    const filled = given[at];
    if (filled === undefined) return { card: slotsCard(m, found) };
    at++;
    slots = {};
    for (const slot of found.definition.slots) {
      const v = filled[slotKey(slot.name)];
      slots[slot.name] = slot.takes === "value" ? { value: String(v ?? "") } : { componentIds: (Array.isArray(v) ? v : []).map(String) };
    }
  }
  const fields = publishedFieldPicks(ctx, m, given, at, found.definition.recordFields);
  if ("card" in fields) return fields;
  at = fields.at;
  if (given[at]?.fit === undefined) {
    const slotted = [...new Set(Object.values(slots ?? {}).flatMap((fill) => ("componentIds" in fill ? fill.componentIds : [])))];
    const names = slotted.map((id) => m.doc.components.find((c) => c.id === id)?.name ?? id);
    const nsid = publishedNsid(m);
    const notes = [
      ...(fields.taken !== undefined
        ? [`It shows ${fields.taken.names.length === 1 ? "this field" : "these fields"} of ${fields.taken.type.name}, as its definition says: ${andList(fields.taken.names)}.`]
        : []),
      ...(nsid !== null && !found.compatible ? [`It does not say it shows ${nsid}, so check that it fits.`] : []),
      ...(names.length > 0 ? [`Slotted components leave the view’s top level: ${quotedNames(names)} now ${names.length === 1 ? "lives" : "live"} inside “${m.name}”.`] : []),
    ];
    return {
      card: confirmCard(
        m,
        `“${m.name}” will be the Inlay component ${inlayName(found)}, by ${found.author}.`,
        notes.length > 0 ? notes.join(" ") : undefined,
      ),
    };
  }
  return {
    done: {
      realization: "inlay",
      inlayComponentRef: found.uri,
      definition: found.definition,
      ...(slots !== undefined ? { slots } : {}),
      ...(fields.picks.length > 0 ? { lexiconFieldPicks: fields.picks } : {}),
    },
  };
}

/** The content blocks a repeating entry's items make. */
function blocksFrom(items: readonly RepeatItem[]): ContentNode[] {
  return items.map((item): ContentNode => {
    const text = item.text ?? "";
    switch (item.type) {
      case "image":
        return { type: "image", src: text };
      case "video":
      case "audio":
        return { type: "external-media", src: text, mediaKind: item.type };
      default:
        return { type: (item.type ?? "paragraph") as "heading" | "paragraph" | "infoBox", text };
    }
  });
}

/**
 * The fields a checklist or picture setting names, added to the field pick when the type
 * does not have them yet and they were not picked: a setting never names a field the
 * finished type lacks.
 */
function withSettingFields(m: T12Moment, picks: LexiconFieldPick[], names: readonly (string | undefined)[]): LexiconFieldPick[] {
  const out = picks.map((p) => ({ ...p, fields: [...p.fields] }));
  for (const name of names) {
    if (name === undefined) continue;
    for (const type of m.types) {
      if (type.fields.some((f) => f.name === name)) break;
      const published = m.published.get(type.id);
      const field = published?.fields.find((f) => f.name === name);
      if (published === undefined || field === undefined) continue;
      let pick = out.find((p) => p.dataTypeId === type.id);
      if (pick === undefined) {
        pick = { dataTypeId: type.id, cardinality: published.cardinality, fields: [] };
        out.push(pick);
      }
      if (!pick.fields.some((f) => f.name === name)) pick.fields.push(field);
      break;
    }
  }
  return out;
}

/**
 * T12's run. A "Change it" on the confirm card starts the run again from the kinds, so the
 * card answers after the last one are the ones that count.
 */
function t12Run(ctx: RunContext, sofar: readonly CardAnswer[]): RunStep<T12Answer> {
  const m = momentOf(ctx);
  const restart = sofar.map((a) => a.fit).lastIndexOf("change");
  const given = sofar.slice(restart + 1);
  const pick = given[0]?.realization as { realization: string; componentType?: string } | undefined;
  if (pick === undefined) return { card: realizationCard(m) };

  if (pick.realization === "open") {
    const description = given[1]?.description;
    if (typeof description !== "string") return { card: describeCard(m) };
    const accept = given[2]?.accept;
    if (accept === undefined) return { card: acceptCard(m) };
    return { done: { realization: "open", description, acceptAsTerminal: accept === true } };
  }

  if (pick.realization === "contentNodes") {
    const blocks = given[1]?.blocks as RepeatItem[] | undefined;
    if (blocks === undefined) return { card: contentCard(m) };
    if (given[2]?.fit === undefined) {
      const n = blocks.length;
      return { card: confirmCard(m, `“${m.name}” will be text: ${n} ${n === 1 ? "block" : "blocks"}.`) };
    }
    return { done: { realization: "contentNodes", contentNodes: blocksFrom(blocks) } };
  }

  if (pick.realization === "inlay") return inlayRun(ctx, m, given);

  const componentType = pick.componentType as Exclude<ComponentType, "open" | "group">;
  const fields = publishedFieldPicks(ctx, m, given, 1);
  if ("card" in fields) return fields;
  let lexiconFieldPicks = fields.picks;
  let at = fields.at;
  let componentConfig: ComponentConfig | undefined;
  if (componentType === "checklist" && m.types.length > 0) {
    const roles = given[at];
    if (roles === undefined) return { card: checklistCard(m) };
    at++;
    const labelField = String(roles.labelField);
    const checkedField = String(roles.checkedField);
    componentConfig = { labelField, checkedField };
    const field = fieldsOf(m, isTick).find(({ field: f }) => f.name === checkedField)?.field;
    if (field?.type === "enum") {
      const ticked = given[at]?.checkedValue;
      if (ticked === undefined) return { card: enumValueCard(m, field, "checkedValue") };
      at++;
      const unticked = given[at]?.uncheckedValue;
      if (unticked === undefined) return { card: enumValueCard(m, field, "uncheckedValue", String(ticked)) };
      at++;
      componentConfig = { ...componentConfig, checkedValue: String(ticked), uncheckedValue: String(unticked) };
    }
  }
  if (PICTURE_KINDS.has(componentType) && m.types.length > 0) {
    const asked = pictureCard(m, componentType);
    const picked = asked === undefined ? {} : given[at];
    if (picked === undefined) return { card: asked! };
    if (asked !== undefined) at++;
    const imageField = typeof picked.imageField === "string" ? picked.imageField : fieldsOf(m, holdsPicture)[0]?.field.name;
    const caption = picked.captionField;
    if (imageField !== undefined) {
      componentConfig = { imageField, ...(typeof caption === "string" && caption !== NO_CAPTION ? { captionField: caption } : {}) };
    }
  }
  if (componentType === "calendar" && m.types.length > 0) {
    const asked = calendarCard(m);
    const picked = asked === undefined ? {} : given[at];
    if (picked === undefined) return { card: asked! };
    if (asked !== undefined) at++;
    const dateField = typeof picked.dateField === "string" ? picked.dateField : fieldsOf(m, isDate)[0]?.field.name;
    const label = picked.labelField;
    if (dateField !== undefined) componentConfig = { dateField, ...(typeof label === "string" ? { labelField: label } : {}) };
  }
  let inputs: TypedInput[] | undefined;
  if (componentType === "filter" && m.types.length === 0) {
    const fields = choiceFields(m);
    const asked = fields.length > 1;
    const picked = (asked ? given[at]?.filterField : fields[0] && filterValue(fields[0].type, fields[0].field)) as { dataTypeId?: unknown; field?: unknown } | undefined;
    if (picked === undefined) return { card: filterCard(m) };
    if (asked) at++;
    const chosen = fields.find(({ field, type }) => type.id === picked.dataTypeId && field.name === picked.field);
    if (chosen !== undefined) inputs = [{ name: chosen.field.name, type: { field: { dataTypeId: chosen.type.id, field: chosen.field.name } } }];
  }
  if (componentConfig !== undefined) {
    const named = [componentConfig.labelField, componentConfig.checkedField, componentConfig.imageField, componentConfig.captionField, componentConfig.dateField];
    lexiconFieldPicks = withSettingFields(m, lexiconFieldPicks, named);
  }
  let union: UnionRender | undefined;
  if (mergesTypes(m, componentType)) {
    const renderBy = given[at]?.renderBy;
    if (renderBy === undefined) return { card: mergeCard(m) };
    at++;
    union = { memberTypeIds: m.types.map((t) => t.id), renderBy: String(renderBy) };
  }
  if (given[at]?.fit === undefined) {
    const [label, line] = KIND_WORDS[componentType] ?? [componentType, ""];
    const lower = label.toLowerCase();
    const article = /^[aeiou]/.test(lower) ? "an" : "a";
    return {
      card: confirmCard(
        m,
        `“${m.name}” will be ${article} ${lower}: ${line}.`,
        m.types.length > 0 ? `It shows ${typeNames(m)}, drawn from ${m.types.length === 1 ? "its" : "their"} fields.` : undefined,
      ),
    };
  }
  return {
    done: {
      realization: "componentType",
      componentType,
      ...(componentConfig !== undefined ? { componentConfig } : {}),
      ...(inputs !== undefined ? { inputs } : {}),
      ...(union !== undefined ? { union } : {}),
      ...(lexiconFieldPicks.length > 0 ? { lexiconFieldPicks } : {}),
    },
  };
}

/**
 * T12 — Choose a component's realization.
 *
 * The realization is CHOSEN, never authored as raw markup — exactly one of a framework
 * `componentType` (render derived from type + bound fields), an `inlayComponentRef`
 * (open-bottom AT-URI; a declared slot contract makes the component a COMPOSITE), or
 * `contentNodes` (a `show` component's ordered content blocks — DQ-5/A′). Exactly-one is
 * AFFIRMED (DQ-46): a data component carries no decorative contentNodes; a label/heading is
 * its own small `show` component. `origin` is DERIVED (DQ-35): componentType/contentNodes ⇒
 * first-party, inlayComponentRef ⇒ inlay, open ⇒ unset. Two community registers only
 * (DQ-7): the open Inlay register and the curated componentType register with its promotion
 * pathway — no third shape, no component provenance.
 */
export const t12: Template<T12Answer> = {
  id: "T12",
  title: "Choose a component's realization",
  grounding:
    "grounded — decisions.md 2026-05-27 / DQ-7; open option 2026-05-31; union DQ-31; projection DQ-19; reconcile-form DQ-43; exactly-one affirmed DQ-46; slot contract DQ-49; open-arm projection DQ-56",
  trigger: (doc) =>
    doc.components.filter((c) => !hasRealization(c)).map((c) => ({ target: c.id })),
  prompt:
    "How should <this component> look and work — one of the framework's building blocks, a community (Inlay) component, composed content, or something the framework doesn't cover yet?",
  // The open realization's derived-render cost, stated honestly (decisions.md 2026-08-14).
  guidance:
    "Picking 'something not covered yet' means describing the component in your words — the framework then can't derive its display the way it can for a building block. That's a fair trade for a custom shape; accept it to finish with it, or choose a building block if one fits.",
  responseMode: ["closed-choice", "select-from-prior-text", "free-text"],
  run: t12Run,
  options: { kind: "static", choices: T12_CHOICES },
  // `realization` is read to know which other keys its arm needs. Typed inputs, slots, a
  // union and a field-to-role map are `mutate`'s and the validator's.
  checks: (doc, _session, answer) => [
    ...checkAnswer(answer, (a) => {
      if (!a.has("realization")) return;
      const realization = a.value("realization");
      if (realization === "inlay") {
        a.id("inlayComponentRef");
        a.namedValues("definition")?.each("slots", (slot) => {
          slot.text("name");
          slot.oneOf("takes", ["one-component", "components", "value"]);
        });
      }
      else if (realization === "contentNodes") a.list("contentNodes");
      else if (realization === "open") {
        a.text("description");
        a.yesNo("acceptAsTerminal");
      }
      if (realization !== "contentNodes") {
        a.list("inputs", true);
        a.each(
          "lexiconFieldPicks",
          (pick) => {
            pick.existing("dataTypeId", (doc.dataTypes ?? []).map((t) => t.id), "data type");
            pick.list("fields");
            pick.present("cardinality");
          },
          true,
        );
      }
    }),
    ...offeredValueProblems(answer, T12_CHOICES),
  ],
  mutate: (doc, session, a, target) => {
    const c = doc.components.find((comp) => comp.id === target);
    if (!c) return;
    // The component's own typed inputs (DQ-69 + DQ-70), checked before anything lands.
    if (a.realization !== "contentNodes" && a.inputs !== undefined) {
      checkTypedInputs(doc, `component ${c.id}`, a.inputs, inputsAt(["inputs"]));
      const readInputNames = (c.bindings.readIds ?? []).flatMap((id) => (doc.reads ?? []).find((r) => r.id === id)?.inputs ?? []).map((i) => i.name);
      const clashAt = a.inputs.findIndex((i) => readInputNames.includes(i.name));
      const clash = a.inputs[clashAt];
      if (clash !== undefined) throw refusal(["inputs", clashAt, "name"], `component ${c.id}: input ${clash.name} is already an input of a read this component binds — pick another name (the parameter edge resolves names across both)`);
    }
    switch (a.realization) {
      case "componentType":
        c.componentType = a.componentType;
        c.origin = "first-party";
        if (a.componentConfig !== undefined) c.componentConfig = a.componentConfig;
        if (a.union !== undefined) c.bindings.union = a.union;
        break;
      case "inlay":
        c.inlayComponentRef = a.inlayComponentRef;
        c.origin = "inlay";
        // The definition stays in the session, for the validator's slot check (§ 3 item 6).
        session.inlayDefinitions.set(a.inlayComponentRef, a.definition);
        if (a.slots !== undefined) {
          c.bindings.slots = a.slots;
          // Bookkeeping (DQ-49): a slotted child leaves every view's top-level componentIds
          // (the composite represents it) while staying first-class in components[].
          const slotted = new Set<string>();
          for (const fill of Object.values(a.slots)) {
            if ("componentIds" in fill) for (const id of fill.componentIds) slotted.add(id);
          }
          for (const v of doc.views) {
            v.componentIds = v.componentIds.filter((id) => !slotted.has(id));
          }
        }
        break;
      case "contentNodes":
        c.contentNodes = a.contentNodes;
        c.origin = "first-party";
        break;
      case "open":
        // Both halves are document slots (finding 11, 2026-07-25); no origin. An unmarked
        // open component stays a blocking hole.
        c.componentType = "open";
        c.openDescription = a.description;
        if (a.acceptAsTerminal) c.acceptedAsTerminal = true;
        break;
    }
    if (a.realization !== "contentNodes" && a.inputs !== undefined && a.inputs.length > 0) c.inputs = a.inputs;
    // DQ-19: a component binding an existing-lexicon type grows that type's declared
    // projection — each pick snapshotted into fields[] (union over binding components).
    // The same consultation snapshots cardinality, write-once (finding 15, 2026-07-27).
    // The payload rides any data-binding realization, incl. open (DQ-56, 2026-08-14);
    // contentNodes never binds a type.
    if (a.realization !== "contentNodes" && a.lexiconFieldPicks) {
      for (const pick of a.lexiconFieldPicks) {
        const t = (doc.dataTypes ?? []).find((dt) => dt.id === pick.dataTypeId);
        if (!t || t.source !== "existing-lexicon") continue;
        if (t.cardinality === undefined) t.cardinality = pick.cardinality;
        for (const f of pick.fields) {
          if (!t.fields.some((existing) => existing.name === f.name)) t.fields.push(f);
        }
      }
    }
  },
  queues: (_doc, _session, a) => {
    const queued: ("T11" | "T20")[] = ["T20"];
    if (a.realization === "componentType" && a.componentType === "list") queued.push("T11");
    return queued;
  },
  mayQueue: ["T11", "T20"],
  notes: [
    "Slot-filling enforcement ladder (DQ-49): constraints range over DECLARED FACTS, never rendered output — (a) a closed-componentType fill checks in-document; (b) an inlay fill checks the fetched definition's self-declared shape; (c) otherwise the builder confirms the fit. The definition comes in with the answer (`builder/ui-spec.md` § 3 item 6), fetched by the UI; the session keeps it and the validator checks slot names against it. The definition decides slot arity; value-shaped fills are contract fills, distinct from DQ-46 freestanding content.",
    "An open realization records both halves in the document (finding 11, 2026-07-25): openDescription (required — its entire RENDER content; DQ-56 caveat: an existing-lexicon binding's pick payload is type-side authoring, carried too) + acceptedAsTerminal (absent = blocking hole). Completion is document-computable — the component-layer twin of DQ-47's realization:'implicit'.",
    "An existing-lexicon type's cardinality is snapshotted here with the projection, from the consulted lexicon's record-key scheme (finding 15, 2026-07-27) — T7 never runs for these types; the lexicon owns the shape, so the wizard reads the fact rather than asking.",
    "external-media contentNode (DQ-17) is the static/fixed-literal embed only; saved/data-bound media is a normal data-bound component (componentType 'open' player, DQ-18).",
    "A local display derivation over a component's own bound data needs no method — served unset (DQ-33's surviving half); server-side/cross-repo derivations are T16's.",
    "A no-data do-ui input realized as its own component takes componentType 'open', accepted as terminal (DQ-20), or 'search' when it is a search box narrowing another component's list, or 'filter' when it narrows one to a value of a choice field (its own input is one value of that field); whether it is its own component at all is T15's call.",
    "The nav componentTypes (menu/forward-back/direct) are set by T10 under the must-match rule (DQ-45), not chosen here.",
    "componentType 'group' (DQ-57) is in the closed set but event-minted only — created by the engine's combine-components user event, never offered on this menu.",
    "A component's own typed inputs (DQ-69 + DQ-70, 2026-09-04) are declared here — `inputs:[{name, type, startsFrom?}]` on any realization but composed content — with the same typing and starting-source checks as a read's; a control's own input may start from the same saved singleton field the display it drives starts from. No later door edits them (a starting source whose singleton is modeled after the control is an honest limit of this landing).",
  ],
};
