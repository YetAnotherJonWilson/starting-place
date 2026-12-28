/**
 * The dashboard with the fake account's apps on it, for the tests and the pictures
 * (`e2e/shots/`).
 */
import { expect, type Locator, type Page } from '@playwright/test';
import type { SavedRecord } from '../../src/engine/record';
import { DASHBOARD_WORDS as W } from '../../src/ui/dashboard/words';
import { fakeRepoConfig, installFakeRepo, savedRecordOf } from './fake-repo';

/** A saved state as a saved record, under another name. */
function named(state: string, name: string): SavedRecord {
  const record = structuredClone(savedRecordOf(state));
  record.document.app = { ...record.document.app, name };
  return record;
}

export const MINUTE = 60_000;
export const ago = (ms: number): string => new Date(Date.now() - ms).toISOString();

/** Three apps: a finished one saved 3 minutes ago, an unfinished one a day and more ago, one that will not open. */
export const APPS = {
  kfinished: named('g-finished', 'Grocery list'),
  kpartway: named('h-at-t7', 'Reading log'),
  kbad: { version: 1 },
};
export const UPDATED = { kfinished: ago(3 * MINUTE), kpartway: ago(3 * 24 * 60 * MINUTE), kbad: ago(60 * 24 * 60 * MINUTE) };

export const shelf = (page: Page): Locator => page.locator('.dashboard');
export const tile = (page: Page, key: string): Locator => shelf(page).locator(`.shelf-tile[data-key="${key}"]`);

/** The dashboard is open and its tiles are listed. */
export async function expectDashboard(page: Page): Promise<void> {
  await expect(page.getByRole('heading', { name: W.shelfHeading, exact: true })).toBeVisible();
  await expect(shelf(page)).toHaveAttribute('data-listed', '');
}

/** Signed in with the fake account, on the dashboard with its tiles listed. */
export async function openDashboard(page: Page, apps: Record<string, unknown> = APPS, updatedAt: Record<string, string> = UPDATED): Promise<void> {
  await installFakeRepo(page, fakeRepoConfig({ signedIn: true, apps, updatedAt }));
  await page.goto('/');
  await expectDashboard(page);
}
