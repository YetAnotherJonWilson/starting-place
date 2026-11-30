/**
 * The order card (`notes/experiment-log.md` entry 32, in appspec-design), by keys alone, from
 * the saved state `p-order-at-order`: a grocery list whose two parts sit on the page Home.
 * The card lists the parts in the order they sit in; the second is moved up by its button,
 * the card is sent, the finished card follows, and the Views lane shows the new order.
 *
 * Every word the test looks for comes from the engine side: the card is read in Node from the
 * same saved state, through the question's run.
 *
 * Keys: Tab (Alt+Tab in WebKit) moves focus; Enter presses a button or sends the card.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { Engine, type EngineSnapshot } from '../src/engine/engine';
import { finishedCard, type Card, type ItemsControl } from '../src/templates';
import { atEachWidth, expectNoAxeFindings, openAt } from './support/helpers';

const STATE = JSON.parse(readFileSync(join(import.meta.dirname, 'states', 'p-order-at-order.state.json'), 'utf8')) as EngineSnapshot;

function firstCard(): Card {
  const step = Engine.load(STATE).nextQuestion()?.run?.([]);
  if (step === undefined || !('card' in step)) throw new Error('p-order-at-order: no card');
  return step.card;
}

const FINISHED = finishedCard(STATE.doc);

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

atEachWidth(() => {
  test('the order card moves a part up by keys; the page shows the new order', async ({ page }) => {
    const card = firstCard();
    const items = card.controls[0] as ItemsControl;
    const [add, list] = items.items;

    await openAt(page, 'p-order-at-order');
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: card.prompt })).toBeVisible();
    await expect(dialog.getByText(card.explanation!)).toBeVisible();
    const rows = dialog.getByRole('list', { name: items.label }).getByRole('listitem');
    await expect(rows).toHaveText([add!.name, list!.name].map((n) => new RegExp(n)));
    // No renaming: the list has no lines of text.
    await expect(dialog.getByRole('textbox')).toHaveCount(0);
    await expectNoAxeFindings(page);

    await tabTo(page, dialog.getByRole('button', { name: list!.up }));
    await page.keyboard.press('Enter');
    await expect(rows.first()).toContainText(list!.name);
    await expect(dialog.getByRole('button', { name: list!.down })).toBeFocused();
    await expectNoAxeFindings(page);

    await tabTo(page, dialog.getByRole('button', { name: card.button, exact: true }));
    await page.keyboard.press('Enter');

    await expect(dialog.getByRole('heading', { name: FINISHED.heading })).toBeVisible();
    await expectNoAxeFindings(page);
    await tabTo(page, dialog.getByRole('button', { name: FINISHED.close }));
    await page.keyboard.press('Enter');
    await expect(dialog).toBeHidden();
    await expect.poll(() => page.evaluate(() => document.getElementById('diagram')?.inert)).toBe(false);
    await expect(page.locator('#views .view .row .ttl')).toHaveText([list!.name, add!.name]);
    await expectNoAxeFindings(page);
  });
});
