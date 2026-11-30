// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { aRecord } from "./test-support";
import type { FakeRepoConfig } from "./fake";

/** A fresh copy of the fake module, as a fresh page load would have. */
async function load(config: FakeRepoConfig) {
  window.__wizardFakeRepo = config;
  vi.resetModules();
  return import("./fake");
}

const base = (): FakeRepoConfig => ({ handle: "me.test", did: "did:plc:me", signedIn: false, apps: {} });

beforeEach(() => {
  sessionStorage.clear();
  delete window.__wizardFakeRepoLog;
});

describe("the fake repo", () => {
  it("serves the configured apps, newest first, and unreadable ones with a reason", async () => {
    const fake = await load({
      ...base(),
      apps: { a: aRecord(), b: aRecord(), bad: { version: 1 } },
      updatedAt: { a: "2026-01-01", b: "2026-02-01", bad: "2025-01-01" },
    });
    const list = await fake.fakeRepo().list();
    expect(list.map((x) => x.key)).toEqual(["b", "a", "bad"]);
    expect(list[2]!.unreadable).toBe("This saved app has no document.");
  });

  it("checks the cid like swapRecord and keeps its records across a reload", async () => {
    let fake = await load({ ...base(), apps: { a: aRecord() } });
    const repo = fake.fakeRepo();
    const got = await repo.get("a");
    if (typeof got !== "object" || !("cid" in got)) throw new Error("expected a stored app");
    const saved = await repo.put("a", aRecord(), got.cid);
    expect(saved.ok).toBe(true);
    expect(await repo.put("a", aRecord(), got.cid)).toMatchObject({ ok: false, why: "changed-elsewhere" });
    const made = await repo.create(aRecord());
    fake = await load({ ...base(), apps: { a: aRecord() } });
    const keys = (await fake.fakeRepo().list()).map((x) => x.key).sort();
    expect(keys).toEqual(["a", made.key].sort());
    expect(window.__wizardFakeRepoLog!.map((c) => c.call)).toEqual(["get", "put", "put", "create", "list"]);
  });

  it("has a switch for each failure", async () => {
    const fake = await load({ ...base(), apps: { a: aRecord() } });
    const repo = fake.fakeRepo();
    const fail = (f: FakeRepoConfig["fail"]) => (window.__wizardFakeRepo!.fail = f ?? {});
    fail({ put: "network" });
    expect(await repo.put("a", aRecord())).toMatchObject({ why: "network" });
    fail({ put: "too-large" });
    expect(await repo.put("a", aRecord())).toEqual({ ok: false, why: "too-large", reason: "This app is 612 KB; one record holds at most 500 KB." });
    fail({ put: "changed-elsewhere" });
    expect(await repo.put("a", aRecord())).toMatchObject({ why: "changed-elsewhere" });
    fail({ put: "refused" });
    expect(await repo.put("a", aRecord())).toMatchObject({ why: "refused" });
    fail({ get: "missing" });
    expect(await repo.get("a")).toBe("missing");
    fail({ get: "unreadable" });
    expect(await repo.get("a")).toMatchObject({ unreadable: "This saved app has no document.", raw: expect.anything() });
    fail({ create: "network" });
    await expect(repo.create(aRecord())).rejects.toMatchObject({ why: "network" });
    fail({});
    expect(await repo.put("a", aRecord())).toMatchObject({ ok: true });
  });

  it("signs in by setting the flag and going to the return path; restore then gives the account", async () => {
    let fake = await load(base());
    const assign = vi.fn();
    Object.defineProperty(window, "location", { value: { ...window.location, assign }, configurable: true });
    expect(await fake.fakeAuth().restore()).toEqual({});
    void fake.fakeAuth().signIn("me.test", "/app/x");
    await Promise.resolve();
    expect(assign).toHaveBeenCalledWith("/app/x");
    fake = await load(base());
    const restored = await fake.fakeAuth().restore();
    expect(restored.account).toMatchObject({ did: "did:plc:me", handle: "me.test" });
    await fake.fakeAuth().signOut();
    expect(await fake.fakeAuth().restore()).toEqual({});
  });

  it("gives each sign-in failure", async () => {
    let fake = await load({ ...base(), fail: { signIn: "not-found" } });
    await expect(fake.fakeAuth().signIn("nobody.test", "/")).rejects.toThrow("not-found");
    for (const failed of ["refused", "return-failed"] as const) {
      fake = await load({ ...base(), fail: { signIn: failed } });
      Object.defineProperty(window, "location", { value: { ...window.location, assign: vi.fn() }, configurable: true });
      void fake.fakeAuth().signIn("me.test", "/");
      await Promise.resolve();
      fake = await load({ ...base(), fail: { signIn: failed } });
      expect(await fake.fakeAuth().restore()).toEqual({ failed });
      expect(await fake.fakeAuth().restore()).toEqual({});
    }
  });
});
