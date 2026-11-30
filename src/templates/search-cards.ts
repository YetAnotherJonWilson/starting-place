/**
 * Two control kinds for a card whose content comes from the network or from what an earlier
 * card fetched (`builder/ui-spec.md` § 1 item 15, the search with preview; scenario C of
 * `mockups/ui-09-question-cards.html`, in appspec-design).
 *
 * The engine never calls the network (ui-spec § 3 item 6). A `search` control is described
 * by the run (its words, which source, what it gives back); the UI's module for it calls the
 * lookup, draws the results, and gives the chosen result as the card's answer, so the run
 * meets it in `sofar` like any other card answer. A `table` control only shows rows the run
 * hands it; it gives nothing.
 */

import type { Field } from "../types/appspec";

/**
 * Every word a search control shows. `{n}`, `{users}` and `{events}` are filled by the UI
 * with numbers it has fetched.
 */
export interface SearchWords {
  /** The two tabs. */
  searchTab: string;
  browseTab: string;
  /** The label of the query box. */
  queryLabel: string;
  /** Shown while a search is running. */
  searching: string;
  /** Shown when a search found nothing. */
  noResults: string;
  /** A result's numbers: "{users} users (7d) · {events} events". */
  stats: string;
  /** The label of the result list, for a screen reader. */
  resultsLabel: string;
  /** Browse popular: the category choice, its "all", the sort and its choices, Show more. */
  categoriesLabel: string;
  allCategories: string;
  sortLabel: string;
  sorts: { users: string; events: string; name: string };
  /** "Show more ({n} remaining)". */
  more: string;
  /** Typing an address directly. */
  directLabel: string;
  directPlaceholder: string;
  directButton: string;
  /** Shown while a chosen result's fields are being fetched. */
  fetching: string;
  /** The address names something that is not a kind of saved record. */
  notRecord: string;
  /** A failure, shown in the card in place of the results with a Retry button (§ 1 item 13). */
  searchFailed: { heading: string; sentence: string };
  browseFailed: { heading: string; sentence: string };
  fetchFailed: { heading: string; sentence: string };
  retry: string;
}

/**
 * A search over the network's published data types. `source` names the lookup the UI calls;
 * the chosen result, with its fields fetched, is given at `key` as a `FoundType`.
 */
export interface SearchControl {
  kind: "search";
  key: string;
  source: "published-types";
  words: SearchWords;
}

/** A field of a published type, as the preview lists it. */
export interface FoundField {
  name: string;
  required: boolean;
  /** The wizard's field kind, when one holds it (`lexiconRecordFields`). */
  type?: Field["type"];
  /** Set for a picture or a file. */
  accept?: string[];
  /** The lexicon's own type name, when no wizard field kind holds it. */
  lexiconType?: string;
}

/** A published data type chosen in a search, with its fields fetched for the preview. */
export interface FoundType {
  nsid: string;
  description?: string;
  category?: string;
  usersWeek?: number;
  events?: number;
  /** Read from the record key: one record per person, or many. */
  cardinality: "collection" | "singleton";
  fields: FoundField[];
}

/** A table the run fills: a heading box over it (the chosen result), then the rows. */
export interface TableControl {
  kind: "table";
  label: string;
  heading?: { text: string; tag?: string; line?: string };
  columns: string[];
  rows: string[][];
}
