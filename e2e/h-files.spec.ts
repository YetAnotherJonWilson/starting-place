/**
 * Export and Open a file (`builder/ui-spec.md` § 1 items 9 and 13, in appspec-design;
 * `notes/experiment-log.md` entries 16, 17 and 19), by keys alone, from saved states of a
 * grocery list:
 *
 * - `h-at-t7`: Export downloads the document alone as `grocery-list.appspec.json`; Open a file
 *   asks first, offering Export; Cancel; a file that is not JSON, then a saved record from a
 *   newer version, shows the reason in place, and the app is untouched.
 * - `h-finished`: export, then open the file again over the app: it lands on the finished card
 *   with nothing incomplete.
 * - A new app: Open a file goes straight to the picker, with nothing to replace.
 *
 * Every word a test looks for comes from the engine side (`src/templates/file-words.ts`,
 * `src/templates/page-words.ts`, `src/engine/record.ts`, `finishedCard`).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { Engine, type EngineSnapshot } from '../src/engine/engine';
import { RECORD_VERSION, saveRecord } from '../src/engine/record';
import { finishedCard } from '../src/templates';
import { FILE_WORDS } from '../src/templates/file-words';
import { CARD_WORDS, GENERATE_WORDS, HEADER_WORDS } from '../src/templates/page-words';
import { atEachWidth, expectNoAxeFindings, openAt } from './support/helpers';

function stateOf(name: string): EngineSnapshot {
  return JSON.parse(readFileSync(join(import.meta.dirname, 'states', `${name}.state.json`), 'utf8')) as EngineSnapshot;
}

const FINISHED_STATE = stateOf('h-finished');
const PARTWAY_STATE = stateOf('h-at-t7');
const FINISHED = finishedCard(FINISHED_STATE.doc);
const NEWER = 'This app was saved by a newer version of the builder, which this one cannot open.';

function dialog(page: Page): Locator {
  return page.getByRole('dialog');
}

function header(page: Page): Locator {
  return page.locator('#page-header');
}

function notice(page: Page): Locator {
  return page.locator('.file-notice');
}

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

/** Opens the ☰ menu by keys and chooses an entry with the arrow keys. */
async function menu(page: Page, entry: string): Promise<void> {
  await press(page, header(page).getByRole('button', { name: HEADER_WORDS.menu }));
  const item = header(page).getByRole('menu').getByRole('menuitem', { name: entry });
  for (let presses = 0; presses < 6; presses++) {
    if (await item.evaluate((el) => el === document.activeElement)) break;
    await page.keyboard.press('ArrowDown');
  }
  await expect(item).toBeFocused();
  await page.keyboard.press('Enter');
}

/** Presses a button of the notice by keys and hands the file picker that opens a file. */
async function chooseFile(page: Page, button: string, file: { name: string; text: string }): Promise<void> {
  const chooser = page.waitForEvent('filechooser');
  await press(page, notice(page).getByRole('button', { name: button, exact: true }));
  await (await chooser).setFiles({ name: file.name, mimeType: 'application/json', buffer: Buffer.from(file.text) });
}

async function pageSnapshot(page: Page): Promise<EngineSnapshot> {
  return page.evaluate(async () => {
    const entry: string = '/src/ui/main.ts';
    const mod = await import(/* @vite-ignore */ entry);
    return JSON.parse(JSON.stringify(mod.snapshot())) as EngineSnapshot;
  });
}

async function pauseCard(page: Page): Promise<void> {
  await press(page, dialog(page).getByRole('button', { name: CARD_WORDS.pause, exact: true }));
  await expect(page.locator('#card')).toBeHidden();
}

