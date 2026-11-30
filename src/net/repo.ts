/**
 * The repo record service (`builder/ui-spec.md` § 2 item 2 and § 3 item 5, appspec-design):
 * the working app is one record of type `place.starting.appDesign` in the person's own
 * repo (`notes/experiment-log.md` entry 31, appspec-design-deploy). The record holds the saved
 * record of `src/engine/record.ts` (version, document, bookkeeping) plus `createdAt` and
 * `updatedAt` for the shelf's "Last saved". The key is the server's. Every save carries the
 * content hash it expects to replace (atproto `swapRecord`); a refusal is "changed elsewhere".
 */

import type { Agent } from "@atproto/api";
import { openRecord, type OpenResult, type SavedRecord } from "../engine/record";

export interface StoredApp { key: string; cid: string; record: SavedRecord; createdAt: string; updatedAt: string }
/** An app on the shelf; one that will not read carries its reason and, as stored, `raw`, for "Download as-is". */
export interface AppSummary { key: string; cid: string; updatedAt: string; record?: SavedRecord; unreadable?: string; raw?: unknown }
/** A record that is there and will not read: the reason, and the record as stored. */
export interface Unreadable { unreadable: string; raw?: unknown }
export type SaveResult =
  | { ok: true; cid: string }
  | { ok: false; why: "changed-elsewhere" | "too-large" | "network" | "refused"; reason: string };
export interface Repo {
  list(): Promise<AppSummary[]>;               // newest first, every page
  get(key: string): Promise<StoredApp | "missing" | Unreadable>;
  create(record: SavedRecord): Promise<{ key: string; cid: string }>;
  put(key: string, record: SavedRecord, swapCid?: string): Promise<SaveResult>;
  delete(key: string): Promise<void>;
}

/** The working app's record type. */
export const COLLECTION = "place.starting.appDesign";

/** One record holds at most this many bytes, serialized (§ 1 item 10: "500 KB"). */
export const MAX_RECORD_BYTES = 500_000;

/** The reasons this service gives in its own words; a refusal's reason is the server's. */
export const WORDS = {
  network: "Can't reach the server.",
  changedElsewhere: "Another session changed this app after this one last saved it.",
  refused: "The server refused to save this app.",
  unreadable: "This saved app cannot be opened.",
  tooLarge: (kb: number) => `This app is ${kb} KB; one record holds at most 500 KB.`,
} as const;

/** A failed request that is not a save: create, get, list and delete throw this. */
export class RepoFailure extends Error {
  constructor(readonly why: "too-large" | "network" | "refused", readonly reason: string) {
    super(reason);
    this.name = "RepoFailure";
  }
}

/** The record as written: the saved record and the two dates, under the record type. */
export function recordValue(record: SavedRecord, createdAt: string, updatedAt: string): Record<string, unknown> {
  return { $type: COLLECTION, ...record, createdAt, updatedAt };
}

/** The serialized size of a value in bytes. */
export function recordBytes(value: unknown): number {
  return new TextEncoder().encode(JSON.stringify(value)).length;
}

/** The too-large refusal for a value, or undefined when it fits. */
export function tooLarge(value: unknown): { why: "too-large"; reason: string } | undefined {
  const bytes = recordBytes(value);
  if (bytes <= MAX_RECORD_BYTES) return undefined;
  return { why: "too-large", reason: WORDS.tooLarge(Math.ceil(bytes / 1000)) };
}

/** A stored value as the engine's record opens it, or the plain sentence saying why it will not. */
export function openStored(value: unknown): { record: SavedRecord } | { unreadable: string } {
  let input = value;
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    const { $type: _t, createdAt: _c, updatedAt: _u, ...rest } = value as Record<string, unknown>;
    input = rest;
  }
  const opened: OpenResult = openRecord(input);
  if (opened.opened) return { record: opened.record };
  return { unreadable: opened.problems[0]?.sentence ?? WORDS.unreadable };
}

const str = (v: unknown): string => (typeof v === "string" ? v : "");
const keyOf = (uri: string): string => uri.split("/").pop() ?? "";

