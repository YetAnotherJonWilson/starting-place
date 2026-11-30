import { XRPCError } from "@atproto/api";
import { describe, expect, it } from "vitest";
import { COLLECTION, MAX_RECORD_BYTES, RepoFailure, WORDS, createRepo, recordBytes, recordValue } from "./repo";
import { RECORD_VERSION } from "../engine/record";
import { aRecord, fakePds, networkError } from "./test-support";

const DID = "did:plc:me";
let clock = 0;
const now = () => new Date(Date.UTC(2026, 10, 29, 0, 0, clock++)).toISOString();

function setup() {
  const pds = fakePds();
  return { pds, repo: createRepo(pds.agent, DID, now) };
}

/** A record made bigger than one record holds. */
function huge() {
  const r = aRecord();
  r.document.answers.push({ id: "big", text: "x".repeat(MAX_RECORD_BYTES) } as never);
  return r;
}

describe("the repo record service", () => {
  it("creates under the record type with the server's key, the record and both dates", async () => {
    const { pds, repo } = setup();
    const made = await repo.create(aRecord());
    expect(made.key).toMatch(/^key/);
    const call = pds.calls[0]!;
    expect(call.name).toBe("createRecord");
    expect(call.params).toMatchObject({ repo: DID, collection: COLLECTION });
    expect(COLLECTION).toBe("place.starting.appDesign");
    const value = pds.records.get(made.key)!.value;
    expect(value).toMatchObject({ $type: COLLECTION, version: RECORD_VERSION });
    expect(value.document).toBeDefined();
    expect(value.bookkeeping).toBeDefined();
    expect(value.createdAt).toBe(value.updatedAt);
  });

  it("gets a record back as the saved record with its cid and dates", async () => {
    const { repo } = setup();
    const record = aRecord();
    const made = await repo.create(record);
    const got = await repo.get(made.key);
    expect(got).toMatchObject({ key: made.key, cid: made.cid, record });
    expect(got).not.toHaveProperty("record.$type");
  });

  it("gives \"missing\" for a record that is not there", async () => {
    const { repo } = setup();
    expect(await repo.get("nope")).toBe("missing");
  });

  it("gives an unreadable record's reason as a plain sentence", async () => {
    const { pds, repo } = setup();
    pds.records.set("bad", { cid: "c", value: { $type: COLLECTION, version: 1 } });
    pds.records.set("newer", { cid: "c", value: { ...aRecord(), version: 99 } });
    expect(await repo.get("bad")).toEqual({ unreadable: "This saved app has no document.", raw: { $type: COLLECTION, version: 1 } });
    expect(await repo.get("newer")).toEqual({
      unreadable: "This app was saved by a newer version of the builder, which this one cannot open.",
      raw: { ...aRecord(), version: 99 },
    });
  });

  it("throws a network failure on get when the server cannot be reached", async () => {
    const { pds, repo } = setup();
    pds.failNext.set("getRecord", networkError());
    await expect(repo.get("k")).rejects.toEqual(new RepoFailure("network", WORDS.network));
  });

  it("puts with swapRecord and keeps createdAt", async () => {
    const { pds, repo } = setup();
    const made = await repo.create(aRecord());
    const first = pds.records.get(made.key)!.value;
    const result = await repo.put(made.key, aRecord(), made.cid);
    expect(result).toEqual({ ok: true, cid: pds.records.get(made.key)!.cid });
    expect(pds.calls.at(-1)!.params).toMatchObject({ rkey: made.key, swapRecord: made.cid, collection: COLLECTION });
    const after = pds.records.get(made.key)!.value;
    expect(after.createdAt).toBe(first.createdAt);
    expect(after.updatedAt).not.toBe(first.updatedAt);
  });

  it("keeps createdAt for a record it got or listed", async () => {
    const { pds, repo } = setup();
    pds.records.set("old", { cid: "c1", value: recordValue(aRecord(), "2020-01-01T00:00:00.000Z", "2020-01-01T00:00:00.000Z") });
    await repo.get("old");
    await repo.put("old", aRecord(), "c1");
    expect(pds.records.get("old")!.value.createdAt).toBe("2020-01-01T00:00:00.000Z");
  });

  it("puts without swapRecord when no cid is given", async () => {
    const { pds, repo } = setup();
    const made = await repo.create(aRecord());
    expect(await repo.put(made.key, aRecord())).toMatchObject({ ok: true });
    expect(pds.calls.at(-1)!.params).not.toHaveProperty("swapRecord");
  });

  it("gives changed-elsewhere when the swap fails", async () => {
    const { repo } = setup();
    const made = await repo.create(aRecord());
    expect(await repo.put(made.key, aRecord(), "stale")).toEqual({
      ok: false,
      why: "changed-elsewhere",
      reason: WORDS.changedElsewhere,
    });
  });

  it("gives network when fetch fails and refused with the server's reason otherwise", async () => {
    const { pds, repo } = setup();
    const made = await repo.create(aRecord());
    pds.failNext.set("putRecord", networkError());
    expect(await repo.put(made.key, aRecord(), made.cid)).toEqual({ ok: false, why: "network", reason: WORDS.network });
    pds.failNext.set("putRecord", new XRPCError(401, "AuthRequired", "Token has expired"));
    expect(await repo.put(made.key, aRecord(), made.cid)).toEqual({ ok: false, why: "refused", reason: "Token has expired" });
  });

  it("refuses a record over 500 KB before any request, with the size", async () => {
    const { pds, repo } = setup();
    const made = await repo.create(aRecord());
    const calls = pds.calls.length;
    const big = huge();
    const kb = Math.ceil(recordBytes(recordValue(big, now(), now())) / 1000);
    expect(await repo.put(made.key, big, made.cid)).toEqual({
      ok: false,
      why: "too-large",
      reason: `This app is ${kb} KB; one record holds at most 500 KB.`,
    });
    await expect(repo.create(big)).rejects.toMatchObject({ why: "too-large" });
    expect(pds.calls.length).toBe(calls);
  });

  it("lists every page, newest first, with unreadable ones said why", async () => {
    const { pds, repo } = setup();
    pds.pageSize = 2;
    for (const [key, at] of [["a", "2026-01-01"], ["b", "2026-03-01"], ["c", "2026-02-01"], ["d", "2026-04-01"]] as const) {
      pds.records.set(key, { cid: `c-${key}`, value: recordValue(aRecord(), at, at) });
    }
    pds.records.set("bad", { cid: "c-bad", value: { version: 1, updatedAt: "2026-05-01" } });
    const list = await repo.list();
    expect(list.map((a) => a.key)).toEqual(["bad", "d", "b", "c", "a"]);
    expect(list[0]).toEqual({ key: "bad", cid: "c-bad", updatedAt: "2026-05-01", unreadable: "This saved app has no document.", raw: { version: 1, updatedAt: "2026-05-01" } });
    expect(list[1]!.record).toBeDefined();
    expect(pds.calls.filter((c) => c.name === "listRecords")).toHaveLength(3);
  });

  it("deletes", async () => {
    const { pds, repo } = setup();
    const made = await repo.create(aRecord());
    await repo.delete(made.key);
    expect(pds.records.has(made.key)).toBe(false);
  });
});
