/**
 * The control kinds T12's Inlay choice needs (`builder/ui-spec.md` § 1 item 15 and § 2 item 4;
 * scenario B of `mockups/ui-09-question-cards.html`, in appspec-design).
 *
 * The Inlay list follows the search control's pattern, with its own source and its own kind
 * (its words and its one list differ from the lexicon search's two tabs): one list filtered as the person
 * types, the components whose declared "accepts" names the data type's published name first,
 * the rest behind a "show incompatible" toggle. The run gives every word; the UI's module
 * calls the lookup (the engine never calls the network, ui-spec § 3 item 6) and gives the
 * chosen component, its definition read, as a `FoundInlayComponent`.
 *
 * The chips control is the slots card's: an ordered pick of the app's components.
 */

import type { InlayDefinition } from "./support";

/** Every word the Inlay list shows. `{nsid}`, `{author}`, `{n}` and `{authors}` are filled by the UI. */
export interface InlaySearchWords {
  /** The label of the filter box. */
  filterLabel: string;
  /** Shown while the components are being fetched. */
  loading: string;
  /** The header over the compatible components: "Made to show {nsid}". */
  compatibleHeader: string;
  /** Shown in place of the compatible list when there is none. */
  noCompatible: string;
  /** The header over the others, once the toggle shows them. */
  incompatibleHeader: string;
  /** The toggle. */
  showIncompatible: string;
  /** Shown when the filter leaves nothing. */
  noResults: string;
  /** The label of the result list, for a screen reader. */
  resultsLabel: string;
  /** A component's line: "by {author}". */
  by: string;
  /** How many slots: none, one, "{n} slots". */
  slots: { none: string; one: string; many: string };
  /** Every author failed: shown in the card with Retry (§ 1 item 13). */
  failed: { heading: string; sentence: string };
  /** Some authors failed: "Couldn't reach {authors}; their components are not listed." */
  someFailed: string;
  retry: string;
}

/** The Inlay list (`source: "inlay-components"`); the chosen component is given at `key`. */
export interface InlaySearchControl {
  kind: "inlay-search";
  key: string;
  source: "inlay-components";
  /** The bound data type's published name, which a compatible component's "accepts" names; null when it has none. */
  publishedNsid: string | null;
  words: InlaySearchWords;
}

/** An Inlay component chosen in the list, with its definition read. */
export interface FoundInlayComponent {
  /** The component record's AT-URI. */
  uri: string;
  /** The name it implements, the record key. */
  nsid: string;
  /** Its author's handle. */
  author: string;
  description?: string;
  /** Whether its declared "accepts" names the bound type's published name. */
  compatible: boolean;
  definition: InlayDefinition;
}

/** One item a chips control offers. */
export interface ChipItem {
  id: string;
  label: string;
}

/**
 * An ordered pick of items, drawn as chips (scenario B's slots card): the picked ones in
 * their order, each with a remove button, then a button per item still to pick. Gives
 * `{ [key]: string[] }`, the ids in the order picked, once it holds `min`; it holds at most
 * `max`.
 */
export interface ChipsControl {
  kind: "chips";
  key: string;
  label: string;
  items: ChipItem[];
  min: number;
  max?: number;
  /** The buttons' names: "Add “{label}”", "Remove “{label}”". */
  add: string;
  remove: string;
}
