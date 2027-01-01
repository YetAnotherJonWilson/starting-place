/**
 * The phone layout (task P; `builder/ui-spec.md` § 1 item 12 and § 7 item 19): below 1024px
 * the workspace is an accordion of three panels with Generate pinned below, a card at the top
 * of its panel, the diagram stacked with its arrows running up and down, the toggle starting
 * at mobile; and every part of stage 2 fits the screen's width with no sideways scroll: the
 * header and its ☰ menu, the banners and the file notices, the selection with its ×, hover
 * text and inline forms, the data type's form, the incomplete list, Edit as text, the add
 * forms, and layout editing by taps (ui-26 phone B, ui-29 frame A). By keys alone, but for
 * the taps; scanned with axe at each state. At 1440px the same page has no accordion.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { FILE_WORDS } from '../src/templates/file-words';
import { LIST_WORDS, TEXT_WORDS } from '../src/templates/incomplete-words';
import { BANNER_WORDS, HEADER_WORDS } from '../src/templates/page-words';
import { PRIVACY_WORDS } from '../src/templates/privacy-words';
import { LAYOUT, MOVE } from '../src/ui/layout/words';
import { PHONE_WORDS } from '../src/ui/phone';
import { dialog, tabKey } from './support/cards';
import { atEachWidth, expectNoAxeFindings, openAt } from './support/helpers';
import { openPanel, panelToggle, type PanelName } from './support/phone';

const PANELS: PanelName[] = ['Answers', 'Requirements', PHONE_WORDS.diagram];

/** Presses Tab (Shift+Tab with `back`) until `target` has focus. */
async function tabUntil(page: Page, target: Locator, back = false): Promise<void> {
  await expect(target).toBeAttached();
  for (let presses = 0; presses < 150; presses++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press(back ? `Shift+${tabKey()}` : tabKey());
  }
  throw new Error(`Tab never reached ${target.toString()}`);
}

async function activate(page: Page, target: Locator): Promise<void> {
  await tabUntil(page, target);
  await page.keyboard.press('Enter');
}

/** The page does not scroll sideways, and each of `boxes` lies within the screen's width. */
async function expectFits(page: Page, ...boxes: Locator[]): Promise<void> {
  const [scroll, client] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  expect(scroll, 'the page scrolls sideways').toBeLessThanOrEqual(client!);
  for (const box of boxes) {
    const b = (await box.boundingBox())!;
    expect(b.x, `${box.toString()} starts off the screen`).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width, `${box.toString()} ends off the screen`).toBeLessThanOrEqual(client! + 0.5);
  }
}

/** Waits until the map can be used: a card closing leaves it out of reach while it settles. */
async function mapUsable(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(() => document.getElementById('diagram')?.closest('[inert]') === null && !document.getElementById('diagram')!.inert)).toBe(true);
}

/** The finished grocery list, its card closed: paused, the map in reach. */
async function openPaused(page: Page): Promise<void> {
  await openAt(page, 'p-grocery-done');
  await activate(page, dialog(page).getByRole('button', { name: 'Close', exact: true }));
  await expect(page.locator('#page-header')).toContainText(HEADER_WORDS.paused);
  await mapUsable(page);
}

/** The finished grocery list, then "Change something": the manual workflow. */
async function openManual(page: Page): Promise<void> {
  await openAt(page, 'p-grocery-done');
  await activate(page, dialog(page).getByRole('button', { name: 'Change something', exact: true }));
  await expect(page.locator('#page-header')).toContainText(HEADER_WORDS.manual);
  await mapUsable(page);
}

