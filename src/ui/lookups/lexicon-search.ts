/**
 * One lexicon search served from both sources (`builder/ui-spec.md` § 2 item 4), lifted out
 * of the old data panel's `handleSearch`: Lexicon Garden's suggestions first, then the
 * LexiStats matches Lexicon Garden did not return, duplicates removed, after a short pause
 * in typing. No DOM; the search card calls it.
 */

import type { LexiconGardenLookup, NameSuggestion } from "./lexicon-garden";
import { searchCatalog, type LexiconCatalogLookup, type LexiStatEntry } from "./lexistats";

export const TYPING_PAUSE_MS = 300;

export interface LexiconSearchResults {
  query: string;
  /** Lexicon Garden's suggestions, in its order. */
  garden: NameSuggestion[];
  /** LexiStats matches whose NSID Lexicon Garden did not suggest, most used first. */
  catalogOnly: LexiStatEntry[];
  /** True when Lexicon Garden failed and LexiStats had nothing to add: show the failure. */
  failed: boolean;
  /** Lexicon Garden's failure, as returned, when it failed. */
  reason?: string;
}

export class LexiconSearch {
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** Counts typed queries, so the answer to an older one never replaces a newer one's. */
  private latest = 0;

  constructor(
    private readonly garden: LexiconGardenLookup,
    private readonly catalog: LexiconCatalogLookup,
    private readonly pauseMs: number = TYPING_PAUSE_MS,
  ) {}

  /** Search now. The catalog is searched only if it has already loaded, as in the old panel. */
  async search(query: string): Promise<LexiconSearchResults> {
    let garden: NameSuggestion[] = [];
    let gardenFailed = false;
    let reason: string | undefined;
    try {
      garden = await this.garden.suggest(query);
    } catch (error) {
      gardenFailed = true;
      reason = error instanceof Error ? error.message : String(error);
    }
    const loaded = this.catalog.cached();
    const matches = loaded ? searchCatalog(loaded, query) : [];
    const seen = new Set(garden.map((s) => s.nsid.toLowerCase()));
    const catalogOnly = matches.filter((l) => !seen.has(l.nsid.toLowerCase()));
    const failed = gardenFailed && catalogOnly.length === 0;
    return { query, garden, catalogOnly, failed, ...(failed && reason !== undefined ? { reason } : {}) };
  }

  /**
   * Called on each keystroke with the field's text. An empty query answers at once with no
   * results; otherwise the search runs after the pause, and only the latest query's results
   * reach `onResults`.
   */
  typed(text: string, onResults: (results: LexiconSearchResults) => void): void {
    this.cancel();
    const query = text.trim();
    const ticket = this.latest;
    if (!query) {
      onResults({ query, garden: [], catalogOnly: [], failed: false });
      return;
    }
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.search(query).then((results) => {
        if (ticket === this.latest) onResults(results);
      });
    }, this.pauseMs);
  }

  /** Drop the pending search and any answer still on its way. */
  cancel(): void {
    this.latest += 1;
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }
}
