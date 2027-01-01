/**
 * The card and the header (`builder/ui-spec.md` § 1 items 5, 7, 13, 16 and 21, § 3 item 2, in
 * appspec-design; `notes/build-log.md` entry 16), by keys alone, from saved states of a
 * grocery list:
 *
 * - `c-at-t1`: T1's name card, with no Skip; the header reads "Untitled app" until it is answered;
 *   Back from T2 lands on it with the name kept; Pause and Resume, Exit to manual and the switch
 *   back; the ☰ menu.
 * - `c-before-grouping`: T2's re-offer; after "That's everything" T15 asks the shared question;
 *   after the first component's look, the second T15 runs silent and T12's card shows; Back
 *   steps over T15 to the first look's confirm, its answer still chosen. Skip for now.
 * - `c-at-t7`: T7 then T8; a name with no letter is refused, the failure strip shows the reason and
 *   Next becomes Retry; Retry with a better name goes on; Back from the strip goes to T7.
 * - `c-finished`: the finished card, with Back dimmed, Close as the pause, and Generate opening the
 *   generate dialog (its own tests are `g5-generate.spec.ts`).
 * - The banner: a failure the page did not expect, and the network gone and back.
 *
 * Every word a test looks for comes from the engine side (`src/templates/page-words.ts`, the runs,
 * `finishedCard`). Keys: Tab (Alt+Tab in WebKit) moves focus; Enter presses a button or sends the
 * card; the arrow keys move along a choice list and the menu; Escape closes the menu.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { Engine, type EngineSnapshot } from '../src/engine/engine';
import { finishedCard } from '../src/templates';
import { GENERATE_DIALOG_WORDS } from '../src/templates/generate-words';
import { BANNER_WORDS, CARD_WORDS, GENERATE_WORDS, HEADER_WORDS } from '../src/templates/page-words';
import { PRIVACY_WORDS } from '../src/templates/privacy-words';
import { atEachWidth, expectNoAxeFindings, openAt } from './support/helpers';

function stateOf(name: string): EngineSnapshot {
  return JSON.parse(readFileSync(join(import.meta.dirname, 'states', `${name}.state.json`), 'utf8')) as EngineSnapshot;
}

/** The prompt of the first card of the question a saved state is at. */
function firstPrompt(name: string): string {
  const step = Engine.load(stateOf(name)).nextQuestion()?.run?.([]);
  if (step === undefined || !('card' in step)) throw new Error(`${name}: no card`);
  return step.card.prompt;
}

function dialog(page: Page): Locator {
  return page.getByRole('dialog');
}

function header(page: Page): Locator {
  return page.locator('#page-header');
}

function tabKey(): string {
  return test.info().project.name === 'webkit' ? 'Alt+Tab' : 'Tab';
}

/**
 * Presses Tab until `target` has focus. It first waits until `target` can be used: after the card
 * closes, the map is `inert` for about a quarter second, until the regions have faded back
 * (`release` in `src/ui/workspace.ts`), and every press can fit inside that time.
 */
