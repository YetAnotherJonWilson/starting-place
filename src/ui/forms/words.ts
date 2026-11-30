/**
 * The words of changing and deleting items on the map: the ×, the delete confirm, the marks'
 * hover text, the inline forms and the data type's form. Ruled words are quoted from their
 * drawing (`mockups/ui-04-layout-d.html` § 1 item 18, `mockups/ui-30-data-type-form.html`
 * notes item 10, in appspec-design); the words no drawing gives are marked "chosen" and
 * listed in the task's report, in the voice of ui-09 scenarios D to K.
 */
import { article } from "../../engine/names";

import type { MapKind } from "../map/trace-graph";
import type { RequirementType } from "../../types/appspec";

/** The kind of an item in the confirm's question and the ×'s label (ui-04's `KIND`). */
export const KIND_WORDS: Record<MapKind, string> = {
  answer: "answer",
  requirement: "requirement",
  dataType: "data type",
  component: "component",
  view: "view",
};

export const DELETE = {
  /** The ×'s hover text and label (ui-04). */
  title: (kind: MapKind): string => `Delete this ${KIND_WORDS[kind]}`,
  /** The confirm's question (ui-04's `askDelete`). */
  ask: (kind: MapKind, name: string): string => `Delete this ${KIND_WORDS[kind]}, “${name}”?`,
  askWithRequirements: (names: string[]): string =>
    `Delete this answer and its ${names.length} requirement${names.length > 1 ? "s" : ""} (${names.map((n) => `“${n}”`).join(", ")})?`,
  /** The confirm's second line (ui-04; "Marked incomplete:" ruled 2026-11-23). */
  marked: (phrases: string[]): string => `Marked incomplete: ${phrases.join("; ")}. Nothing else is removed.`,
  nothing: "Nothing depends on it.",
  remove: "Remove",
  keep: "Keep",
};

/** The marks' hover text (ui-04's `dangle`): a heading, then the sentence and the fix. */
export const MARK_HEADING = "Incomplete";

/** The inline forms' words. Chosen: no drawing gives the edit forms (experiment-log entry 16). */
export const INLINE = {
  change: "Change",
  rename: "Rename",
  changeLook: "Change its look",
  save: "Save",
  cancel: "Cancel",
  answer: "Answer",
  requirement: "Requirement",
  kind: "Kind",
  name: "Name",
};

/**
 * A requirement's kind in the inline form's dropdown: the pieces card's four words (ui-09
 * scenario I, "the app shows it", "it shows saved information", "the person uses it on the
 * screen"), and, chosen, "the person does it, and it is saved" for the kind the pieces card
 * calls "the person does it".
 */
export const REQUIREMENT_KINDS: { value: RequirementType; label: string }[] = [
  { value: "do-data", label: "the person does it, and it is saved" },
  { value: "read", label: "it shows saved information" },
  { value: "show", label: "the app shows it" },
  { value: "do-ui", label: "the person uses it on the screen" },
];

/** The data type's form (ui-30, notes item 10, ruled 2026-11-23). */
export const TYPE_FORM = {
  top: "Data type",
  close: "Close without saving",
  name: "Name",
  keeps: "A person keeps",
  several: "Several",
  justOne: "Just one",
  fields: "Fields",
  required: "required",
  optional: "optional",
  addField: "+ Add a field",
  fieldName: "field name",
  detailName: "detail name",
  removeField: "Remove this field",
  removeDetail: "Remove this detail",
  removeOne: "Remove this one",
  pointsTo: "points to",
  anotherOne: "another one of these",
  values: "Values",
  addValue: "add a value",
  storedAs: "Stored as",
  uploaded: "Uploaded",
  link: "A link",
  catalogs: "Catalogs",
  addCatalog: "add a catalog",
  anyCatalog: "any catalog",
  eachHas: "Each one has",
  addDetail: "+ Add a detail",
  together: "Working together",
  sameOnes: "The same ones",
  eachOwn: "Each their own",
  notChosen: "not chosen yet",
  filledIn: "filled in by the app",
  publishedAs: "Published as",
  setByDefinition: "Its fields are set by the published definition, so none are changed here.",
  onePerPerson: "one record per person",
  /** Chosen: ui-30 draws only an adopted type kept one per person. */
  severalPerPerson: "several records per person",
  save: "Save",
  cancel: "Cancel",
  delete: "Delete",
  deleteTitle: "Delete this data type",
  saveBlocked: "A name needs changing first",
  saveAnyway: "Save anyway",
  goBack: "Go back",
  /** Chosen: the labels of a field row's kind menu and tick, for screen readers. */
  kindLabel: "Kind",
  /** The row's hint under "Working together" (ui-30). */
  togetherHint: (name: string, value: "system-id" | "per-record" | undefined): string =>
    value === "system-id"
      ? `Two people can update the same ${name}: when one ticks it off or removes it, both see that.`
      : value === "per-record"
        ? `Each person’s ${name} records stay separate.`
        : `If two people each have ${article(name)} ${name}, do they work on the same one?`,
  /** The check at Save (§ 1 item 17). */
  willBeMarked: (many: boolean): string => `${many ? "They" : "It"} will be marked incomplete.`,
};

/** The name sentences of the data type's form (§ 1 item 17, ruled 2026-11-23). */
export const NAME_SENTENCES = {
  typeTaken: (other: string): string => `Another data type is already called “${other}”. Choose a different name.`,
  detailTaken: (other: string): string => `This list already has a detail called “${other}”.`,
  noLetter: "A name needs at least one letter or digit.",
};
