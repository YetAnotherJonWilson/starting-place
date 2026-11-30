/**
 * A question's run of cards (`builder/ui-spec.md` § 1 item 15, in appspec-design;
 * `notes/experiment-log.md` entry 2 there): a question is asked as a run of small cards, one
 * step per card, and the engine takes the whole answer once.
 *
 * A template that has cards gives its question a `run`: a pure step function over the
 * answers given so far on this question's cards. It returns the next card to draw, or the
 * finished answer to hand to the engine. A run may finish before any card (a silent
 * question). Every word on a card comes from the template; the UI types none of them.
 *
 * This file holds the shapes every run and every drawer of cards share: the card, its
 * place, and the closed set of control kinds. A new kind of control is added here, to
 * `Control`, and its drawing is registered in the UI's one table of control kinds
 * (`src/ui/controls/index.ts`), which the type check keeps complete. Each template's run
 * lives in the template's own file.
 */

import type { Asking, Choice, SessionState, WorkingAppSpec } from "./support";

// ---------------------------------------------------------------------------
// Values
// ---------------------------------------------------------------------------

/** A plain JSON value: what a control gives and what a card's answer holds. */
export type CardValue = string | number | boolean | null | CardValue[] | { [key: string]: CardValue };

/**
 * What one card's controls give, keyed by each control's `key`. A way out chosen on the
 * card gives its own value in place of the others'.
 */
export type CardAnswer = Record<string, CardValue>;

// ---------------------------------------------------------------------------
// The card
// ---------------------------------------------------------------------------

/** The regions of the workspace a card can sit beside (`builder/ui-spec.md` § 1 item 4). */
export type Region = "answers" | "requirements" | "data" | "components" | "views";

/**
 * Where a card sits (§ 1 item 15): centered for the questions before any item; otherwise
 * beside the region it changes, next to one item of it when `item` names one (an answer's
 * or a requirement's id).
 */
export type Place = { centered: true } | { beside: Region; item?: string };

/** Words quoted above a card's controls: a lead ("your answer:") and the quoted text. */
export interface Quote {
  lead: string;
  text: string;
}

/** One card of a run, as the UI draws it. */
export interface Card {
  /** Names the step within its run, for tests and for keeping a card's answer on Back. */
  step: string;
  /** The card's title, on the left of its top line. */
  title: string;
  /** The words on the right of the top line: a counter ("1 of 2") or the step's name. */
  counter?: string;
  /** The question. */
  prompt: string;
  /** The explanation under the question. */
  explanation?: string;
  /** The person's own words, quoted above the controls. */
  quote?: Quote;
  controls: Control[];
  /** The label of the card's button. */
  button: string;
  place: Place;
  /** Drawn wide, for a step that needs a grid, a search or a table (scenarios B and C). */
  wide?: true;
  /** Drawn with no Skip for now: T1's name-and-kind card (§ 1 item 15, scenario F). */
  noSkip?: true;
}

// ---------------------------------------------------------------------------
// The control kinds
// ---------------------------------------------------------------------------

/** One row of a choice list. */
export interface ChoiceOption {
  label: string;
  secondLine?: string;
  /** What picking the row gives at the control's key. */
  value: CardValue;
  /** Drawn dashed: a way out beside the options (neither, both, nothing else). */
  wayOut?: true;
  /** Greyed and not choosable; `secondLine` says why ("already attached"). */
  disabled?: true;
  /**
   * Shown under the list once this row is picked, and not gating (§ 1 item 15, "a disclosure
   * after an answer": the enum removal value, the collaboration consequence).
   */
  disclosure?: string;
}

/** A run of rows under one header; the first section may have none. */
export interface ChoiceSection {
  header?: string;
  options: ChoiceOption[];
}

/** A choice from a short list: one pick, from rows in sections. */
export interface ChoiceControl {
  kind: "choice";
  key: string;
  /** A label over the list, when the card has more than one part (T1's "Kind"). */
  label?: string;
  sections: ChoiceSection[];
}

/** One line of text, with its label. */
export interface LineControl {
  kind: "line";
  key: string;
  label: string;
  /** False when the line may be left empty; an empty optional line gives nothing. */
  required: boolean;
  prefill?: string;
  /**
   * The sentence shown under the line while what is typed cannot be taken (a name already
   * in use, a name the wizard keeps), or `undefined` when it can; the card cannot go on
   * while there is one (§ 1 item 15, § 2 item 5).
   */
  refuse?: (typed: string) => string | undefined;
}

/** A box for a sentence or more, named by `label` (often the question itself). */
export interface BoxControl {
  kind: "box";
  key: string;
  label: string;
  prefill?: string;
}

/**
 * A way out drawn on its own, dashed, beside a card's other controls (T2's "That's
 * everything"). Chosen, it gives `value` as the card's whole answer.
 */
export interface WayOutControl {
  kind: "way-out";
  label: string;
  secondLine?: string;
  value: CardAnswer;
}

/** One field of a repeating entry's add row. */
export type EntryField =
  | { kind: "box"; key: string; label: string; prefill: string }
  /** One line of text, starting empty (an enum value, an authority, a sub-field's name). */
  | { kind: "line"; key: string; label: string }
  | {
      kind: "select";
      key: string;
      label: string;
      options: { value: string; label: string }[];
      /** Words shown before anything is picked; with them the field starts empty. */
      placeholder?: string;
      /** The value the field starts on for the first item, and for every later one. */
      start?: { first: string; later: string };
    };

/** One add row of a repeating entry: its fields and its Add button. */
export interface EntryRow {
  /** Given on each item this row adds, as the item's `entry`. */
  id: string;
  header: string;
  fields: EntryField[];
  addLabel: string;
  /** Shown on the right of each item this row added ("new"). */
  itemNote: string;
  /** A select field's option is offered once: an item already added takes it out of the list. */
  once?: true;
}