async function tabTo(page: Page, target: Locator): Promise<void> {
  await expect(target).toBeVisible();
  await expect.poll(() => target.evaluate((el) => el.closest('[inert]') === null), 'the control can be used').toBe(true);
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

function cardButton(page: Page, name: string): Locator {
  return dialog(page).getByRole('button', { name, exact: true });
}

/** Picks a choice by keys: Tab to the list, then the arrow keys to the choice. */
async function pick(page: Page, label: string): Promise<void> {
  const target = dialog(page).getByRole('radio', { name: new RegExp(`^\\s*${label}`) });
  const radios = dialog(page).locator('input[type="radio"]:not([disabled])');
  const stop = await radios.evaluateAll((els) => Math.max(0, (els as HTMLInputElement[]).findIndex((el) => el.checked)));
  await tabTo(page, radios.nth(stop));
  for (let presses = 0; presses < 12; presses++) {
    if (await target.evaluate((el) => el === document.activeElement)) break;
    await page.keyboard.press('ArrowDown');
  }
  if (!(await target.isChecked())) await page.keyboard.press('Space');
  await expect(target).toBeChecked();
}

async function retype(page: Page, line: Locator, text: string): Promise<void> {
  await tabTo(page, line);
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type(text);
}

const T1_PROMPT = firstPrompt('c-at-t1');
const T2_PROMPT = firstPrompt('c-before-grouping');
const FINISHED = finishedCard(stateOf('c-finished').doc);

atEachWidth(() => {
  test('the header names the app once T1 is answered; T1 shows no Skip; Back from T2 lands on T1 with the name kept', async ({ page }) => {
    await openAt(page, 'c-at-t1');
    await expect(header(page).getByText(HEADER_WORDS.untitled)).toBeVisible();
    await expect(header(page)).toContainText(`${HEADER_WORDS.workflow} ${HEADER_WORDS.dialog}`);
    await expect(dialog(page).getByRole('heading', { name: T1_PROMPT })).toBeVisible();
    await expect(cardButton(page, CARD_WORDS.skip)).toHaveCount(0);
    // The page was opened on a saved state, so this run of cards begins here: no Back.
    await expect(cardButton(page, CARD_WORDS.back)).toHaveCount(0);
    await expect(cardButton(page, CARD_WORDS.pause)).toBeVisible();
    await expect(cardButton(page, CARD_WORDS.exitToManual)).toBeVisible();
    await expectNoAxeFindings(page);

    await retype(page, dialog(page).getByRole('textbox', { name: 'Name' }), 'Grocery list');
    await pick(page, 'Mainly something people do');
    await page.keyboard.press('Enter');
    await expect(dialog(page).getByRole('heading', { name: T1_PROMPT })).toBeHidden();
    await expect(header(page).getByText('Grocery list', { exact: true })).toBeVisible();
    await expect(cardButton(page, CARD_WORDS.skip)).toBeVisible();
    await expectNoAxeFindings(page);

    await press(page, cardButton(page, CARD_WORDS.back));
    await expect(dialog(page).getByRole('heading', { name: T1_PROMPT })).toBeVisible();
    await expect(dialog(page).getByRole('textbox', { name: 'Name' })).toHaveValue('Grocery list');
    await expect(header(page).getByText(HEADER_WORDS.untitled)).toBeVisible();
    await expectNoAxeFindings(page);
  });

  test('Back steps over the question that ran silent, to the last card shown with its answer', async ({ page }) => {
    await openAt(page, 'c-before-grouping');
    await expect(dialog(page).getByRole('heading', { name: T2_PROMPT })).toBeVisible();
    await press(page, cardButton(page, "That's everything"));
    await press(page, cardButton(page, 'Next'));
    // The first T15 asks whether the two share a component; One each forms the first alone.
    await expect(dialog(page).getByRole('heading', { name: /share one component\?$/ })).toBeVisible();
    await pick(page, 'One each');
    await press(page, cardButton(page, 'Next'));
    await expect(dialog(page).getByRole('heading', { name: /How should .* be shown\?/ })).toBeVisible();
    await pick(page, 'Form');
    await press(page, cardButton(page, 'Next'));
    await pick(page, 'That fits');
    await press(page, cardButton(page, 'Done'));
    // The second T15 runs silent; the next T12's card is the next one shown.
    await expect(dialog(page).getByRole('heading', { name: /How should .* be shown\?/ })).toBeVisible();
    await expectNoAxeFindings(page);

    await press(page, cardButton(page, CARD_WORDS.back));
    await expect(dialog(page).getByRole('heading', { name: /will be a form: create or edit a record\.$/ })).toBeVisible();
    await expect(dialog(page).getByRole('radio', { name: /That fits/ })).toBeChecked();
    await expectNoAxeFindings(page);
  });

  test('Skip for now goes on, and Back lands on the skipped card', async ({ page }) => {
    await openAt(page, 'c-before-grouping');
    await press(page, cardButton(page, CARD_WORDS.skip));
    await expect(dialog(page).getByRole('heading', { name: T2_PROMPT })).toBeHidden();
    await expectNoAxeFindings(page);
    await press(page, cardButton(page, CARD_WORDS.back));
    await expect(dialog(page).getByRole('heading', { name: T2_PROMPT })).toBeVisible();
  });

  test('a refused answer keeps its card with the failure strip; Retry with a better answer goes on; Back from the strip goes to the question before', async ({ page }) => {
    await openAt(page, 'c-at-t7');
    await pick(page, 'Several');
    await page.keyboard.press('Enter');
    const name = dialog(page).getByRole('textbox', { name: 'Name' });
    await retype(page, name, '!!!');
    await page.keyboard.press('Enter');

    const strip = dialog(page).getByRole('alert');
    await expect(strip).toContainText(CARD_WORDS.failureHeading);
    await expect(strip).toContainText(CARD_WORDS.failureSentence);
    await expect(strip).toContainText('document: A name needs at least one letter or digit.');
    await expect(name).toHaveValue('!!!');
    await expect(cardButton(page, CARD_WORDS.retry)).toBeVisible();
    await expect(cardButton(page, 'Next')).toHaveCount(0);
    await expect(cardButton(page, CARD_WORDS.skip)).toHaveCount(0);
    await expectNoAxeFindings(page);

    // Back from the strip: the question before, its answer shown.
    await press(page, cardButton(page, CARD_WORDS.back));
    await expect(dialog(page).getByRole('radio', { name: /^\s*Several/ })).toBeChecked();
    await press(page, cardButton(page, 'Next'));
    await retype(page, name, '!!!');
    await page.keyboard.press('Enter');
    await expect(cardButton(page, CARD_WORDS.retry)).toBeVisible();

    // Retry sends what the card holds now.
    await retype(page, name, 'Grocery item');
    await press(page, cardButton(page, CARD_WORDS.retry));
    await expect(dialog(page).getByRole('alert')).toHaveCount(0);
    await expect(dialog(page).getByRole('heading', { name: /Grocery item/ })).toBeVisible();
    await expectNoAxeFindings(page);
  });

  test('Pause puts the card away as it stands and Resume brings it back; Exit to manual and the switch back', async ({ page }) => {
    await openAt(page, 'c-at-t1');
    const name = dialog(page).getByRole('textbox', { name: 'Name' });
    await retype(page, name, 'Half typed');
    await press(page, cardButton(page, CARD_WORDS.pause));
    await expect(page.locator('#card')).toBeHidden();
    await expect(header(page)).toContainText(`${HEADER_WORDS.workflow} ${HEADER_WORDS.paused}`);
    const resume = header(page).getByRole('button', { name: HEADER_WORDS.resume });
    await expect(resume).toBeFocused();
    await expect.poll(() => page.evaluate(() => document.getElementById('left-box')?.inert)).toBe(false);
    await expectNoAxeFindings(page);

    await page.keyboard.press('Enter');
    await expect(dialog(page).getByRole('heading', { name: T1_PROMPT })).toBeVisible();
    await expect(name).toHaveValue('Half typed');
    await expect(header(page)).toContainText(`${HEADER_WORDS.workflow} ${HEADER_WORDS.dialog}`);
    await expect(resume).toBeHidden();

    await press(page, cardButton(page, CARD_WORDS.exitToManual));
    await expect(page.locator('#card')).toBeHidden();
    await expect(header(page)).toContainText(`${HEADER_WORDS.workflow} ${HEADER_WORDS.manual}`);
    const toDialog = header(page).getByRole('button', { name: HEADER_WORDS.toDialog });
    await expect(toDialog).toBeFocused();
    await expectNoAxeFindings(page);
    await page.keyboard.press('Enter');
    await expect(dialog(page).getByRole('heading', { name: T1_PROMPT })).toBeVisible();
    await expect(header(page)).toContainText(`${HEADER_WORDS.workflow} ${HEADER_WORDS.dialog}`);
  });

  test('the ☰ menu opens by keys, holds its six entries, and switches the workflow', async ({ page }) => {
    await openAt(page, 'c-at-t1');
    await press(page, cardButton(page, CARD_WORDS.pause));
    const menuButton = header(page).getByRole('button', { name: HEADER_WORDS.menu });
    await press(page, menuButton);
    const menu = header(page).getByRole('menu');
    await expect(menu).toBeVisible();
    await expect(menuButton).toHaveAttribute('aria-expanded', 'true');
    await expect(menu.getByRole('menuitem')).toHaveText([
      HEADER_WORDS.saveToPds,
      HEADER_WORDS.export,
      HEADER_WORDS.openFile,
      HEADER_WORDS.editAsText,
      HEADER_WORDS.toManual,
      PRIVACY_WORDS.link,
    ]);
    await expect(menu.getByRole('menuitem', { name: HEADER_WORDS.saveToPds })).toBeFocused();
    await expectNoAxeFindings(page);

    // Every entry is wired now but Save to PDS, dimmed with its note for a person not signed
    // in. Escape closes the menu.
    await expect(menu.getByRole('menuitem', { name: HEADER_WORDS.saveToPds })).toHaveAccessibleDescription(HEADER_WORDS.saveNeedsSignIn);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await expect(menu.getByRole('menuitem', { name: HEADER_WORDS.editAsText })).toBeFocused();
    await expect(menu.locator('[aria-disabled="true"]')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(menuButton).toBeFocused();

    // The up arrow opens it on its last entry, the privacy link; the switch is above it.
    await page.keyboard.press('ArrowUp');
    await expect(menu.getByRole('menuitem', { name: PRIVACY_WORDS.link })).toBeFocused();
    await page.keyboard.press('ArrowUp');
    const toManual = menu.getByRole('menuitem', { name: HEADER_WORDS.toManual });
    await expect(toManual).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(menu).toBeHidden();
    await expect(header(page)).toContainText(`${HEADER_WORDS.workflow} ${HEADER_WORDS.manual}`);

    await press(page, menuButton);
    await page.keyboard.press('End');
    await page.keyboard.press('ArrowUp');
    await expect(menu.getByRole('menuitem', { name: HEADER_WORDS.toDialog })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(dialog(page).getByRole('heading', { name: T1_PROMPT })).toBeVisible();
  });

  test('the finished card: Back dimmed, Close pauses and Resume brings it back, Generate opens the generate dialog', async ({ page }) => {
    await openAt(page, 'c-finished');
    const card = dialog(page);
    await expect(card.getByRole('heading', { name: FINISHED.heading })).toBeVisible();
    await expect(cardButton(page, CARD_WORDS.back)).toBeDisabled();
    await expect(cardButton(page, FINISHED.changeSomething)).toBeVisible();
    await expect(header(page).getByText('Grocery list', { exact: true })).toBeVisible();
    await expectNoAxeFindings(page);

    await press(page, cardButton(page, FINISHED.close));
    await expect(page.locator('#card')).toBeHidden();
    await expect(header(page)).toContainText(`${HEADER_WORDS.workflow} ${HEADER_WORDS.paused}`);
    const corner = page.locator('#generate').getByRole('button', { name: GENERATE_WORDS.button });
    await expect(corner).not.toHaveAttribute('aria-disabled');
    await page.keyboard.press('Enter');
    await expect(card.getByRole('heading', { name: FINISHED.heading })).toBeVisible();

    // The generate dialog found by its class and checked by its heading: found by name, as a
    // dialog, Playwright's Firefox crashes the page after the scan above (build-log entry 14).
    await press(page, cardButton(page, FINISHED.generate));
    await expect(page.locator('dialog.generate-dialog').getByRole('heading', { name: GENERATE_DIALOG_WORDS.title('Grocery list', false) })).toBeVisible();
  });

  test('Generate is dimmed while the map is incomplete', async ({ page }) => {
    await openAt(page, 'c-at-t7');
    await press(page, cardButton(page, CARD_WORDS.pause));
    const corner = page.locator('#generate').getByRole('button', { name: GENERATE_WORDS.button });
    await expect(corner).toHaveAttribute('aria-disabled', 'true');
    await press(page, corner);
    await expect(page.locator('dialog.generate-dialog')).toHaveCount(0);
    await expectNoAxeFindings(page);
  });

  test('the banner: a failure the page did not expect, then the network gone and back', async ({ page, context }) => {
    await openAt(page, 'c-at-t1');
    const banner = page.locator('#banner');
    await expect(banner).toBeHidden();

    await context.setOffline(true);
    await expect(banner).toContainText(BANNER_WORDS.offline.sentence);
    await expect(banner.getByRole('button', { name: BANNER_WORDS.offline.action })).toBeVisible();
    await expectNoAxeFindings(page);
    await context.setOffline(false);
    await expect(banner).toBeHidden();

    await page.evaluate(() => {
      setTimeout(() => {
        throw new Error('a failure the page did not expect');
      });
    });
    await expect(banner).toContainText(BANNER_WORDS.unexpected.sentence);
    await expect(banner).toHaveAttribute('data-tone', 'error');
    await expect(banner.getByRole('button', { name: BANNER_WORDS.unexpected.action })).toBeVisible();
    // The card is untouched and the person keeps working.
    await expect(dialog(page).getByRole('heading', { name: T1_PROMPT })).toBeVisible();
    await expectNoAxeFindings(page);
  });
});
