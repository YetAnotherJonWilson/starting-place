/**
 * The fake repo for the browser tests (`src/net/fake.ts`): build its config, install it
 * before load, change its failure switches mid-test, and read its log of calls.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import type { EngineSnapshot } from '../../src/engine/engine';
import { recordOf, type SavedRecord } from '../../src/engine/record';
import type { FakeCall, FakeFailures, FakeRepoConfig } from '../../src/net/fake';

export type { FakeCall, FakeFailures, FakeRepoConfig };

/** The public handle search the sign-in box's suggestions ask. */
export const HANDLE_SEARCH = 'https://public.api.bsky.app/xrpc/app.bsky.actor.searchActorsTypeahead';

/** The fake account's handle and DID unless a test names its own. */
export const FAKE_HANDLE = 'tester.example.com';
export const FAKE_DID = 'did:plc:faketester';

/** A saved state, `e2e/states/<name>.state.json`, as the saved record the repo holds. */
export function savedRecordOf(name: string): SavedRecord {
  const snapshot = JSON.parse(
    readFileSync(join(import.meta.dirname, '..', 'states', `${name}.state.json`), 'utf8'),
  ) as EngineSnapshot;
  return recordOf(snapshot);
}

/** The fake's config: signed out with no apps unless told otherwise. */
export function fakeRepoConfig(options: {
  handle?: string;
  did?: string;
  signedIn?: boolean;
  /** Apps by record key: a saved state's name, or the stored value itself. */
  apps?: Record<string, string | SavedRecord | unknown>;
  updatedAt?: Record<string, string>;
  fail?: FakeFailures;
  delayMs?: number;
  generateDelayMs?: number;
  limitMs?: number;
} = {}): FakeRepoConfig {
  const apps: Record<string, unknown> = {};
  for (const [key, app] of Object.entries(options.apps ?? {})) {
    apps[key] = typeof app === 'string' ? savedRecordOf(app) : app;
  }
  return {
    handle: options.handle ?? FAKE_HANDLE,
    did: options.did ?? FAKE_DID,
    signedIn: options.signedIn ?? false,
    apps,
    ...(options.updatedAt ? { updatedAt: options.updatedAt } : {}),
    ...(options.fail ? { fail: options.fail } : {}),
    ...(options.delayMs !== undefined ? { delayMs: options.delayMs } : {}),
    ...(options.generateDelayMs !== undefined ? { generateDelayMs: options.generateDelayMs } : {}),
    ...(options.limitMs !== undefined ? { limitMs: options.limitMs } : {}),
  };
}

/** Installs the fake before every load of the page; the records last across reloads. */
export async function installFakeRepo(page: Page, config: FakeRepoConfig): Promise<void> {
  // The handle box's suggestions (`src/ui/handle-suggest.ts`) find no one unless a test says otherwise.
  await page.route(`${HANDLE_SEARCH}*`, (route) => route.fulfill({ json: { actors: [] } }));
  await page.addInitScript((c) => {
    const w = window as unknown as { __wizardFakeRepo?: FakeRepoConfig };
    // A reload keeps the switches a test changed mid-way, held in sessionStorage.
    let fail = c.fail;
    try {
      const held = sessionStorage.getItem('wizardFakeRepo:fail');
      if (held !== null) fail = JSON.parse(held) as FakeFailures;
    } catch {
      // No storage: the config's switches.
    }
    w.__wizardFakeRepo = { ...c, ...(fail ? { fail } : {}) };
  }, config);
}

/** Sets the failure switches from now on, this page load and the ones after it. */
export async function setFakeFailures(page: Page, fail: FakeFailures): Promise<void> {
  await page.evaluate((f) => {
    const w = window as unknown as { __wizardFakeRepo?: FakeRepoConfig };
    if (w.__wizardFakeRepo) w.__wizardFakeRepo.fail = f;
    sessionStorage.setItem('wizardFakeRepo:fail', JSON.stringify(f));
  }, fail);
}

/** Every call the page made to the fake, across reloads. */
export async function fakeRepoLog(page: Page): Promise<FakeCall[]> {
  return page.evaluate(() => {
    const w = window as unknown as { __wizardFakeRepoLog?: FakeCall[] };
    if (w.__wizardFakeRepoLog) return w.__wizardFakeRepoLog;
    const saved = sessionStorage.getItem('wizardFakeRepo:log');
    return saved !== null ? (JSON.parse(saved) as FakeCall[]) : [];
  });
}

/**
 * The browser holds this app for a person not signed in, from the first load only: a reload
 * keeps whatever the page itself kept or cleared since.
 */
export async function installBrowserApp(page: Page, record: SavedRecord): Promise<void> {
  await page.addInitScript((r) => {
    try {
      if (sessionStorage.getItem('wizardFakeRepo:browserApp') !== null) return;
      sessionStorage.setItem('wizardFakeRepo:browserApp', '1');
      localStorage.setItem('appspec-wizard:app', JSON.stringify(r));
    } catch {
      // No storage: no browser app.
    }
  }, record);
}

/** The app the browser holds now, as kept. */
export async function keptBrowserApp(page: Page): Promise<unknown> {
  return page.evaluate(() => {
    const text = localStorage.getItem('appspec-wizard:app');
    return text === null ? undefined : (JSON.parse(text) as unknown);
  });
}