/**
 * A repeating entry with "add another": the items so far listed above the add rows, and
 * a way out, dashed, that ends the entry. The way out can be chosen only once the entry
 * holds `min` items, `minOf` of them from the named row.
 */
export interface RepeatControl {
  kind: "repeat";
  key: string;
  listLabel: string;
  rows: EntryRow[];
  done: {
    label: string;
    /** Shown under the way out while it cannot be chosen yet. */
    hint?: string;
    min: number;
    minOf?: { row: string; min: number };
  };
}

/** One item of a pre-filled list (`ItemsControl`). */
export interface ListedItem {
  id: string;
  /** What the item is (a page's name), shown beside its label. */
  name: string;
  /** The item's label, pre-filled; absent when the list has no labels to change. */
  label?: string;
  /** The names of the item's two move buttons ("Move “Home” up"). */
  up: string;
  down: string;
}

/**
 * A pre-filled list to keep as it is or adjust (the proposed menu): each item's label can
 * be changed and each item moved up or down. Gives the items in their order, each
 * `{ id, label? }`.
 */
export interface ItemsControl {
  kind: "items";
  key: string;
  label: string;
  items: ListedItem[];
}

/**
 * A choice drawn as tiles in a grid, with a filter box above them that hides the tiles
 * whose words do not match (scenario B's realization menu). The rows in `after` are drawn
 * below the grid as a choice list's rows, and are part of the same one pick.
 */
export interface TilesControl {
  kind: "tiles";
  key: string;
  /** The filter box's label, shown inside it while it is empty. */
  filterLabel: string;
  /** The header over the grid ("Built in"). */
  header?: string;
  tiles: ChoiceOption[];
  after: ChoiceSection[];
}


/** Shows a form field, or one option of a select, only while another field holds one of `values`. */
export interface ShownWhen {
  key: string;
  values: string[];
}

/** One option of a form's select. */
export interface FormOption {
  value: string;
  label: string;
  shownWhen?: ShownWhen;
}

/** One field of a small typed-value form: a select, or one line of text. */
export type FormField =
  | { kind: "select"; key: string; label: string; options: FormOption[] }
  | { kind: "text"; key: string; label: string; required: boolean; shownWhen?: ShownWhen };

/**
 * A small typed-value form (scenario A's inputs and sort steps): a row of selects and lines,
 * whose options may follow another field's pick (a typed input's starting source follows
 * its type). Alone it gives one entry, `{ [key]: FormItem }`, once every shown required
 * field is filled. With `many` it is an "add another" entry: the items so far listed above
 * the row, an Add button, and a way out, dashed, that ends it and gives
 * `{ [key]: FormItem[] }`; the way out can be chosen once the entry holds `min` items,
 * `minOf.min` of them with `minOf.key` holding one of `minOf.values`.
 */
export interface FormControl {
  kind: "form";
  key: string;
  fields: FormField[];
  many?: {
    listLabel: string;
    header: string;
    addLabel: string;
    done: { label: string; hint?: string; min: number; minOf?: { key: string; values: string[]; min: number } };
  };
}

/** One entry of a form: each shown field's value, by its key. */
export type FormItem = Record<string, string>;

export type { SearchControl, SearchWords, FoundType, FoundField, TableControl } from "./search-cards";
import type { SearchControl, TableControl } from "./search-cards";
export type { InlaySearchControl, InlaySearchWords, FoundInlayComponent, ChipsControl, ChipItem } from "./inlay-cards";
import type { ChipsControl, InlaySearchControl } from "./inlay-cards";

/** The closed set of control kinds a card is built from. */
export type Control =
  | ChoiceControl
  | LineControl
  | BoxControl
  | WayOutControl
  | RepeatControl
  | ItemsControl
  | TilesControl
  | FormControl
  | SearchControl
  | InlaySearchControl
  | TableControl
  | ChipsControl;

/** The value of one item of a repeating entry: its row's id, then each field's value. */
export type RepeatItem = { entry: string } & Record<string, string>;

// ---------------------------------------------------------------------------
// The run
// ---------------------------------------------------------------------------

/** The question's moment, as its run sees it: read-only. */
export interface RunContext {
  doc: WorkingAppSpec;
  session: SessionState;
  target?: string;
  asking: Asking;
}

/** What a run returns: the next card, or the finished answer. */
export type RunStep<A = unknown> = { card: Card } | { done: A };

/** A template's run: the answers given on its earlier cards in, the next step out. */
export type Run<A> = (ctx: RunContext, sofar: readonly CardAnswer[]) => RunStep<A>;

// ---------------------------------------------------------------------------
// Helpers for runs
// ---------------------------------------------------------------------------

/** The text of an answer in the document, or "" when there is none. */
export function answerText(doc: WorkingAppSpec, answerId: string | undefined): string {
  return doc.answers.find((a) => a.id === answerId)?.text ?? "";
}

/** A requirement's first answer's text: the words its wording card quotes. */
export function requirementAnswerText(doc: WorkingAppSpec, requirementId: string | undefined): string {
  const r = doc.requirements.find((req) => req.id === requirementId);
  return answerText(doc, r?.answerIds[0]);
}

/**
 * A choice list's rows for a question's choices that each settle one key: each row gives
 * that key's value, with the choice's own label and second line.
 */
export function rowsFor(choices: readonly Choice[], key: string): ChoiceOption[] {
  return choices.map((c) => ({
    label: c.label,
    ...(c.secondLine !== undefined ? { secondLine: c.secondLine } : {}),
    value: c.value?.[key] as CardValue,
  }));
}
