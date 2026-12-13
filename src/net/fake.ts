/**
 * The in-memory Repo and Auth the browser tests run against (`notes/build-log.md` entry
 * 31, appspec-design). A test sets `window.__wizardFakeRepo` before load
 * (`e2e/support/fake-repo.ts` builds it) and the page uses these in place of the real ones.
 *
 * The fake's records and its signed-in flag live in sessionStorage, so they last across a
 * page reload as a PDS's would: a fake sign-in sets the flag and reloads to the return path,
 * so a test sees a real page load as a real sign-in would give. The failure switches are read
 * at each call from `window.__wizardFakeRepo.fail`, so a test can change them mid-way. Every
 * call is logged to `window.__wizardFakeRepoLog` (kept in sessionStorage across reloads).
 */

import type { SavedRecord } from "../engine/record";
import type { Account, Auth } from "./auth";
import { appHost, appLabel } from "./app-address";
import type { Deployer, Publisher, Undeployer } from "./generate";
import { RepoFailure, WORDS, openStored, recordValue, tooLarge, type AppSummary, type Repo, type StoredApp } from "./repo";

/** The failure switches, one per failure the page shows. */
export interface FakeFailures {
  /** "hang": the sign-in never leaves, so a test sees the page while it is under way. */
  signIn?: "not-found" | "refused" | "return-failed" | "hang";
  put?: "changed-elsewhere" | "network" | "too-large" | "refused";
  create?: "network" | "refused";
  get?: "missing" | "unreadable";
  /** Generate's publish: refused, or never answered; only for `publishName` when it is set. */
  publish?: "refused" | "hang";
  publishName?: string;
  /** Generate's deploy: refused, or never answered. */
  deploy?: "refused" | "hang";
  /** Taking a deployed app down before deleting it: refused, or never answered. */
  undeploy?: "refused" | "hang";
}

export interface FakeRepoConfig {
  handle: string;
  did: string;
  signedIn: boolean;
  /** Stored apps by record key; a value that is not a readable saved record comes back unreadable. */
  apps: Record<string, unknown>;
  /** Each app's "last saved", by record key; the load's time when missing. */
  updatedAt?: Record<string, string>;
  fail?: FakeFailures;
  /** Milliseconds each repo call takes, so a test can see "Saving…". */
  delayMs?: number;
  /** Milliseconds each publish and deploy takes, so a test can see a step running. */
  generateDelayMs?: number;
  /** Every Generate step's time limit, in place of the build's, so a test need not wait it out. */
  limitMs?: number;
}

/** One logged call. */
export interface FakeCall {
  call: "restore" | "signIn" | "signOut" | "list" | "get" | "create" | "put" | "delete" | "publish" | "deploy" | "undeploy";
  key?: string;
  swapCid?: string;
  handle?: string;
  returnTo?: string;
  /** "ok", or the failure given. */
  outcome?: string;
}

declare global {
  interface Window {
    __wizardFakeRepo?: FakeRepoConfig;
    __wizardFakeRepoLog?: FakeCall[];
  }
}

/** The words the fake gives where a real server would give its own. */
export const FAKE_WORDS = {
  refused: "The fake server refused this request.",
  unreadable: "This saved app has no document.",
} as const;

const STATE_KEY = "wizardFakeRepo:state";
const LOG_KEY = "wizardFakeRepo:log";
const RETURNING_KEY = "wizardFakeRepo:returning";

interface Stored { cid: string; value: unknown }
interface FakeState { signedIn: boolean; apps: Record<string, Stored>; counter: number }

/** True when a test installed the fake before load. */
export function fakeInstalled(): boolean {
  return typeof window !== "undefined" && window.__wizardFakeRepo !== undefined;
}

function config(): FakeRepoConfig {
  const c = window.__wizardFakeRepo;
  if (!c) throw new Error("The fake repo is not installed.");
  return c;
}

