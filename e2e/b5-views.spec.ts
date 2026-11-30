/**
 * Pages, the menu and the finished card (`builder/ui-spec.md` § 1 items 4, 7 and 15, in
 * appspec-design; `notes/experiment-log.md` entries 1, 4 and 5), by keys alone, from two
 * saved states of a grocery list:
 *
 * - `b5-views-first-page`: two components made and on no page. The page card (T20) is
 *   answered, then the page's order card (entry 32) is kept; the Views lane shows the page
 *   with one full-width row per component, and the finished card comes up; Close takes it away.
 * - `b5-views-menu`: two pages. The proposed menu (T10) is changed (an item moved up and
 *   renamed) and kept; the menu goes at the top of both pages, and the finished card comes up.
 *
 * Every word a test looks for on a card comes from the engine side: each card is read in
 * Node from the same saved state, through the question's run.
 *
 * Keys: Tab (Alt+Tab in WebKit) moves focus; Enter presses a button or sends the card;
 * the arrow keys move along the page tabs.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { Engine, type EngineSnapshot } from '../src/engine/engine';
import { finishedCard, type Card, type ItemsControl } from '../src/templates';
import { atEachWidth, expectNoAxeFindings, openAt } from './support/helpers';

function stateOf(name: string): EngineSnapshot {
  return JSON.parse(readFileSync(join(import.meta.dirname, 'states', `${name}.state.json`), 'utf8')) as EngineSnapshot;
}

/** The first card of the question a saved state is at. */
function firstCard(name: string): Card {
  const q = Engine.load(stateOf(name)).nextQuestion();
  const step = q?.run?.([]);
  if (step === undefined || !('card' in step)) throw new Error(`${name}: no card`);
  return step.card;
}

const FINISHED = finishedCard(stateOf('b5-views-first-page').doc);

function dialog(page: Page): Locator {
  return page.getByRole('dialog');
}

/**
 * The Views lane, found by its id. In Firefox (Playwright 1.65), a locator query on the
 * lane's region or on the diagram, after the finished card closes, makes the next axe scan
 * crash the page; queries inside the lane do not.
 */
function lane(page: Page): Locator {
  return page.locator('#views');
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

/** Replaces the text of the focused line by keys. */
async function retype(page: Page, text: string): Promise<void> {
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type(text);
}

/** The finished card is up, centered, then Close takes it away. */
async function finishAndClose(page: Page): Promise<void> {
  const card = dialog(page);
  await expect(card.getByRole('heading', { name: FINISHED.heading })).toBeVisible();
  await expect(card.getByText(FINISHED.sentence)).toBeVisible();
  await expect(page.locator('#card')).toHaveAttribute('data-place', 'centered');
  await expect(page.locator('#workspace')).toHaveAttribute('data-card', '');
  await expectNoAxeFindings(page);
  await tabTo(page, card.getByRole('button', { name: FINISHED.close }));
  await page.keyboard.press('Enter');
  await expect(card).toBeHidden();
  await expect(page.locator('#workspace')).not.toHaveAttribute('data-card');
  // The map can be used once the fade back from muted has come to rest (read in the page,
  // for the Firefox crash noted at `lane`).
  await expect.poll(() => page.evaluate(() => document.getElementById('diagram')?.inert)).toBe(false);
}

/** The names on a page's rows, top to bottom. */
function rowNames(page: Page): Locator {
  return lane(page).locator('.view .row .ttl');
}

atEachWidth((width) => {
  test('the page card names the one page; the Views lane draws it; the finished card follows', async ({ page }) => {
    const card = firstCard('b5-views-first-page');
    const line = card.controls[0]!;
    if (line.kind !== 'line') throw new Error('the page card has no line');

    await openAt(page, 'b5-views-first-page');
    await expect(dialog(page).getByRole('heading', { name: card.prompt })).toBeVisible();
    await expect(dialog(page).getByText(card.explanation!)).toBeVisible();
    await expect(lane(page)).toHaveClass(/is-active/);
    const name = dialog(page).getByRole('textbox', { name: line.label });
    await expect(name).toHaveValue(line.prefill!);
    await expectNoAxeFindings(page);

    await tabTo(page, name);
    await retype(page, 'My list');
    await page.keyboard.press('Enter');

    // The page's order is asked next (experiment-log entry 32), and kept as it is.
    await expect(dialog(page).getByRole('heading', { name: /^Here's the order the parts sit in on My list\./ })).toBeVisible();
    await tabTo(page, dialog(page).getByRole('button', { name: 'Next', exact: true }));
    await page.keyboard.press('Enter');

    await finishAndClose(page);
    await expect(lane(page).getByRole('tab', { name: 'My list', selected: true })).toBeVisible();
    await expect(rowNames(page)).toHaveText(['Add-item form', 'Item list']);
    // The toggle starts at tablet, and at mobile on a phone (§ 1 item 12).
    const sizes = { tablet: 'tablet · 640 to 1023px', mobile: 'mobile · below 640px' } as const;
    const [first, then] = width < 1024 ? (['mobile', 'tablet'] as const) : (['tablet', 'mobile'] as const);
    await expect(lane(page).locator('.view')).toHaveAttribute('data-device', first);
    await expect(lane(page).getByText(sizes[first])).toBeVisible();
    await expectNoAxeFindings(page);

    // The device toggle previews width only: the rows stay as they are.
    const other = lane(page).getByRole('button', { name: then });
    await tabTo(page, other);
    await page.keyboard.press('Enter');
    await expect(other).toHaveAttribute('aria-pressed', 'true');
    await expect(lane(page).locator('.view')).toHaveAttribute('data-device', then);
    await expect(lane(page).getByText(sizes[then])).toBeVisible();
    await expect(rowNames(page)).toHaveText(['Add-item form', 'Item list']);
    await expectNoAxeFindings(page);
  });

  test('the proposed menu, changed by keys and kept, goes on both pages; the finished card follows', async ({ page }) => {
    const card = firstCard('b5-views-menu');
    const items = card.controls[0] as ItemsControl;
    const [list, add] = items.items;

    await openAt(page, 'b5-views-menu');
    const menu = dialog(page);
    await expect(menu.getByRole('heading', { name: card.prompt })).toBeVisible();
    await expect(menu.getByRole('list', { name: items.label }).getByRole('listitem')).toHaveCount(2);
    await expect(lane(page).getByRole('tab')).toHaveText(['My list', 'Add an item']);
    await expectNoAxeFindings(page);

    // “Add an item” moved to the top of the menu, and its label shortened.
    await tabTo(page, menu.getByRole('button', { name: add!.up }));
    await page.keyboard.press('Enter');
    await expect(menu.getByRole('listitem').first()).toContainText(add!.name);
    await expect(menu.getByRole('button', { name: add!.down })).toBeFocused();
    await tabTo(page, menu.getByRole('textbox', { name: add!.name }));
    await retype(page, 'Add');
    await expectNoAxeFindings(page);
    await page.keyboard.press('Enter');

    await finishAndClose(page);
    // The menu is the top row of each page.
    await expect(rowNames(page)).toHaveText(['Menu', 'Item list']);
    await tabTo(page, lane(page).getByRole('tab', { name: list!.name }));
    await page.keyboard.press('ArrowRight');
    await expect(lane(page).getByRole('tab', { name: add!.name, selected: true })).toBeFocused();
    await expect(lane(page).getByText(`${add!.name} · page`)).toBeVisible();
    await expect(rowNames(page)).toHaveText(['Menu', 'Add-item form']);
    await expectNoAxeFindings(page);
  });
});
