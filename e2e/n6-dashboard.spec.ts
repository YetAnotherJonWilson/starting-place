/**
 * Task N6: the dashboard, as little as sign-in needs (`builder/ui-spec.md` § 7 item 1 point 5,
 * § 1 item 3, § 1 item 13 and § 7 item 14 point 5, in appspec-design; `notes/stage3-inventory.md`
 * N6 and `notes/build-log.md` entries 31 and 71 in appspec-design). The shelf alone under the
 * header, with the fake account of `src/net/fake.ts`. By keys alone, with an axe scan at each
 * state, at both widths.
 *
 * A load with the fake signed in lands on the dashboard by itself.
 */
import { readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import type { SavedRecord } from '../src/engine/record';
import { FILE_WORDS } from '../src/templates/file-words';
import { DASHBOARD_WORDS as W } from '../src/ui/dashboard/words';
import { atEachWidth, expectNoAxeFindings } from './support/helpers';
import { FAKE_HANDLE, fakeRepoConfig, fakeRepoLog, installFakeRepo, savedRecordOf, setFakeFailures } from './support/fake-repo';

function named(state: string, name: string): SavedRecord {
  const record = structuredClone(savedRecordOf(state));
  record.document.app = { ...record.document.app, name };
  return record;
}

const MINUTE = 60_000;
const ago = (ms: number): string => new Date(Date.now() - ms).toISOString();

/** Three apps: a finished one saved 3 minutes ago, an unfinished one a day and more ago, one that will not open. */
const APPS = {
  kfinished: named('g-finished', 'Grocery list'),
  kpartway: named('h-at-t7', 'Reading log'),
  kbad: { version: 1 },
};
const UPDATED = { kfinished: ago(3 * MINUTE), kpartway: ago(3 * 24 * 60 * MINUTE), kbad: ago(60 * 24 * 60 * MINUTE) };
const NO_DOCUMENT = 'This saved app has no document.';

function tabKey(): string {
  return test.info().project.name === 'webkit' ? 'Alt+Tab' : 'Tab';
}

async function tabTo(page: Page, target: Locator): Promise<void> {
  await expect(target).toBeVisible();
  for (let presses = 0; presses < 40; presses++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press(tabKey());
  }
  throw new Error(`Tab never reached ${target.toString()}`);
}

async function press(page: Page, target: Locator): Promise<void> {
  await tabTo(page, target);
  await page.keyboard.press('Enter');
}

const shelf = (page: Page): Locator => page.locator('.dashboard');
const tile = (page: Page, key: string): Locator => shelf(page).locator(`.shelf-tile[data-key="${key}"]`);
const tileNames = (page: Page): Promise<string[]> => shelf(page).locator('.shelf-tiles > li').evaluateAll((items) =>
  items.map((li) => (li.querySelector('.tile-name') ?? li).textContent?.trim() ?? ''),
);

/** Signed in with the fake account, on the dashboard with its tiles listed. */
async function openDashboard(page: Page, apps: Record<string, unknown> = APPS, updatedAt: Record<string, string> = UPDATED): Promise<void> {
  await installFakeRepo(page, fakeRepoConfig({ signedIn: true, apps, updatedAt }));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: W.shelfHeading, exact: true })).toBeVisible();
  await expect(shelf(page)).toHaveAttribute('data-listed', '');
}