const session = {
  get(key: string): string | null {
    try {
      return sessionStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string): void {
    try {
      sessionStorage.setItem(key, value);
    } catch {
      // A test without storage keeps the fake in memory only.
    }
  },
  remove(key: string): void {
    try {
      sessionStorage.removeItem(key);
    } catch {
      // As above.
    }
  },
};

let memory: FakeState | undefined;

function load(): FakeState {
  if (memory) return memory;
  const saved = session.get(STATE_KEY);
  if (saved !== null) {
    memory = JSON.parse(saved) as FakeState;
    return memory;
  }
  const c = config();
  const at = new Date().toISOString();
  let counter = 0;
  const apps: Record<string, Stored> = {};
  for (const [key, record] of Object.entries(c.apps)) {
    const updatedAt = c.updatedAt?.[key] ?? at;
    const value =
      typeof record === "object" && record !== null && !Array.isArray(record)
        ? { ...(record as Record<string, unknown>), createdAt: updatedAt, updatedAt }
        : record;
    apps[key] = { cid: `fakecid-${++counter}`, value };
  }
  memory = { signedIn: c.signedIn, apps, counter };
  persist();
  return memory;
}

function persist(): void {
  if (memory) session.set(STATE_KEY, JSON.stringify(memory));
}

function log(entry: FakeCall): void {
  const saved = session.get(LOG_KEY);
  const entries = window.__wizardFakeRepoLog ?? (saved !== null ? (JSON.parse(saved) as FakeCall[]) : []);
  entries.push(entry);
  window.__wizardFakeRepoLog = entries;
  session.set(LOG_KEY, JSON.stringify(entries));
}

const fail = (): FakeFailures => config().fail ?? {};

async function wait(): Promise<void> {
  const ms = config().delayMs ?? 0;
  await new Promise((resolve) => setTimeout(resolve, ms));
}

const str = (v: unknown): string => (typeof v === "string" ? v : "");
const field = (value: unknown, name: string): string =>
  typeof value === "object" && value !== null ? str((value as Record<string, unknown>)[name]) : "";

/** An unreadable result carries the value as stored. */
function withRaw(opened: { record: SavedRecord } | { unreadable: string }, value: unknown): { record: SavedRecord } | { unreadable: string; raw: unknown } {
  return "unreadable" in opened ? { ...opened, raw: value } : opened;
}

/** The fake repo, over the fake's stored apps. */
export function fakeRepo(): Repo {
  return {
    async list() {
      await wait();
      const s = load();
      const out: AppSummary[] = Object.entries(s.apps).map(([key, { cid, value }]) => ({
        key,
        cid,
        updatedAt: field(value, "updatedAt"),
        ...withRaw(openStored(value), value),
      }));
      log({ call: "list", outcome: "ok" });
      return out.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0));
    },

    async get(key) {
      await wait();
      const s = load();
      const stored = s.apps[key];
      const switched = fail().get;
      if (switched === "missing" || stored === undefined) {
        log({ call: "get", key, outcome: "missing" });
        return "missing";
      }
      const opened = switched === "unreadable" ? { unreadable: FAKE_WORDS.unreadable } : openStored(stored.value);
      if ("unreadable" in opened) {
        log({ call: "get", key, outcome: "unreadable" });
        return { ...opened, raw: stored.value };
      }
      log({ call: "get", key, outcome: "ok" });
      const app: StoredApp = {
        key,
        cid: stored.cid,
        record: opened.record,
        createdAt: field(stored.value, "createdAt"),
        updatedAt: field(stored.value, "updatedAt"),
      };
      return app;
    },

    async create(record: SavedRecord) {
      await wait();
      const s = load();
      const at = new Date().toISOString();
      const value = recordValue(record, at, at);
      const big = tooLarge(value);
      const switched = fail().create;
      if (big || switched) {
        log({ call: "create", outcome: big ? "too-large" : (switched ?? "ok") });
        if (big) throw new RepoFailure("too-large", big.reason);
        throw new RepoFailure(switched === "network" ? "network" : "refused", switched === "network" ? WORDS.network : FAKE_WORDS.refused);
      }
      const key = `fakekey${++s.counter}`;
      const cid = `fakecid-${++s.counter}`;
      s.apps[key] = { cid, value };
      persist();
      log({ call: "create", key, outcome: "ok" });
      return { key, cid };
    },

    async put(key, record, swapCid) {
      await wait();
      const s = load();
      const at = new Date().toISOString();
      const before = s.apps[key];
      const value = recordValue(record, field(before?.value, "createdAt") || at, at);
      const entry = { call: "put" as const, key, ...(swapCid !== undefined ? { swapCid } : {}) };
      const switched = fail().put;
      const big = switched === "too-large" ? tooLarge("x".repeat(611_998)) : tooLarge(value);
      if (big) {
        log({ ...entry, outcome: "too-large" });
        return { ok: false, ...big };
      }
      if (switched === "changed-elsewhere" || (swapCid !== undefined && swapCid !== before?.cid)) {
        log({ ...entry, outcome: "changed-elsewhere" });
        return { ok: false, why: "changed-elsewhere", reason: WORDS.changedElsewhere };
      }
      if (switched === "network") {
        log({ ...entry, outcome: "network" });
        return { ok: false, why: "network", reason: WORDS.network };
      }
      if (switched === "refused") {
        log({ ...entry, outcome: "refused" });
        return { ok: false, why: "refused", reason: FAKE_WORDS.refused };
      }
      const cid = `fakecid-${++s.counter}`;
      s.apps[key] = { cid, value };
      persist();
      log({ ...entry, outcome: "ok" });
      return { ok: true, cid };
    },

    async delete(key) {
      await wait();
      const s = load();
      delete s.apps[key];
      persist();
      log({ call: "delete", key, outcome: "ok" });
    },
  };
}