/** What a thrown request error means. */
function classify(e: unknown): { kind: "network" | "not-found" | "swap" | "refused"; reason: string } {
  const err = (typeof e === "object" && e !== null ? e : {}) as { status?: unknown; error?: unknown; message?: unknown };
  const message = typeof err.message === "string" && err.message !== "" ? err.message : WORDS.refused;
  // @atproto/xrpc: status 1 (ResponseType.Unknown) is "unable to get a response from the server".
  if (e instanceof TypeError || err.status === 1) return { kind: "network", reason: WORDS.network };
  if (err.error === "InvalidSwap") return { kind: "swap", reason: WORDS.changedElsewhere };
  if (err.error === "RecordNotFound" || /could not locate record/i.test(message)) {
    return { kind: "not-found", reason: message };
  }
  return { kind: "refused", reason: message };
}

function failure(e: unknown): RepoFailure {
  const c = classify(e);
  return new RepoFailure(c.kind === "network" ? "network" : "refused", c.reason);
}

/** The real repo, over a signed-in Agent and the person's DID. */
export function createRepo(agent: Agent, did: string, now: () => string = () => new Date().toISOString()): Repo {
  const calls = agent.com.atproto.repo;
  // Each record's createdAt as last seen, so a put keeps it without reading first (§ 3 item 5:
  // "one request, no read-before-write").
  const created = new Map<string, string>();

  return {
    async list() {
      const out: AppSummary[] = [];
      let cursor: string | undefined;
      try {
        do {
          const res = await calls.listRecords({ repo: did, collection: COLLECTION, limit: 100, ...(cursor ? { cursor } : {}) });
          for (const r of res.data.records) {
            const key = keyOf(r.uri);
            const value = r.value as Record<string, unknown>;
            if (str(value.createdAt)) created.set(key, str(value.createdAt));
            const opened = openStored(value);
            out.push({ key, cid: r.cid, updatedAt: str(value.updatedAt), ...opened, ...("unreadable" in opened ? { raw: r.value } : {}) });
          }
          cursor = res.data.records.length > 0 ? res.data.cursor : undefined;
        } while (cursor);
      } catch (e) {
        throw failure(e);
      }
      return out.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0));
    },

    async get(key) {
      let data;
      try {
        data = (await calls.getRecord({ repo: did, collection: COLLECTION, rkey: key })).data;
      } catch (e) {
        if (classify(e).kind === "not-found") return "missing";
        throw failure(e);
      }
      const value = data.value as Record<string, unknown>;
      const opened = openStored(value);
      if ("unreadable" in opened) return { ...opened, raw: data.value };
      const createdAt = str(value.createdAt);
      if (createdAt) created.set(key, createdAt);
      return { key, cid: data.cid ?? "", record: opened.record, createdAt, updatedAt: str(value.updatedAt) };
    },

    async create(record) {
      const at = now();
      const value = recordValue(record, at, at);
      const big = tooLarge(value);
      if (big) throw new RepoFailure(big.why, big.reason);
      try {
        const res = await calls.createRecord({ repo: did, collection: COLLECTION, record: value });
        const key = keyOf(res.data.uri);
        created.set(key, at);
        return { key, cid: res.data.cid };
      } catch (e) {
        throw failure(e);
      }
    },

    async put(key, record, swapCid) {
      const at = now();
      const createdAt = created.get(key) ?? at;
      const value = recordValue(record, createdAt, at);
      const big = tooLarge(value);
      if (big) return { ok: false, ...big };
      try {
        const res = await calls.putRecord({
          repo: did,
          collection: COLLECTION,
          rkey: key,
          record: value,
          ...(swapCid !== undefined ? { swapRecord: swapCid } : {}),
        });
        created.set(key, createdAt);
        return { ok: true, cid: res.data.cid };
      } catch (e) {
        const c = classify(e);
        if (c.kind === "swap") return { ok: false, why: "changed-elsewhere", reason: c.reason };
        if (c.kind === "network") return { ok: false, why: "network", reason: c.reason };
        return { ok: false, why: "refused", reason: c.reason };
      }
    },

    async delete(key) {
      try {
        await calls.deleteRecord({ repo: did, collection: COLLECTION, rkey: key });
        created.delete(key);
      } catch (e) {
        throw failure(e);
      }
    },
  };
}
