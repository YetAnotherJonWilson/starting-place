/**
 * Lexicon Garden: name suggestions as a person types, and the full schema of one type for
 * the search card's preview (`builder/ui-spec.md` § 2 item 4, § 1 item 15). Carried from the
 * old builder's `LexiconDiscovery.ts`.
 *
 * Reached through `/lexicon-garden`, which the dev server proxies to https://lexicon.garden
 * (see `vite.config.ts`); the deployed worker's matching route is a later task.
 */

import { browserFetch, getJson, isPlainObject, type FetchFn } from "./fetch";

export const LEXICON_GARDEN_BASE = "/lexicon-garden";

/** One name suggestion. `lexiconType` is the main definition's kind: record, query, ... */
export interface NameSuggestion {
  nsid: string;
  lexiconType?: string;
  did?: string;
  uri?: string;
}

/** A lexicon document, typed only as far as the wizard reads it. */
export interface LexiconDoc {
  lexicon?: number;
  id: string;
  description?: string;
  defs: Record<string, LexiconDef>;
}

export interface LexiconDef {
  type: string;
  description?: string;
  /** A record's key scheme: `tid`, `any`, `nsid`, or `literal:<value>`. */
  key?: string;
  record?: LexiconObject;
  [other: string]: unknown;
}

export interface LexiconObject {
  type: "object";
  required?: string[];
  properties?: Record<string, Record<string, unknown>>;
  [other: string]: unknown;
}

export interface ResolvedLexicon {
  cid: string;
  uri: string;
  schema: LexiconDoc;
}

export interface LexiconGardenLookup {
  suggest(query: string): Promise<NameSuggestion[]>;
  resolve(nsid: string): Promise<ResolvedLexicon>;
}

export class LexiconGarden implements LexiconGardenLookup {
  constructor(
    private readonly fetchFn: FetchFn = browserFetch,
    private readonly base: string = LEXICON_GARDEN_BASE,
  ) {}

  async suggest(query: string): Promise<NameSuggestion[]> {
    const url = `${this.base}/xrpc/garden.lexicon.suggest?q=${encodeURIComponent(query)}`;
    const body = await getJson(this.fetchFn, url, "Search");
    const raw = isPlainObject(body) && Array.isArray(body.suggestions) ? body.suggestions : [];
    const suggestions: NameSuggestion[] = [];
    for (const entry of raw) {
      if (!isPlainObject(entry) || typeof entry.nsid !== "string") continue;
      const suggestion: NameSuggestion = { nsid: entry.nsid };
      if (typeof entry.lexiconType === "string") suggestion.lexiconType = entry.lexiconType;
      if (typeof entry.did === "string") suggestion.did = entry.did;
      if (typeof entry.uri === "string") suggestion.uri = entry.uri;
      suggestions.push(suggestion);
    }
    return suggestions;
  }

  async resolve(nsid: string): Promise<ResolvedLexicon> {
    const url = `${this.base}/xrpc/com.atproto.lexicon.resolveLexicon?nsid=${encodeURIComponent(nsid)}`;
    const body = await getJson(this.fetchFn, url, "Resolution");
    if (!isPlainObject(body) || !isPlainObject(body.schema) || !isPlainObject(body.schema.defs)) {
      throw new Error(`Resolution failed: no schema for ${nsid}`);
    }
    return {
      cid: typeof body.cid === "string" ? body.cid : "",
      uri: typeof body.uri === "string" ? body.uri : "",
      schema: body.schema as unknown as LexiconDoc,
    };
  }
}