/** The fake sign-in: the account is the config's; signing in reloads the page to `returnTo`. */
export function fakeAuth(): Auth {
  const repo = fakeRepo();
  const account = (): Account => ({ did: config().did, handle: config().handle, repo });
  return {
    async restore() {
      const s = load();
      const returning = session.get(RETURNING_KEY);
      session.remove(RETURNING_KEY);
      if (returning === "refused" || returning === "return-failed") {
        log({ call: "restore", outcome: returning });
        return { failed: returning };
      }
      log({ call: "restore", outcome: s.signedIn ? "signed-in" : "signed-out" });
      return s.signedIn ? { account: account() } : {};
    },

    async signIn(handle, returnTo) {
      const switched = fail().signIn;
      log({ call: "signIn", handle, returnTo, outcome: switched ?? "ok" });
      if (switched === "not-found") throw new Error("not-found");
      if (switched === "hang") return new Promise<never>(() => {});
      const s = load();
      if (switched === "refused" || switched === "return-failed") {
        session.set(RETURNING_KEY, switched);
      } else {
        s.signedIn = true;
        persist();
        session.set(RETURNING_KEY, "ok");
      }
      window.location.assign(returnTo);
      // The page is leaving, as it would for the PDS; nothing after this runs.
      await new Promise<never>(() => {});
    },

    async signOut() {
      const s = load();
      s.signedIn = false;
      persist();
      log({ call: "signOut", outcome: "ok" });
    },
  };
}

async function generateWait(): Promise<void> {
  const ms = config().generateDelayMs ?? 0;
  await new Promise((resolve) => setTimeout(resolve, ms));
}

/** The fake publish: each lexicon "published" under the fake account, unless switched to fail. */
export function fakePublisher(): Publisher {
  return {
    async publish(nsid) {
      await generateWait();
      const f = fail();
      const switched = f.publish !== undefined && (f.publishName === undefined || f.publishName === nsid) ? f.publish : undefined;
      log({ call: "publish", key: nsid, outcome: switched ?? "ok" });
      if (switched === "hang") return new Promise<never>(() => {});
      if (switched === "refused") return { ok: false, reason: FAKE_WORDS.refused };
      return { ok: true, value: { uri: `at://${config().did}/com.atproto.lexicon.schema/${nsid}` } };
    },
  };
}

/** The files the fake deploy last took (binary contents left empty), for a test to look at. */
let deployedFiles: { path: string; content: string }[] = [];
export function fakeDeployedFiles(): { path: string; content: string }[] {
  return deployedFiles;
}

/** The fake deploy: the files "served" at the app's own host, as the worker names it, under the fake account's handle. */
export function fakeDeployer(): Deployer {
  return {
    async deploy(appId, slug, files) {
      await generateWait();
      const switched = fail().deploy;
      log({ call: "deploy", key: `${appId} ${slug}`, outcome: switched ?? "ok" });
      if (switched === "hang") return new Promise<never>(() => {});
      if (switched === "refused") return { ok: false, reason: FAKE_WORDS.refused };
      deployedFiles = files.map((f) => ({ path: f.path, content: typeof f.content === "string" ? f.content : "" }));
      return { ok: true, value: { address: appHost(appLabel(slug, config().handle), location.host) } };
    },
  };
}

/** The fake take-down: logged, and "removed" unless switched to fail. */
export function fakeUndeployer(): Undeployer {
  return {
    async undeploy(appId) {
      await wait();
      const switched = fail().undeploy;
      log({ call: "undeploy", key: appId, outcome: switched ?? "ok" });
      if (switched === "hang") return new Promise<never>(() => {});
      if (switched === "refused") return { ok: false, reason: FAKE_WORDS.refused };
      return { ok: true, value: { removed: true } };
    },
  };
}

/** The time limit a test set for every Generate step, if any. */
export function fakeLimitMs(): number | undefined {
  return fakeInstalled() ? config().limitMs : undefined;
}
