/**
 * For the unit tests: a saved record of the engine's, and a fake Agent standing for a PDS
 * (only the five repo calls the record service makes), throwing the errors @atproto/xrpc throws.
 */
import { XRPCError, type Agent } from "@atproto/api";
import { Engine } from "../engine/engine";
import { saveRecord, type SavedRecord } from "../engine/record";

export function aRecord(): SavedRecord {
  return saveRecord(Engine.start());
}

interface PdsRecord { cid: string; value: Record<string, unknown> }

export interface FakePds {
  agent: Agent;
  records: Map<string, PdsRecord>;
  calls: { name: string; params: Record<string, unknown> }[];
  /** The next call of this name throws this. */
  failNext: Map<string, unknown>;
  pageSize: number;
}

export function fakePds(): FakePds {
  const records = new Map<string, PdsRecord>();
  const calls: FakePds["calls"] = [];
  const failNext = new Map<string, unknown>();
  let n = 0;
  const pds: FakePds = { agent: undefined as unknown as Agent, records, calls, failNext, pageSize: 100 };
  const call = async <T>(name: string, params: Record<string, unknown>, body: () => T): Promise<{ data: T }> => {
    calls.push({ name, params });
    const failure = failNext.get(name);
    if (failure !== undefined) {
      failNext.delete(name);
      throw failure;
    }
    return { data: body() };
  };
  const uri = (key: string) => `at://did:plc:me/${"place.starting.appDesign"}/${key}`;
  const repo = {
    listRecords: (p: { cursor?: string; limit: number }) =>
      call("listRecords", p, () => {
        const all = [...records.entries()];
        const start = p.cursor ? Number(p.cursor) : 0;
        const page = all.slice(start, start + Math.min(p.limit, pds.pageSize));
        const next = start + page.length;
        return {
          records: page.map(([key, r]) => ({ uri: uri(key), cid: r.cid, value: r.value })),
          ...(next < all.length ? { cursor: String(next) } : {}),
        };
      }),
    getRecord: (p: { rkey: string }) =>
      call("getRecord", p, () => {
        const r = records.get(p.rkey);
        if (!r) throw new XRPCError(400, "RecordNotFound", `Could not locate record: ${uri(p.rkey)}`);
        return { uri: uri(p.rkey), cid: r.cid, value: r.value };
      }),
    createRecord: (p: { record: Record<string, unknown> }) =>
      call("createRecord", p, () => {
        const key = `key${++n}`;
        const cid = `cid${++n}`;
        records.set(key, { cid, value: p.record });
        return { uri: uri(key), cid };
      }),
    putRecord: (p: { rkey: string; record: Record<string, unknown>; swapRecord?: string }) =>
      call("putRecord", p, () => {
        const before = records.get(p.rkey);
        if (p.swapRecord !== undefined && before?.cid !== p.swapRecord) {
          throw new XRPCError(400, "InvalidSwap", "Record was at another cid");
        }
        const cid = `cid${++n}`;
        records.set(p.rkey, { cid, value: p.record });
        return { uri: uri(p.rkey), cid };
      }),
    deleteRecord: (p: { rkey: string }) =>
      call("deleteRecord", p, () => {
        records.delete(p.rkey);
        return {};
      }),
  };
  pds.agent = { com: { atproto: { repo } } } as unknown as Agent;
  return pds;
}

/** The error @atproto/xrpc throws when fetch itself fails. */
export const networkError = (): unknown => XRPCError.from(new TypeError("Failed to fetch"));
