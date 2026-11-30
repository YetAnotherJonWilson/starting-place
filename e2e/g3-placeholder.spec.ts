/**
 * Stage 4 task G3: a person not signed in makes the app's first new data type
 * (`builder/ui-spec.md` § 1 item 11 and § 6 item 15, in appspec-design). The app draws its
 * placeholder segment once and keeps it in the document, and the notice shows once, in the
 * banner, without stopping the work.
 *
 * From the saved state just before T7, signed out: several, then the name. Keys: Tab (Alt+Tab
 * in WebKit), the arrow keys in a list, typing, Enter on a button.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import type { EngineSnapshot } from '../src/engine/engine';
import { CARD_WORDS, HEADER_WORDS } from '../src/templates/page-words';
import { placeholderNotice } from '../src/templates/placeholder-words';
import { atEachWidth, expectNoAxeFindings, openAt } from './support/helpers';

const WORDS = placeholderNotice('Grocery item');
const dialog = (page: Page): Locator => page.getByRole('dialog');
const banner = (page: Page): Locator => page.locator('#banner');

/** Tab, or Option-Tab in WebKit: by default Safari's Tab skips radios and buttons. */
function tabKey(): string {
  return test.info().project.name === 'webkit' ? 'Alt+Tab' : 'Tab';
}

/** Tab to `target`, or Shift+Tab (`back`) for one earlier on the page, as the banner is. */
async function tabTo(page: Page, target: Locator, back = false): Promise<void> {
  await expect(target).toBeVisible();
  const key = back ? `Shift+${tabKey()}` : tabKey();
  for (let presses = 0; presses < 80; presses++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press(key);
  }
  throw new Error(`${key} never reached ${target.toString()}`);
}

async function press(page: Page, target: Locator): Promise<void> {
  await tabTo(page, target);
  await page.keyboard.press('Enter');
}

async function pageSnapshot(page: Page): Promise<EngineSnapshot> {
  return page.evaluate(async () => {
    const entry: string = '/src/ui/main.ts';
    const mod = await import(/* @vite-ignore */ entry);
    return JSON.parse(JSON.stringify(mod.snapshot())) as EngineSnapshot;
  });
}

/** Several, then the name: the type is made. */
async function makeType(page: Page): Promise<void> {
  const several = dialog(page).getByRole('radio', { name: /^\s*Several/ });
  await tabTo(page, dialog(page).locator('input[type="radio"]').first());
  for (let presses = 0; presses < 4 && !(await several.evaluate((el) => el === document.activeElement)); presses++) {
    await page.keyboard.press('ArrowDown');
  }
  if (!(await several.isChecked())) await page.keyboard.press('Space');
  await press(page, dialog(page).getByRole('button', { name: 'Next', exact: true }));
  const name = dialog(page).getByRole('textbox', { name: 'Name', exact: true });
  await tabTo(page, name);
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('Grocery item');
  await press(page, dialog(page).getByRole('button', { name: 'Next', exact: true }));
  await expect(dialog(page).getByRole('textbox', { name: 'Field name', exact: true })).toBeVisible();
}

atEachWidth(() => {
  test('the first new data type draws the placeholder once, and the notice shows once', async ({ page }) => {
    await openAt(page, 'b1-data-before-t7');
    await expect(banner(page)).toBeHidden();
    expect((await pageSnapshot(page)).doc.app?.unpublishedSegment).toBeUndefined();

    await makeType(page);
    await expect(banner(page)).toBeVisible();
    await expect(banner(page)).toHaveAttribute('data-tone', 'warn');
    await expect(banner(page)).toContainText(WORDS.sentence);
    await expect(banner(page)).toContainText(WORDS.detail);
    await expectNoAxeFindings(page);
    const segment = (await pageSnapshot(page)).doc.app?.unpublishedSegment;
    expect(segment).toMatch(/^[a-z][a-z0-9]{15}$/);

    // The card is still there: the notice does not stop the work.
    await expect(dialog(page).getByRole('textbox', { name: 'Field name', exact: true })).toBeVisible();
    // The card holds the focus (§ 1 item 5), so by keys the notice is put away with the dialog paused.
    await press(page, dialog(page).getByRole('button', { name: CARD_WORDS.pause, exact: true }));
    await tabTo(page, banner(page).getByRole('button', { name: WORDS.action, exact: true }), true);
    await page.keyboard.press('Enter');
    await expect(banner(page)).toBeHidden();
    await press(page, page.getByRole('button', { name: HEADER_WORDS.resume, exact: true }));

    // Back past the type and make it again: the same segment, and no second notice.
    await press(page, dialog(page).getByRole('button', { name: CARD_WORDS.back, exact: true }));
    await press(page, dialog(page).getByRole('button', { name: CARD_WORDS.back, exact: true }));
    await makeType(page);
    expect((await pageSnapshot(page)).doc.app?.unpublishedSegment).toBe(segment);
    await expect(banner(page)).toBeHidden();
    await expectNoAxeFindings(page);
  });
});
