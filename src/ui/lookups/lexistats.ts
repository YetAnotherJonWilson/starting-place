/**
 * LexiStats: the whole catalog of lexicons ranked by real network use, fetched once and kept
 * for the session (`builder/ui-spec.md` § 2 item 4). The "browse popular" source and the
 * search's second source. Carried from the old builder's `LexiStats.ts`.
 *
 * Called directly, not proxied: LexiStats answers with `access-control-allow-origin: *`.
 */

import { browserFetch, getJson, isPlainObject, type FetchFn } from "./fetch";

export const LEXISTATS_URL = "https://lexistats.linkedtrust.us/api/v1/lexicon-meta";

export interface LexiStatEntry {
  nsid: string;
  authority?: string;
  domain?: string;
  description?: string;
  category?: string;
  tags?: string[];
  schema_type?: string | null;
  lexicon_url?: string;
  total_events?: number;
  unique_users_7d?: number;
  first_seen?: string;
  last_seen?: string;
  has_schema?: boolean;
  has_example?: boolean;
  spidered?: boolean;
}

export interface LexiconCatalogLookup {
  /** The catalog, fetched on the first call and kept after a success. */
  load(): Promise<LexiStatEntry[]>;
  /** The catalog if it has loaded, else null; never fetches. */
  cached(): LexiStatEntry[] | null;
}

export class LexiStats implements LexiconCatalogLookup {
  private catalog: LexiStatEntry[] | null = null;

  constructor(
    private readonly fetchFn: FetchFn = browserFetch,
    private readonly url: string = LEXISTATS_URL,
  ) {}

  async load(): Promise<LexiStatEntry[]> {
    if (this.catalog) return this.catalog;
    const body = await getJson(this.fetchFn, this.url, "LexiStats API");
    const raw = isPlainObject(body) && Array.isArray(body.lexicons) ? body.lexicons : [];
    this.catalog = raw.filter(
      (entry): entry is LexiStatEntry => isPlainObject(entry) && typeof entry.nsid === "string",
    );
    return this.catalog;
  }

  cached(): LexiStatEntry[] | null {
    return this.catalog;
  }
}

/** Only the record types. */
export function filterRecords(lexicons: LexiStatEntry[]): LexiStatEntry[] {
  return lexicons.filter((l) => l.schema_type === "record");
}

/** Entries whose NSID, description or a tag contains the query, most seven-day users first. */
export function searchCatalog(lexicons: LexiStatEntry[], query: string): LexiStatEntry[] {
  const q = query.toLowerCase();
  return lexicons
    .filter(
      (l) =>
        l.nsid.toLowerCase().includes(q) ||
        (l.description?.toLowerCase().includes(q) ?? false) ||
        (l.tags?.some((t) => t.toLowerCase().includes(q)) ?? false),
    )
    .sort((a, b) => (b.unique_users_7d ?? 0) - (a.unique_users_7d ?? 0));
}

/** One entry by NSID, ignoring case. */
export function findByNsid(lexicons: LexiStatEntry[], nsid: string): LexiStatEntry | undefined {
  const wanted = nsid.toLowerCase();
  return lexicons.find((l) => l.nsid.toLowerCase() === wanted);
}