atEachWidth((width) => {
  test('the shelf: New app, Open a file, then the apps most recently changed first, under the header with the handle', async ({ page }) => {
    await openDashboard(page);
    await expect(page.locator('#landing-header')).toContainText('AppSpec wizard');
    await expect(page.locator('#landing-header .header-handle')).toHaveText(FAKE_HANDLE);
    await expect(shelf(page)).toContainText(W.shelfLine);
    expect(await tileNames(page)).toEqual([W.newApp, W.openFile, 'Grocery list', 'Reading log', W.untitled]);

    const finished = tile(page, 'kfinished');
    await expect(finished.locator('.tile-thumb')).toContainText('Grocery item');
    await expect(finished).toContainText('Last saved 3 minutes ago');
    await expect(finished.getByRole('button', { name: W.edit })).toBeVisible();
    await expect(finished).not.toContainText('not finished');

    const partway = tile(page, 'kpartway');
    await expect(partway).toContainText(W.left(4));
    await expect(partway).toContainText(W.leftLine);
    await expect(partway.getByRole('button', { name: W.continueIn })).toBeVisible();
    await expect(partway).toContainText(/Last saved on /);
    await expectNoAxeFindings(page);

    // Below the phone breakpoint one column; above it, a row.
    const boxes = await shelf(page).locator('.shelf-tiles > li').evaluateAll((items) =>
      items.map((li) => li.getBoundingClientRect()).map((r) => ({ x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width) })),
    );
    if (width === 360) {
      expect(new Set(boxes.map((b) => b.x)).size).toBe(1);
      for (let i = 1; i < boxes.length; i++) expect(boxes[i]!.y).toBeGreaterThan(boxes[i - 1]!.y);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    } else {
      expect(new Set(boxes.map((b) => b.y)).size).toBe(1);
    }
  });

  test('a tile’s button opens the builder at the app’s address', async ({ page }) => {
    await openDashboard(page);
    await press(page, tile(page, 'kpartway').getByRole('button', { name: W.continueIn }));
    await expect(page).toHaveURL(/\/build\/kpartway$/);
    await expect(shelf(page)).toHaveCount(0);
    await expect(page.locator('#page-header')).toContainText('Reading log');
    await expect(page.locator('#workspace')).toBeVisible();
    expect((await fakeRepoLog(page)).filter((c) => c.call === 'get').map((c) => c.key)).toEqual(['kpartway']);
    await expectNoAxeFindings(page);
  });

  test('the ×: the confirm in the tile’s place, Delete only once the name is typed; Keep, then Delete', async ({ page }) => {
    await openDashboard(page);
    const x = tile(page, 'kfinished').getByRole('button', { name: 'Delete Grocery list' });
    await press(page, x);
    const confirm = shelf(page).locator('.shelf-tile.is-confirm');
    await expect(confirm).toContainText(
      'Deletes Grocery list for good. It will be erased from your App collection on your Personal Data Server, and it will stop working here. Records you made with it stay on your PDS.',
    );
    const typed = confirm.getByRole('textbox', { name: 'Type Grocery list to confirm' });
    await expect(typed).toBeFocused();
    await expect(typed).toHaveAttribute('placeholder', 'Type Grocery list to confirm');
    const del = confirm.getByRole('button', { name: W.delete, exact: true });
    await expect(del).toBeDisabled();
    await expectNoAxeFindings(page);

    await page.keyboard.press('Escape');
    await expect(confirm).toHaveCount(0);
    await expect(x).toBeFocused();

    await page.keyboard.press('Enter');
    await page.keyboard.type('Grocery lis');
    await expect(del).toBeDisabled();
    await page.keyboard.press('Enter');
    await expect(confirm).toHaveCount(1);
    await page.keyboard.type('t');
    await expect(del).toBeEnabled();
    await press(page, del);
    await expect(confirm).toHaveCount(0);
    await expect(tile(page, 'kfinished')).toHaveCount(0);
    expect(await tileNames(page)).toEqual([W.newApp, W.openFile, 'Reading log', W.untitled]);
    // The deployed copy is taken down first, then the design deleted (triage B10).
    expect((await fakeRepoLog(page)).filter((c) => c.call === 'undeploy' || c.call === 'delete').map((c) => `${c.call} ${c.key}`)).toEqual([
      'undeploy kfinished',
      'delete kfinished',
    ]);
    await expectNoAxeFindings(page);
  });

  test('the ×: when the app’s address can’t be taken down, nothing is deleted, the reason shows, and Delete retries', async ({ page }) => {
    await openDashboard(page);
    await setFakeFailures(page, { undeploy: 'refused' });
    await press(page, tile(page, 'kfinished').getByRole('button', { name: 'Delete Grocery list' }));
    await page.keyboard.type('Grocery list');
    await page.keyboard.press('Enter');
    const confirm = shelf(page).locator('.shelf-tile.is-confirm');
    await expect(confirm.getByRole('alert')).toHaveText(W.notDeleted('The fake server refused this request.'));
    const typed = confirm.getByRole('textbox', { name: 'Type Grocery list to confirm' });
    await expect(typed).toBeFocused();
    await expect(typed).toHaveValue('Grocery list');
    expect((await fakeRepoLog(page)).filter((c) => c.call === 'delete')).toEqual([]);
    await expectNoAxeFindings(page);

    await setFakeFailures(page, {});
    await press(page, confirm.getByRole('button', { name: W.delete, exact: true }));
    await expect(confirm).toHaveCount(0);
    expect(await tileNames(page)).toEqual([W.newApp, W.openFile, 'Reading log', W.untitled]);
    expect((await fakeRepoLog(page)).filter((c) => c.call === 'undeploy' || c.call === 'delete').map((c) => `${c.call} ${c.key} ${c.outcome}`)).toEqual([
      'undeploy kfinished refused',
      'undeploy kfinished ok',
      'delete kfinished ok',
    ]);
  });

  test('a record that will not open: its reason in place, Download as-is, and its × still deletes', async ({ page }) => {
    await openDashboard(page);
    const bad = tile(page, 'kbad');
    await expect(bad).toContainText(W.unreadable);
    await expect(bad).toContainText(NO_DOCUMENT);
    await expect(bad.getByRole('button', { name: W.edit })).toHaveCount(0);
    await expectNoAxeFindings(page);

    const download = page.waitForEvent('download');
    await press(page, bad.getByRole('button', { name: W.downloadAsIs }));
    const file = await download;
    expect(file.suggestedFilename()).toBe('kbad.json');
    // The record as stored.
    const downloaded = JSON.parse(readFileSync(await file.path(), 'utf8')) as Record<string, unknown>;
    expect(downloaded).toMatchObject({ version: 1 });
    expect(downloaded).not.toHaveProperty('document');
    expect(downloaded).not.toHaveProperty('unreadable');

    await press(page, bad.getByRole('button', { name: `Delete ${W.untitled}` }));
    await page.keyboard.type(W.untitled);
    await page.keyboard.press('Enter');
    await expect(shelf(page).locator('.shelf-tile.is-confirm')).toHaveCount(0);
    await expect(tile(page, 'kbad')).toHaveCount(0);
    expect((await fakeRepoLog(page)).filter((c) => c.call === 'undeploy' || c.call === 'delete').map((c) => `${c.call} ${c.key}`)).toEqual([
      'undeploy kbad',
      'delete kbad',
    ]);
  });

  test('New app opens the builder on a new app, its framing card first', async ({ page }) => {
    await openDashboard(page);
    await press(page, shelf(page).getByRole('button', { name: W.newApp }));
    await expect(shelf(page)).toHaveCount(0);
    await expect(page).toHaveURL(/\/build\/fakekey\d+$/);
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.locator('#page-header')).toContainText('Untitled app');
    await expectNoAxeFindings(page);
  });

  test('Open a file: a file that will not open gives its reason on the shelf; one that does opens the builder on a new record', async ({ page }) => {
    await openDashboard(page);
    const pick = async (name: string, text: string): Promise<void> => {
      const chooser = page.waitForEvent('filechooser');
      await press(page, shelf(page).getByRole('button', { name: W.openFile }));
      await (await chooser).setFiles({ name, mimeType: 'application/json', buffer: Buffer.from(text) });
    };
    await pick('notes.json', 'not json');
    await expect(shelf(page).getByRole('alert')).toContainText(FILE_WORDS.refusedHeading);
    await expect(shelf(page).getByRole('alert')).toContainText(FILE_WORDS.notJson);
    await expectNoAxeFindings(page);

    await pick('reading-log.appspec.json', JSON.stringify(APPS.kpartway.document));
    await expect(shelf(page)).toHaveCount(0);
    await expect(page.locator('#page-header')).toContainText('Reading log');
    await expect(page).toHaveURL(/\/build\/fakekey\d+$/);
    expect((await fakeRepoLog(page)).filter((c) => c.call === 'create')).toHaveLength(1);
    await expectNoAxeFindings(page);
  });

  test('a person with no apps sees New app and Open a file alone', async ({ page }) => {
    await openDashboard(page, {}, {});
    expect(await tileNames(page)).toEqual([W.newApp, W.openFile]);
    await expectNoAxeFindings(page);
  });
});