atEachWidth((width) => {
  const phone = width < 1024;

  test('the accordion: three panels, one open, the card at the top of its panel, Generate pinned below', async ({ page }) => {
    await openAt(page, 'p-at-t7');
    await expect(dialog(page)).toBeVisible();
    await expectNoAxeFindings(page);
    if (!phone) {
      // A large screen has no accordion: the headings are plain, the card beside its item.
      await expect(page.locator('.phone-toggle')).toHaveCount(0);
      await expect(page.getByRole('heading', { name: 'Answers', exact: true })).toBeVisible();
      await expect(page.locator('#card')).not.toHaveAttribute('data-side', 'none');
      return;
    }
    // The card asks about a data type: the diagram's panel is open, the others closed.
    for (const name of PANELS) {
      await expect(panelToggle(page, name)).toHaveAttribute('aria-expanded', String(name === PHONE_WORDS.diagram));
    }
    await expect(panelToggle(page, 'Requirements')).toContainText('2');
    await expect(page.locator('#requirements-list')).toBeHidden();
    // The card sits under the panel's head, above the panel's first region, the screen's width.
    const head = (await panelToggle(page, PHONE_WORDS.diagram).boundingBox())!;
    const card = (await page.locator('#card').boundingBox())!;
    const data = (await page.locator('#data').boundingBox())!;
    expect(card.y).toBeGreaterThanOrEqual(head.y + head.height - 1);
    expect(data.y).toBeGreaterThanOrEqual(card.y + card.height);
    await expectFits(page, page.locator('#card'));
    // Generate is pinned along the screen's foot.
    const corner = (await page.locator('#generate').boundingBox())!;
    expect(corner.x).toBe(0);
    expect(corner.width).toBe(width);
    expect(corner.y + corner.height).toBeCloseTo(800, 0);

    // Paused, a head opens its panel by keys and closes the others.
    await activate(page, dialog(page).getByRole('button', { name: 'Pause', exact: true }));
    await mapUsable(page);
    await expect(page.locator('#card')).toBeHidden();
    await openPanel(page, 'Requirements');
    await expect(page.getByRole('list', { name: 'Requirements' }).getByRole('listitem')).toHaveCount(2);
    await expect(panelToggle(page, PHONE_WORDS.diagram)).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('#data')).toBeHidden();
    await expectFits(page);
    await expectNoAxeFindings(page);

    // Resume brings the card back, and with it its panel.
    await activate(page, page.getByRole('button', { name: HEADER_WORDS.resume, exact: true }));
    await expect(dialog(page)).toBeVisible();
    await expect(panelToggle(page, PHONE_WORDS.diagram)).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('#requirements-list')).toBeHidden();
    await expectNoAxeFindings(page);
  });

  test('the diagram stacked: the containers side by side, the arrows running up and down, the toggle at mobile', async ({ page }) => {
    await openPaused(page);
    await expectFits(page, page.locator('#data'), page.locator('#components'), page.locator('#views'));
    await expect(page.locator('#views .devtoggle button.on')).toHaveText(phone ? 'mobile' : 'tablet');
    if (!phone) return;
    // Each arrow between a type and a tile under it leaves upright from one and meets the other upright.
    const type = (await page.locator('#data [data-type-id]').first().boundingBox())!;
    const tiles = page.locator('#components .map-tile');
    expect((await tiles.first().boundingBox())!.y).toBeGreaterThan(type.y + type.height);
    const paths = await page.locator('#diagram .map-arrow-line').evaluateAll((els) => els.map((el) => el.getAttribute('d')!));
    expect(paths.length).toBeGreaterThan(0);
    for (const d of paths) {
      const [x1, , c1x, , c2x, , x2] = d.match(/-?[\d.]+/g)!.map(Number);
      expect(c1x).toBeCloseTo(x1!, 3);
      expect(c2x).toBeCloseTo(x2!, 3);
    }
    // No thin trace lines on a phone, even with an item selected.
    await activate(page, page.locator('#components .map-tile').first());
    await expect(page.locator('#components .map-tile').first()).toHaveAttribute('aria-current', 'true');
    await expect(page.locator('.map-traces')).toBeHidden();
    await expectNoAxeFindings(page);
  });

  test('the header and its menu fit, in the manual workflow with its longest words', async ({ page }) => {
    await openManual(page);
    const header = page.locator('#page-header');
    await expect(header).toContainText(HEADER_WORDS.toDialog);
    await expectFits(page, header.getByRole('button', { name: HEADER_WORDS.toDialog }), header.getByRole('button', { name: HEADER_WORDS.menu }));
    // The name is not covered by the menu button.
    const name = (await header.locator('.header-name').boundingBox())!;
    const burger = (await header.getByRole('button', { name: HEADER_WORDS.menu }).boundingBox())!;
    expect(name.x + name.width).toBeLessThanOrEqual(burger.x);
    await activate(page, header.getByRole('button', { name: HEADER_WORDS.menu }));
    const menu = page.getByRole('menu');
    await expect(menu).toBeVisible();
    await expectFits(page, menu);
    await expectNoAxeFindings(page);
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    if (phone) {
      // The header stays at the top while the page scrolls.
      await page.mouse.wheel(0, 600);
      await expect.poll(async () => (await header.boundingBox())!.y).toBe(0);
    }
  });

  test('the banner and the file notice fit, the button under the sentence', async ({ page }) => {
    await openPaused(page);
    await page.evaluate(() => window.dispatchEvent(new Event('offline')));
    const banner = page.locator('#banner');
    await expect(banner).toContainText(BANNER_WORDS.offline.sentence);
    const button = banner.getByRole('button', { name: BANNER_WORDS.offline.action });
    await expectFits(page, banner, button);
    if (phone) {
      const sentence = (await banner.locator('.banner-message').boundingBox())!;
      expect((await button.boundingBox())!.y).toBeGreaterThanOrEqual(sentence.y + sentence.height - 1);
    }
    await expectNoAxeFindings(page);

    await activate(page, page.getByRole('button', { name: HEADER_WORDS.menu }));
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('menuitem', { name: HEADER_WORDS.openFile })).toBeFocused();
    await page.keyboard.press('Enter');
    // Found by CSS: in Firefox (Playwright 1.65) a role query here crashes the next axe scan
    // (build-log entry 14).
    const notice = page.locator('.file-notice');
    await expect(notice).toBeVisible();
    await expect(notice.locator('.file-notice-heading')).toHaveText(FILE_WORDS.replaceHeading);
    await expectFits(page, notice, notice.getByRole('button', { name: FILE_WORDS.cancel }));
    await expectNoAxeFindings(page);
  });

  test('selecting an item: its buttons, inline form, × and confirm, and the hover text fit', async ({ page }) => {
    await openPaused(page);
    await openPanel(page, 'Requirements');
    const second = page.locator('#requirements-list > li').nth(1);
    await activate(page, second);
    await expect(second).toHaveAttribute('aria-current', 'true');
    await activate(page, second.getByRole('button', { name: 'Change' }));
    const box = second.getByRole('textbox', { name: 'Requirement' });
    await expect(box).toBeFocused();
    await expectFits(page, second, box, second.getByRole('combobox', { name: 'Kind' }));
    await expectNoAxeFindings(page);
    await page.keyboard.press('Escape');

    const x = second.locator('.del-x');
    await tabUntil(page, x);
    await page.keyboard.press('Enter');
    const confirm = second.getByRole('group');
    await expect(confirm.getByRole('button', { name: 'Keep' })).toBeFocused();
    await expectFits(page, confirm);
    await page.keyboard.press(`Shift+${tabKey()}`);
    await page.keyboard.press('Enter');
    await expect(page.locator('#requirements-list > li')).toHaveCount(1);

    // A tile left marked: its hover text, shown on focus, lies within the screen.
    await openPanel(page, PHONE_WORDS.diagram);
    const tile = page.locator('#components .map-tile.is-dangling').last();
    await tabUntil(page, tile);
    const tip = tile.locator('.mark-tip');
    await expect(tip).toBeVisible();
    await expectFits(page, tip);
    await expectNoAxeFindings(page);
  });

  test('the data type’s form fits, its fields not in a box of their own', async ({ page }) => {
    await openPaused(page);
    await activate(page, page.locator('#data [data-type-id]').first());
    const form = page.locator('.type-form');
    await expect(form).toBeVisible();
    await expectFits(page, form);
    if (phone) await expect(form.locator('.type-form-rows')).toHaveCSS('max-height', 'none');
    await expectNoAxeFindings(page);
    await page.keyboard.press('Escape');
    await expect(form).toBeHidden();
  });

  test('the incomplete list and Edit as text fit', async ({ page }) => {
    await openAt(page, 'p-at-t7');
    await activate(page, dialog(page).getByRole('button', { name: 'Pause', exact: true }));
    await mapUsable(page);
    await activate(page, page.locator('#generate').getByRole('button', { name: 'Generate' }));
    const list = page.getByRole('dialog', { name: LIST_WORDS.title });
    await expect(list).toBeVisible();
    await expectFits(page, list);
    await expectNoAxeFindings(page);
    await page.keyboard.press('Escape');
    await expect(list).toBeHidden();

    await activate(page, page.getByRole('button', { name: HEADER_WORDS.menu }));
    await page.keyboard.press('End');
    await expect(page.getByRole('menuitem', { name: PRIVACY_WORDS.link })).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(page.getByRole('menuitem', { name: HEADER_WORDS.toManual })).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(page.getByRole('menuitem', { name: HEADER_WORDS.editAsText })).toBeFocused();
    await page.keyboard.press('Enter');
    const panel = page.getByRole('dialog', { name: TEXT_WORDS.title });
    await expect(panel).toBeVisible();
    await expectFits(page, panel, panel.getByRole('textbox', { name: TEXT_WORDS.box }));
    await expectNoAxeFindings(page);
  });

  test('the add forms and layout editing fit, by keys', async ({ page }) => {
    await openManual(page);
    for (const panel of PANELS) {
      await openPanel(page, panel);
      await expectFits(page, ...(await page.locator('#workspace .add-form:visible').all()));
    }
    await expectNoAxeFindings(page);
    // The tabs are one stop: Tab to the one shown, the arrows along them, Enter.
    const home = page.getByRole('tab', { name: 'Home', exact: true });
    await tabUntil(page, page.getByRole('tab', { selected: true }));
    for (let presses = 0; presses < 5 && !(await home.evaluate((el) => el === document.activeElement)); presses++) await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    await expect(home).toHaveAttribute('aria-selected', 'true');
    await expectFits(page, page.locator('#views .view'));
    // "+ col" runs down its strip at every width: as tall as the slot beside it.
    const colh = (await page.getByRole('button', { name: LAYOUT.addColumnLabel }).first().boundingBox())!;
    const slot = (await page.locator('#views .slot[data-path]').first().boundingBox())!;
    expect(colh.height).toBeGreaterThan(colh.width);
    expect(colh.height).toBeGreaterThanOrEqual(slot.height - 2);
    // A component moved by keys: picked up, the strips the view's width, put back.
    await activate(page, page.locator('#views .inst').first());
    await expect(page.locator('.movebar')).toContainText(MOVE.lineKeys);
    await expectFits(page, page.locator('.movebar'), page.locator('.land.cur'));
    await expectNoAxeFindings(page);
    await page.keyboard.press('Escape');
    await expect(page.locator('.movebar')).toBeHidden();
  });
});

