/**
 * Inlay components: reads `at.inlay.component` records from a fixed list of known authors
 * (`builder/ui-spec.md` § 2 item 4; Inlay has no query service, roadmap C5). Carried from
 * the old builder's `src/inlay/discovery.ts`.
 *
 * Per author: find the author's server through the PLC directory, list the component records
 * there page by page, and parse each one. Components whose body is external code are dropped.
 */

import { browserFetch, getJson, isPlainObject, type FetchFn } from "./fetch";

export interface InlayAuthor {
  handle: string;
  did: string;
}

export type InlayBodyType = "template" | "external" | "primitive" | "unknown";

export interface InlayComponentEntry {
  /** The component record's AT-URI. */
  uri: string;
  /** The NSID this component implements: the record key. */
  nsid: string;
  author: InlayAuthor;
  description?: string;
  bodyType: InlayBodyType;
  /** Record collections the component accepts (`view.accepts` viewRecord entries). */
  acceptsCollections: string[];
  /** Primitive types the component accepts (`view.accepts` viewPrimitive entries). */
  acceptsPrimitives: string[];
  /** The prop that receives the viewed data. */
  viewProp?: string;
  /** The record's value as fetched: the component's definition. */
  raw: Record<string, unknown>;
}

export interface InlayDiscoveryFailure {
  author: InlayAuthor;
  error: string;
}

export interface InlayDiscoveryResult {
  components: InlayComponentEntry[];
  failures: InlayDiscoveryFailure[];
}

export interface InlayComponentsLookup {
  /** Every known author's components, fetched on the first call and kept after it. */
  list(): Promise<InlayDiscoveryResult>;
}

export const KNOWN_INLAY_AUTHORS: readonly InlayAuthor[] = [
  { handle: "danabra.mov", did: "did:plc:fpruhuo22xkm5o7ttr2ktxdo" },
  { handle: "dansshadow.bsky.social", did: "did:plc:rm4mmytequowusm6smpw53ez" },
];

const COLLECTION = "at.inlay.component";
export const PLC_DIRECTORY = "https://plc.directory";
const PAGE_SIZE = 100;
const MAX_PAGES = 20;

interface ListedRecord {
  uri: string;
  value: unknown;
}

export class InlayComponents implements InlayComponentsLookup {
  private readonly servers = new Map<string, string>();
  private result: InlayDiscoveryResult | null = null;

  constructor(
    private readonly fetchFn: FetchFn = browserFetch,
    private readonly authors: readonly InlayAuthor[] = KNOWN_INLAY_AUTHORS,
  ) {}

  async list(): Promise<InlayDiscoveryResult> {
    if (this.result) return this.result;
    const components: InlayComponentEntry[] = [];
    const failures: InlayDiscoveryFailure[] = [];
    await Promise.all(
      this.authors.map(async (author) => {
        try {
          const server = await this.serverOf(author.did);
          for (const record of await this.listRecords(server, author.did)) {
            const parsed = parseInlayComponentRecord(record, author);
            if (parsed && parsed.bodyType !== "external") components.push(parsed);
          }
        } catch (err) {
          failures.push({ author, error: err instanceof Error ? err.message : String(err) });
        }
      }),
    );
    this.result = { components, failures };
    return this.result;
  }

  /** The author's server, from the DID document's `#atproto_pds` service; kept per DID. */
  async serverOf(did: string): Promise<string> {
    const known = this.servers.get(did);
    if (known) return known;
    const doc = await getJson(this.fetchFn, `${PLC_DIRECTORY}/${encodeURIComponent(did)}`, `PLC directory lookup for ${did}`);
    const services = isPlainObject(doc) && Array.isArray(doc.service) ? doc.service : [];
    const pds = services.find(
      (s): s is Record<string, unknown> =>
        isPlainObject(s) && s.id === "#atproto_pds" && s.type === "AtprotoPersonalDataServer",
    );
    if (!pds || typeof pds.serviceEndpoint !== "string") {
      throw new Error(`PLC document for ${did} has no #atproto_pds service`);
    }
    const endpoint = pds.serviceEndpoint.replace(/\/$/, "");
    this.servers.set(did, endpoint);
    return endpoint;
  }

  private async listRecords(server: string, did: string): Promise<ListedRecord[]> {
    const all: ListedRecord[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < MAX_PAGES; page++) {
      const url = new URL(`${server}/xrpc/com.atproto.repo.listRecords`);
      url.searchParams.set("repo", did);
      url.searchParams.set("collection", COLLECTION);
      url.searchParams.set("limit", String(PAGE_SIZE));
      if (cursor) url.searchParams.set("cursor", cursor);
      const body = await getJson(this.fetchFn, url.toString(), `listRecords on ${server}`);
      const records = isPlainObject(body) && Array.isArray(body.records) ? body.records : [];
      for (const r of records) {
        if (isPlainObject(r) && typeof r.uri === "string") all.push({ uri: r.uri, value: r.value });
      }
      const next = isPlainObject(body) && typeof body.cursor === "string" ? body.cursor : undefined;
      if (!next || records.length === 0) break;
      cursor = next;
    }
    return all;
  }
}

/** One listed record as a component, or null when it is too malformed to describe. */
export function parseInlayComponentRecord(record: ListedRecord, author: InlayAuthor): InlayComponentEntry | null {
  if (!record.uri || !isPlainObject(record.value)) return null;
  const value = record.value;
  const nsid = recordKey(record.uri);
  if (!nsid) return null;

  const view = isPlainObject(value.view) ? value.view : undefined;
  const accepts: unknown[] = Array.isArray(view?.accepts) ? view.accepts : [];
  const acceptsCollections: string[] = [];
  const acceptsPrimitives: string[] = [];
  for (const entry of accepts) {
    if (!isPlainObject(entry)) continue;
    if (entry.$type === "at.inlay.component#viewRecord" && typeof entry.collection === "string") {
      acceptsCollections.push(entry.collection);
    } else if (entry.$type === "at.inlay.component#viewPrimitive" && typeof entry.type === "string") {
      acceptsPrimitives.push(entry.type);
    }
  }

  const parsed: InlayComponentEntry = {
    uri: record.uri,
    nsid,
    author,
    bodyType: bodyTypeOf(value.body),
    acceptsCollections,
    acceptsPrimitives,
    raw: value,
  };
  if (typeof value.description === "string") parsed.description = value.description;
  if (typeof view?.prop === "string") parsed.viewProp = view.prop;
  return parsed;
}

function recordKey(atUri: string): string | null {
  if (!atUri.startsWith("at://")) return null;
  const parts = atUri.slice("at://".length).split("/");
  if (parts.length < 3) return null;
  return parts.slice(2).join("/");
}

function bodyTypeOf(body: unknown): InlayBodyType {
  if (body === undefined || body === null) return "primitive";
  if (!isPlainObject(body)) return "unknown";
  if (body.$type === "at.inlay.component#bodyTemplate") return "template";
  if (body.$type === "at.inlay.component#bodyExternal") return "external";
  return "unknown";
}
