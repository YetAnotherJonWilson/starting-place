/**
 * The privacy page and the links to it (build-log entry 82, in appspec-design): the same page signed in
 * or not, shown without asking who is signed in; a link on the opening card, on the sign-in card and in the
 * menus, each opening a new tab. By keys, with an axe scan, at both widths.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { LANDING_WORDS as L } from '../src/templates/landing-words';
import { PRIVACY_EMAIL, PRIVACY_WORDS as W } from '../src/templates/privacy-words';
import { atEachWidth, expectNoAxeFindings } from './support/helpers';
import { FAKE_HANDLE, fakeRepoConfig, fakeRepoLog, installFakeRepo } from './support/fake-repo';

const sheet = (page: Page): Locator => page.locator('#sheet');
const link = (within: Locator): Locator => within.getByRole('link', { name: W.link, exact: true });

/** Presses Enter on a link that opens a new tab, and checks the privacy page is there. */
async function opensPrivacy(page: Page, target: Locator, key = 'Enter'): Promise<void> {
  const opened = page.waitForEvent('popup');
  await target.press(key);
  const tab = await opened;
  await expect(tab).toHaveURL(/\/privacy$/);
  await expect(sheet(tab).getByRole('heading', { level: 2, name: W.heading, exact: true })).toBeVisible();
  await tab.close();
}

atEachWidth(() => {
  for (const signedIn of [false, true]) {
    test(`/privacy ${signedIn ? 'signed in' : 'not signed in'}: every part of the page, and nobody asked who is there`, async ({ page }) => {
      await installFakeRepo(page, fakeRepoConfig({ signedIn }));
      await page.goto('/privacy');
      await expect(page).toHaveTitle(W.title);
      await expect(sheet(page).getByRole('heading', { level: 2 })).toHaveText(W.heading);
      await expect(sheet(page).getByRole('heading', { level: 2 })).toBeFocused();
      await expect(sheet(page).getByRole('heading', { level: 3 })).toHaveText(W.sections.map((s) => s.heading));
      for (const text of [...W.intro, ...W.sections.flatMap((s) => s.body.flat()), W.changed]) await expect(sheet(page)).toContainText(text);
      const mails = sheet(page).getByRole('link', { name: PRIVACY_EMAIL });
      await expect(mails).toHaveCount(2);
      await expect(mails.first()).toHaveAttribute('href', `mailto:${PRIVACY_EMAIL}`);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'nothing runs off the side').toBe(true);
      expect(await fakeRepoLog(page)).toEqual([]);
      await expectNoAxeFindings(page);
      await sheet(page).getByRole('link', { name: L.toRoot }).press('Enter');
      await expect(page).toHaveURL(/\/$/);
    });
  }

  test('the opening card and the sign-in card link to it, in a new tab', async ({ page }) => {
    await installFakeRepo(page, fakeRepoConfig());
    await page.goto('/');
    await expect(sheet(page).getByRole('heading', { name: L.doorsHeading })).toBeVisible();
    await opensPrivacy(page, link(sheet(page)));
    await sheet(page).getByRole('button', { name: L.pageDoor }).press('Enter');
    const handle = sheet(page).getByRole('combobox', { name: L.handleLabel });
    await handle.fill('half.typed');
    await opensPrivacy(page, link(sheet(page)));
    await expect(handle).toHaveValue('half.typed');
  });

  test('signed in, the handle’s menu holds it, and Space opens it too', async ({ page }) => {
    await installFakeRepo(page, fakeRepoConfig({ signedIn: true }));
    await page.goto('/');
    const handle = page.locator('#landing-header').getByRole('button', { name: FAKE_HANDLE, exact: true });
    for (const key of ['Enter', 'Space']) {
      await handle.press('Enter');
      const item = page.locator('#landing-header').getByRole('menuitem', { name: W.link });
      await expect(item).toBeFocused();
      await opensPrivacy(page, item, key);
      await expect(item).toBeHidden();
    }
  });
});