test.describe('by taps on a phone', () => {
  test.use({ viewport: { width: 360, height: 800 }, hasTouch: true });

  test('a tile tapped shows Place; Place picks it up, the line pinned above Generate; a strip tapped puts it there', async ({ page }) => {
    await openManual(page);
    await page.getByRole('tab', { name: 'Grocery item details', exact: true }).tap();
    const tile = page.locator('#components .map-tile[data-component-id="c1"]');
    await tile.tap();
    const place = tile.getByRole('button', { name: MOVE.place });
    await expect(place).toBeVisible();
    await place.tap();
    await expect(page.locator('.movebar')).toContainText(MOVE.lineTaps);
    // The line sits right above Generate, the screen's width.
    const line = (await page.locator('.movebar').boundingBox())!;
    const generate = (await page.locator('#generate').getByRole('button', { name: 'Generate' }).boundingBox())!;
    expect(line.y + line.height).toBeLessThanOrEqual(generate.y);
    await expectFits(page, page.locator('.movebar'));
    await expectNoAxeFindings(page);
    const strip = page.locator('#views .land').last();
    await strip.scrollIntoViewIfNeeded();
    await strip.tap();
    await expect(page.locator('.movebar')).toBeHidden();
    await expect(page.locator('#views .inst[data-c="c1"]')).toHaveCount(1);
    await expectFits(page);
  });

  test('a slot tapped shows its × and nothing else does; a tap elsewhere hides it again', async ({ page }) => {
    await openManual(page);
    await page.getByRole('tab', { name: 'Home', exact: true }).tap();
    const slot = page.locator('#views .slot[data-path="[[0,0]]"]');
    const x = slot.locator('> .slot-x');
    await expect(x).toHaveCSS('opacity', '0');
    await expect(x).toHaveCSS('pointer-events', 'none');
    await slot.scrollIntoViewIfNeeded();
    await slot.tap({ position: { x: 4, y: 4 } });
    await expect(page.locator('#views .slot[data-path="[[0,0]]"]')).toHaveAttribute('data-tapped', '');
    await expect(x).toHaveCSS('opacity', '1');
    await expect(page.locator('#views .slot[data-path="[[1,0]]"] > .slot-x')).toHaveCSS('opacity', '0');
    await expectFits(page, x);
    await expectNoAxeFindings(page);
    // The × asks first, as on a large screen.
    await x.tap();
    await expect(page.locator('#views .del-confirm')).toBeVisible();
    await page.locator('#views .del-confirm').getByRole('button', { name: LAYOUT.keep }).tap();
    await expect(page.locator('#views .del-confirm')).toHaveCount(0);
    // A tap outside the view hides the buttons.
    await page.locator('#views .viewbar').tap({ position: { x: 2, y: 2 } });
    await expect(page.locator('#views .slot[data-tapped]')).toHaveCount(0);
    await expect(x).toHaveCSS('opacity', '0');
  });
});

test('at 390px nothing scrolls sideways either, in the dialog, paused and manual', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openAt(page, 'p-at-t7');
  await expect(dialog(page)).toBeVisible();
  await expectFits(page, page.locator('#card'));
  await openManual(page);
  for (const panel of PANELS) {
    await openPanel(page, panel);
    await expectFits(page);
  }
});