atEachWidth(() => {
  test('Export downloads the document alone, named after the app', async ({ page }) => {
    await openAt(page, 'h-at-t7');
    await pauseCard(page);
    const download = page.waitForEvent('download');
    await menu(page, HEADER_WORDS.export);
    const file = await download;
    expect(file.suggestedFilename()).toBe('grocery-list.appspec.json');
    expect(JSON.parse(readFileSync(await file.path(), 'utf8'))).toEqual(PARTWAY_STATE.doc);
    await expect(header(page).getByRole('button', { name: HEADER_WORDS.menu })).toBeFocused();
    await expectNoAxeFindings(page);
  });

  test('export, then open the file again: it lands on the finished card with nothing incomplete', async ({ page }) => {
    await openAt(page, 'h-finished');
    await press(page, dialog(page).getByRole('button', { name: FINISHED.close, exact: true }));
    await expect(page.locator('#card')).toBeHidden();
    const download = page.waitForEvent('download');
    await menu(page, HEADER_WORDS.export);
    const exported = readFileSync(await (await download).path(), 'utf8');

    await menu(page, HEADER_WORDS.openFile);
    await expect(notice(page).getByRole('heading', { name: FILE_WORDS.replaceHeading })).toBeFocused();
    await expect(notice(page)).toContainText(FILE_WORDS.replaceSentence);
    await expectNoAxeFindings(page);
    // Export first downloads the app again and keeps the confirm.
    const again = page.waitForEvent('download');
    await press(page, notice(page).getByRole('button', { name: FILE_WORDS.exportFirst }));
    expect((await again).suggestedFilename()).toBe('grocery-list.appspec.json');
    await expect(notice(page)).toBeVisible();

    await chooseFile(page, FILE_WORDS.chooseFile, { name: 'grocery-list.appspec.json', text: exported });
    await expect(dialog(page).getByRole('heading', { name: FINISHED.heading })).toBeVisible();
    await expect(notice(page)).toBeHidden();
    await expect(header(page)).toContainText(`${HEADER_WORDS.workflow} ${HEADER_WORDS.dialog}`);
    // The run of cards began with the file: nothing to go back to.
    await expect(dialog(page).getByRole('button', { name: CARD_WORDS.back, exact: true })).toBeDisabled();
    await expect(page.locator('#generate').getByRole('button', { name: GENERATE_WORDS.button })).not.toHaveAttribute('aria-disabled');
    const snapshot = await pageSnapshot(page);
    expect(snapshot.doc).toEqual(FINISHED_STATE.doc);
    await expectNoAxeFindings(page);
  });

  test('Cancel leaves the app as it was', async ({ page }) => {
    await openAt(page, 'h-at-t7');
    await pauseCard(page);
    await menu(page, HEADER_WORDS.openFile);
    await press(page, notice(page).getByRole('button', { name: FILE_WORDS.cancel }));
    await expect(notice(page)).toBeHidden();
    await expect(header(page).getByRole('button', { name: HEADER_WORDS.menu })).toBeFocused();
    await expect(header(page)).toContainText(`${HEADER_WORDS.workflow} ${HEADER_WORDS.paused}`);
  });

  test('a file that is not JSON shows the reason in place, and the app is untouched', async ({ page }) => {
    await openAt(page, 'h-at-t7');
    await pauseCard(page);
    await menu(page, HEADER_WORDS.openFile);
    await chooseFile(page, FILE_WORDS.chooseFile, { name: 'notes.json', text: 'shopping: eggs, milk' });
    await expect(notice(page).getByRole('heading', { name: FILE_WORDS.refusedHeading })).toBeFocused();
    await expect(notice(page)).toContainText(FILE_WORDS.refusedSentence);
    await expect(notice(page).getByRole('listitem')).toHaveText([FILE_WORDS.notJson]);
    await expectNoAxeFindings(page);

    await press(page, notice(page).getByRole('button', { name: FILE_WORDS.close }));
    await expect(notice(page)).toBeHidden();
    await expect(header(page).getByRole('button', { name: HEADER_WORDS.menu })).toBeFocused();
    await expect(header(page)).toContainText(`${HEADER_WORDS.workflow} ${HEADER_WORDS.paused}`);
    expect((await pageSnapshot(page)).doc).toEqual(PARTWAY_STATE.doc);
    // Resume brings back the card that was put away.
    await press(page, header(page).getByRole('button', { name: HEADER_WORDS.resume }));
    await expect(page.locator('#card')).toBeVisible();
    await expect(page.locator('#card')).toBeFocused();
  });

  // The not-JSON state is scanned in the test before; this one scans the newer-version state.
  test('Choose another file, a saved record from a newer version: its reason replaces the last', async ({ page }) => {
    await openAt(page, 'h-at-t7');
    await pauseCard(page);
    await menu(page, HEADER_WORDS.openFile);
    await chooseFile(page, FILE_WORDS.chooseFile, { name: 'notes.json', text: 'shopping: eggs, milk' });
    await expect(notice(page).getByRole('listitem')).toHaveText([FILE_WORDS.notJson]);

    const newer = { ...saveRecord(Engine.load(FINISHED_STATE)), version: RECORD_VERSION + 1 };
    await chooseFile(page, FILE_WORDS.chooseAnother, { name: 'grocery-list.json', text: JSON.stringify(newer) });
    await expect(notice(page).getByRole('listitem')).toHaveText([NEWER]);
    await expect(notice(page).getByRole('heading', { name: FILE_WORDS.refusedHeading })).toBeFocused();
    await expectNoAxeFindings(page);
    expect((await pageSnapshot(page)).doc).toEqual(PARTWAY_STATE.doc);
  });

  test('a new app has nothing to replace: Open a file goes straight to the picker', async ({ page }) => {
    await page.goto('/build');
    await pauseCard(page);
    const chooser = page.waitForEvent('filechooser');
    await menu(page, HEADER_WORDS.openFile);
    await (await chooser).setFiles({
      name: 'grocery-list.appspec.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(FINISHED_STATE.doc)),
    });
    await expect(notice(page)).toBeHidden();
    await expect(dialog(page).getByRole('heading', { name: FINISHED.heading })).toBeVisible();
    await expect(header(page).getByText('Grocery list', { exact: true })).toBeVisible();
    await expectNoAxeFindings(page);
  });
});
