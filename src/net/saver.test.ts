import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SavedRecord } from "../engine/record";
import { createBrowserStore } from "./browser-store";
import { WORDS, createRepo, type Repo, type SaveResult } from "./repo";
import { BROWSER_UNABLE, Saver, type SaveState } from "./saver";
import { aRecord, fakePds, networkError } from "./test-support";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function setup(options: { key?: string; cid?: string } = {}) {
  const pds = fakePds();
  const repo = createRepo(pds.agent, "did:plc:me");
  let record: SavedRecord = aRecord();
  const events = new EventTarget();
  const saver = new Saver({ target: { kind: "repo", repo, ...options }, current: () => record, events });
  const states: SaveState["mark"][] = [];
  saver.subscribe((s) => states.push(s.mark));
  const puts = () => pds.calls.filter((c) => c.name === "putRecord").length;
  return { pds, repo, saver, states, events, puts, edit: (r: SavedRecord) => (record = r) };
}

describe("the save controller", () => {
  it("first save creates the record, then each later save puts with the cid", async () => {
    const { pds, saver, puts } = setup();
    await saver.firstSave();
    expect(saver.recordKey).toBeDefined();
    expect(saver.state).toEqual({ mark: "saved" });
    expect(pds.calls.map((c) => c.name)).toEqual(["createRecord"]);
    const cid = saver.recordCid;
    await saver.firstSave();
    expect(puts()).toBe(1);
    expect(pds.calls.at(-1)!.params.swapRecord).toBe(cid);
  });

  it("first save puts an app that already has a key", async () => {
    const { pds, saver } = setup({ key: "k1", cid: "c0" });
    pds.records.set("k1", { cid: "c0", value: {} });
    await saver.firstSave();
    expect(pds.calls.map((c) => c.name)).toEqual(["putRecord"]);
    expect(saver.state.mark).toBe("saved");
  });

  it("saves 1500 ms after the last change, one write per burst", async () => {
    const { saver, puts, states } = setup();
    await saver.firstSave();
    states.length = 0;
    saver.changed();
    expect(saver.state.mark).toBe("saving");
    await vi.advanceTimersByTimeAsync(1000);
    saver.changed();
    await vi.advanceTimersByTimeAsync(1000);
    saver.changed();
    await vi.advanceTimersByTimeAsync(1499);
    expect(puts()).toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(puts()).toBe(1);
    expect(saver.state.mark).toBe("saved");
    expect(states).toEqual(["saving", "saved"]);
  });

  it("saves now without waiting, and cancels the waiting save", async () => {
    const { saver, puts } = setup();
    await saver.firstSave();
    saver.changed();
    await saver.saveNow();
    expect(puts()).toBe(1);
    await vi.advanceTimersByTimeAsync(5000);
    expect(puts()).toBe(1);
  });

  it("a change during a save is saved after it, with the new cid", async () => {
    const { pds, saver, puts } = setup();
    await saver.firstSave();
    const first = saver.saveNow();
    void saver.saveNow();
    await first;
    expect(puts()).toBe(2);
    const [a, b] = pds.calls.filter((c) => c.name === "putRecord");
    expect(b!.params.swapRecord).not.toBe(a!.params.swapRecord);
    expect(saver.state.mark).toBe("saved");
  });

  it("is unable to save with the reason, stays so through changes, and Retry saves", async () => {
    const { pds, saver, states } = setup();
    await saver.firstSave();
    pds.failNext.set("putRecord", new (await import("@atproto/api")).XRPCError(500, "InternalServerError", "Disk full"));
    await saver.saveNow();
    expect(saver.state).toEqual({ mark: "unable", why: "refused", reason: "Disk full" });
    expect(saver.needsLeavePrompt()).toBe(true);
    saver.changed();
    expect(saver.state.mark).toBe("unable");
    await saver.retry();
    expect(saver.state.mark).toBe("saved");
    expect(states.filter((s) => s === "unable")).toHaveLength(1);
  });

  it("runs the pending save when the network returns", async () => {
    const { pds, saver, events, puts } = setup();
    await saver.firstSave();
    pds.failNext.set("putRecord", networkError());
    saver.changed();
    await vi.advanceTimersByTimeAsync(1500);
    expect(saver.state).toEqual({ mark: "unable", why: "network", reason: WORDS.network });
    events.dispatchEvent(new Event("online"));
    await vi.runAllTimersAsync();
    expect(puts()).toBe(2);
    expect(saver.state.mark).toBe("saved");
  });

  it("a create that fails is unable to save, and the retry creates", async () => {
    const { pds, saver } = setup();
    pds.failNext.set("createRecord", networkError());
    await saver.firstSave();
    expect(saver.state).toMatchObject({ mark: "unable", why: "network" });
    await saver.retry();
    expect(saver.recordKey).toBeDefined();
    expect(saver.state.mark).toBe("saved");
  });

  it("a record over 500 KB is unable to save with its size", async () => {
    const { saver, edit } = setup();
    await saver.firstSave();
    const big = aRecord();
    big.document.answers.push({ id: "big", text: "x".repeat(600_000) } as never);
    edit(big);
    await saver.saveNow();
    expect(saver.state).toMatchObject({ mark: "unable", why: "too-large" });
    expect((saver.state as { reason: string }).reason).toMatch(/^This app is \d+ KB; one record holds at most 500 KB\.$/);
  });

  it("changed elsewhere: holds changes, Reload takes the repo's copy, Overwrite saves without the cid", async () => {
    const { pds, saver, puts } = setup();
    await saver.firstSave();
    const key = saver.recordKey!;
    pds.records.set(key, { ...pds.records.get(key)!, cid: "other-session" });
    await saver.saveNow();
    expect(saver.state).toEqual({ mark: "changed-elsewhere", reason: WORDS.changedElsewhere });
    expect(saver.needsLeavePrompt()).toBe(true);
    saver.changed();
    await vi.advanceTimersByTimeAsync(5000);
    expect(puts()).toBe(1);

    const got = await saver.reload();
    expect(got).toMatchObject({ key, cid: "other-session" });
    expect(saver.state.mark).toBe("saved");
    expect(saver.recordCid).toBe("other-session");

    pds.records.set(key, { ...pds.records.get(key)!, cid: "again" });
    await saver.saveNow();
    expect(saver.state.mark).toBe("changed-elsewhere");
    await saver.overwrite();
    expect(pds.calls.at(-1)!.params).not.toHaveProperty("swapRecord");
    expect(saver.state.mark).toBe("saved");
    const overwritten = saver.recordCid;
    await saver.saveNow();
    expect(pds.calls.at(-1)!.params.swapRecord).toBe(overwritten);
    expect(saver.state.mark).toBe("saved");
  });

  it("reload hands back missing or unreadable without changing the state", async () => {
    const { pds, saver } = setup();
    await saver.firstSave();
    pds.records.delete(saver.recordKey!);
    expect(await saver.reload()).toBe("missing");
    expect(saver.state.mark).toBe("saved");
  });

  it("asks before leaving only while saving, unable or changed elsewhere", async () => {
    let resolve!: (r: SaveResult) => void;
    const repo: Repo = {
      list: async () => [],
      get: async () => "missing",
      create: async () => ({ key: "k", cid: "c" }),
      put: () => new Promise((r) => (resolve = r)),
      delete: async () => {},
    };
    const saver = new Saver({ target: { kind: "repo", repo, key: "k", cid: "c" }, current: aRecord, events: new EventTarget() });
    expect(saver.needsLeavePrompt()).toBe(false);
    const saving = saver.saveNow();
    expect(saver.state.mark).toBe("saving");
    expect(saver.needsLeavePrompt()).toBe(true);
    resolve({ ok: true, cid: "c2" });
    await saving;
    expect(saver.needsLeavePrompt()).toBe(false);
  });

  it("the browser target writes the browser store, reads \"saved in this browser\", and never asks", async () => {
    const m = new Map<string, string>();
    const storage = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) } as Storage;
    const store = createBrowserStore(() => storage);
    const record = aRecord();
    const saver = new Saver({ target: { kind: "browser", store }, current: () => record, events: new EventTarget() });
    expect(saver.state.mark).toBe("saved-in-browser");
    saver.changed();
    saver.changed();
    expect(store.read()).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1500);
    expect(store.read()).toEqual({ record });
    expect(saver.state.mark).toBe("saved-in-browser");
    expect(saver.needsLeavePrompt()).toBe(false);

    const blocked = new Saver({ target: { kind: "browser", store: createBrowserStore(() => undefined) }, current: aRecord, events: new EventTarget() });
    await blocked.saveNow();
    expect(blocked.state).toEqual({ mark: "unable", why: "refused", reason: BROWSER_UNABLE });
    expect(blocked.needsLeavePrompt()).toBe(false);
  });

  it("dispose stops the waiting save", async () => {
    const { saver, puts } = setup();
    await saver.firstSave();
    saver.changed();
    saver.dispose();
    await vi.advanceTimersByTimeAsync(5000);
    expect(puts()).toBe(0);
  });
});
