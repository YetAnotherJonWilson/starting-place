/**
 * The dialog running out of questions before the app is finished, by keys alone, from
 * `x-at-t2` (T0 and T1 answered, T2's first "one thing" card next):
 *
 * - Skip for now on that card: the workspace pauses ("workflow: paused" with Resume) and the
 *   incomplete list opens by itself, holding the record about the app with no answers. Its
 *   "go to it →" asks the wizard for something new, and T2's card opens; answered, the dialog
 *   goes on to the next card.
 * - Close the list, then Resume: the dialog still has nothing to ask, so the list opens again.
 * - "Continue in dialog workflow" on that list: the gate has nothing to ask, so it does the
 *   record's fix, and T2's card opens.
 *
 * Every word a test looks for comes from the engine side. Keys: Tab (Alt+Tab in WebKit) moves
 * focus; Enter presses a button; typing fills a box.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { incomplete } from '../src/engine/door';
import { Engine, type EngineSnapshot } from '../src/engine/engine';
import { LIST_WORDS } from '../src/templates/incomplete-words';
import { CARD_WORDS, HEADER_WORDS } from '../src/templates/page-words';
import { atEachWidth, expectNoAxeFindings, openAt } from './support/helpers';

const STATE = JSON.parse(readFileSync(join(import.meta.dirname, 'states', 'x-at-t2.state.json'), 'utf8')) as EngineSnapshot;

/** T2's first card, and the record the list holds once it is skipped. */
const T2 = (() => {
  const engine = Engine.load(STATE);
  const step = engine.nextQuestion()?.run?.([]);
  if (step === undefined || !('card' in step)) throw new Error('x-at-t2: no card');
  engine.skip();
  const records = incomplete(engine);
  if (records.length !== 1) throw new Error(`x-at-t2 skipped: ${records.length} records`);
  return { card: step.card, record: records[0]! };
})();

function card(page: Page): Locator {
  return page.locator('#card');
}

/**
 * The incomplete list, found by its class and checked by its heading. Found by name, as a
 * dialog or a group, Playwright's Firefox crashes at a later axe scan
 * (`g-incomplete-and-text.spec.ts` gives the cause).
 */
function list(page: Page): Locator {
  return page.locator('dialog.incomplete-list');
}

function header(page: Page): Locator {
  return page.locator('#page-header');
}

function tabKey(): string {
  return test.info().project.name === 'webkit' ? 'Alt+Tab' : 'Tab';
}

async function tabTo(page: Page, target: Locator): Promise<void> {
  await expect(target).toBeVisible();
  for (let presses = 0; presses < 60; presses++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press(tabKey());
  }
  throw new Error(`Tab never reached ${target.toString()}`);
}

async function press(page: Page, target: Locator): Promise<void> {
  await tabTo(page, target);
  await page.keyboard.press('Enter');
}

/** Opens `x-at-t2` and skips T2's first card: the workspace pauses and the list opens. */
async function skipFirstT2(page: Page): Promise<void> {
  await openAt(page, 'x-at-t2');
  await expect(card(page).getByRole('heading', { name: T2.card.prompt })).toBeVisible();
  await press(page, card(page).getByRole('button', { name: CARD_WORDS.skip, exact: true }));
  await expect(card(page)).toBeHidden();
  await expect(header(page)).toContainText(`${HEADER_WORDS.workflow} ${HEADER_WORDS.paused}`);
  await expect(header(page).getByRole('button', { name: HEADER_WORDS.resume })).toBeVisible();
  await expect(list(page)).toBeVisible();
  await expect(list(page).getByRole('heading', { level: 2 })).toHaveText(LIST_WORDS.title);
  await expect(list(page).getByRole('heading', { level: 3 })).toHaveText([LIST_WORDS.groups.app]);
  const group = list(page).getByRole('listitem');
  await expect(group).toHaveCount(1);
  await expect(group).toContainText(T2.record.sentence);
  await expect(group).toContainText(LIST_WORDS.fixInList(T2.record.fix));
  await expectNoAxeFindings(page);
}

/** T2's card is open: answer it, and the dialog goes on to another card. */
async function answerT2(page: Page): Promise<void> {
  await expect(list(page)).toBeHidden();
  await expect(card(page).getByRole('heading', { name: T2.card.prompt })).toBeVisible();
  await expect(header(page)).toContainText(`${HEADER_WORDS.workflow} ${HEADER_WORDS.dialog}`);
  await expectNoAxeFindings(page);
  await tabTo(page, card(page).getByRole('textbox', { name: T2.card.prompt, exact: true }));
  await page.keyboard.type('log a book I finished');
  await press(page, card(page).getByRole('button', { name: T2.card.button, exact: true }));
  await expect(page.locator('#answers-list')).toContainText('log a book I finished');
  await expect(card(page)).toBeVisible();
  await expect(card(page).getByRole('heading', { name: T2.card.prompt })).toBeHidden();
  await expect(card(page).getByRole('heading').first()).toBeVisible();
  await expectNoAxeFindings(page);
}

atEachWidth(() => {
  test('skipping the first "one thing" card pauses and opens the list; its fix opens the card again', async ({ page }) => {
    await skipFirstT2(page);
    await press(page, list(page).getByRole('button', { name: LIST_WORDS.goTo }));
    await answerT2(page);
  });

  test('Resume with nothing to ask opens the list again', async ({ page }) => {
    await skipFirstT2(page);
    await press(page, list(page).getByRole('button', { name: LIST_WORDS.close, exact: true }));
    await expect(list(page)).toBeHidden();
    await expectNoAxeFindings(page);
    await press(page, header(page).getByRole('button', { name: HEADER_WORDS.resume }));
    await expect(list(page)).toBeVisible();
    await expect(header(page)).toContainText(`${HEADER_WORDS.workflow} ${HEADER_WORDS.paused}`);
    await expectNoAxeFindings(page);
  });

  test('"Continue in dialog workflow" with nothing for the gate to ask opens the card', async ({ page }) => {
    await skipFirstT2(page);
    await press(page, list(page).getByRole('button', { name: LIST_WORDS.dialog, exact: true }));
    await answerT2(page);
  });
});
