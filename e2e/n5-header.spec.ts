/**
 * Task N5: the signed-in header, the saved mark, and saving through the whole page
 * (`builder/ui-spec.md` § 1 *Across every screen*, items 2, 10 and 13, § 3 items 5 and 9, § 7
 * item 1 point 3, in appspec-design; `notes/stage3-inventory.md` N2 and N5 in
 * appspec-design). With the fake repo (`src/net/fake.ts`), by keys alone, an axe scan at
 * each state, at both widths. Every word comes from `src/templates/page-words.ts`,
 * `src/templates/landing-words.ts` or the repo's and the fake's own.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import type { EngineSnapshot } from '../src/engine/engine';
import { FAKE_WORDS, type FakeCall } from '../src/net/fake';
import { WORDS } from '../src/net/repo';
import { LANDING_WORDS as L } from '../src/templates/landing-words';
import { BANNER_WORDS, CARD_WORDS, HEADER_WORDS, SAVE_WORDS as S } from '../src/templates/page-words';
import { PRIVACY_WORDS } from '../src/templates/privacy-words';
import { atEachWidth, expectNoAxeFindings } from './support/helpers';
import {
  FAKE_HANDLE,
  fakeRepoConfig,
  fakeRepoLog,
  installBrowserApp,
  installFakeRepo,
  keptBrowserApp,
  savedRecordOf,
  setFakeFailures,
} from './support/fake-repo';

const HELD = 'A reading log with a line about each book';
/** A saved state whose card takes a skip, and Back after it. */
const SKIPPABLE = 'c-before-grouping';

function tabKey(): string {
  return test.info().project.name === 'webkit' ? 'Alt+Tab' : 'Tab';
}

async function tabTo(page: Page, target: Locator, back = false): Promise<void> {
  await expect(target).toBeVisible();
  for (let presses = 0; presses < 60; presses++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press(back ? `Shift+${tabKey()}` : tabKey());
  }
  throw new Error(`Tab never reached ${target.toString()}`);
}

async function press(page: Page, target: Locator, back = false): Promise<void> {
  await tabTo(page, target, back);
  await page.keyboard.press('Enter');
}

const header = (page: Page): Locator => page.locator('#page-header');
const mark = (page: Page): Locator => header(page).locator('.save-mark');
const pop = (page: Page): Locator => page.locator('.save-pop');
const dialog = (page: Page): Locator => page.locator('#card');
const sheet = (page: Page): Locator => page.locator('#sheet');
const banner = (page: Page): Locator => page.locator('#banner');
const cardButton = (page: Page, name: string): Locator => dialog(page).getByRole('button', { name, exact: true });

/** The puts the page made so far. */
async function puts(page: Page): Promise<FakeCall[]> {
  return (await fakeRepoLog(page)).filter((c) => c.call === 'put');
}

/** The builder's snapshot, through the page's own module. */
async function pageSnapshot(page: Page): Promise<EngineSnapshot> {
  return page.evaluate(async () => {
    const entry: string = '/src/ui/main.ts';
    const mod = await import(/* @vite-ignore */ entry);
    return JSON.parse(JSON.stringify(mod.snapshot())) as EngineSnapshot;
  });
}

/** Another session saves the record: the fake's copy changes under this one. */
async function changeElsewhere(page: Page, key: string): Promise<void> {
  await page.evaluate(async (k) => {
    const entry: string = '/src/net/fake.ts';
    const fake = await import(/* @vite-ignore */ entry);
    const repo = fake.fakeRepo();
    const got = await repo.get(k);
    await repo.put(k, got.record);
  }, key);
}

/** The stored value of a record in the fake, as the page's module holds it. */
async function storedDoc(page: Page, key: string): Promise<unknown> {
  return page.evaluate(async (k) => {
    const entry: string = '/src/net/fake.ts';
    const fake = await import(/* @vite-ignore */ entry);
    const got = await fake.fakeRepo().get(k);
    return got.record?.document;
  }, key);
}

/** Leaving the page now would ask: the page's own handler cancels `beforeunload`. */
async function leaveAsks(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  });
}

/** Skip then Back: two changes, one after the other. */
async function skipAndBack(page: Page): Promise<void> {
  await press(page, cardButton(page, CARD_WORDS.skip));
  await press(page, cardButton(page, CARD_WORDS.back));
}

/** Signed in at an app of the repo, `/build/k1`, the builder open on it. */
async function openRepoApp(page: Page, options: { delayMs?: number } = {}): Promise<void> {
  await installFakeRepo(page, fakeRepoConfig({ signedIn: true, apps: { k1: SKIPPABLE }, ...options }));
  await page.goto('/build/k1');
  await expect(dialog(page)).toBeVisible();
  await expect(mark(page)).toHaveText(S.mark.saved);
}

/** Opens ☰ by keys and gives back its menu. */
async function openMenu(page: Page): Promise<Locator> {
  await press(page, header(page).getByRole('button', { name: HEADER_WORDS.menu }), true);
  const menu = header(page).getByRole('menu', { name: HEADER_WORDS.menu });
  await expect(menu).toBeVisible();
  return menu;
}

atEachWidth(() => {
  test('signed in, a new app is saved the moment the builder opens, and the address names it', async ({ page }) => {
    await installFakeRepo(page, fakeRepoConfig());
    await page.goto('/');
    await press(page, sheet(page).getByRole('button', { name: new RegExp(`^${L.appDoor}`) }));
    await page.keyboard.type(HELD);
    await press(page, sheet(page).getByRole('button', { name: L.next, exact: true }));
    await expect(sheet(page).getByRole('combobox', { name: L.handleLabel })).toBeFocused();
    await page.keyboard.type(FAKE_HANDLE);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/build\/fakekey\d+$/);
    const key = new URL(page.url()).pathname.split('/').pop()!;
    await expect(mark(page)).toHaveText(S.mark.saved);
    expect((await fakeRepoLog(page)).filter((c) => c.call === 'create')).toEqual([{ call: 'create', key, outcome: 'ok' }]);
    await expect(header(page).locator('a.header-back')).toHaveAttribute('href', '/');
    await expect(header(page).locator('a.header-back')).toHaveText(`←${S.dashboard}`);
    await expect(header(page).locator('.header-handle')).toHaveText(FAKE_HANDLE);
    await expect(header(page).locator('.header-sign-in')).toBeHidden();
    // The address finds the record. The axe scan is of the page loaded afresh: in Playwright's
    // Firefox a scan right after the landing's cards crashed the page (build-log entry 14).
    await page.reload();
    await expect(page).toHaveURL(new RegExp(`/build/${key}$`));
    await expect(dialog(page)).toBeVisible();
    await expect(mark(page)).toHaveText(S.mark.saved);
    await expectNoAxeFindings(page);
  });

  test('a burst of changes is one write, a moment after the last; Saved says so in its popover', async ({ page }) => {
    await openRepoApp(page);
    expect(await leaveAsks(page)).toBe(false);
    await skipAndBack(page);
    await expect(mark(page)).toHaveText(S.mark.saving);
    expect(await leaveAsks(page)).toBe(true);
    await expectNoAxeFindings(page);
    await expect(mark(page)).toHaveText(S.mark.saved);
    expect(await puts(page)).toEqual([{ call: 'put', key: 'k1', swapCid: expect.any(String), outcome: 'ok' }]);
    expect(await leaveAsks(page)).toBe(false);
    expect(await storedDoc(page, 'k1')).toEqual((await pageSnapshot(page)).doc);
    // The mark is a button: its popover says what Saved means. Pause first: a card holds the header.
    await press(page, cardButton(page, CARD_WORDS.pause));
    await press(page, mark(page), true);
    await expect(pop(page)).toBeVisible();
    await expect(pop(page)).toHaveText(S.saved);
    await expectNoAxeFindings(page);
    await page.keyboard.press('Escape');
    await expect(pop(page)).toBeHidden();
    await expect(mark(page)).toBeFocused();
  });

  test('a save that cannot reach the server: Unable to save, the banner with Try now, Retry in the popover', async ({ page }) => {
    await openRepoApp(page);
    await setFakeFailures(page, { put: 'network' });
    await skipAndBack(page);
    await expect(mark(page)).toHaveText(S.mark.unable);
    await expect(banner(page)).toContainText(BANNER_WORDS.offline.sentence);
    await expect(banner(page).getByRole('button', { name: BANNER_WORDS.offline.action })).toBeVisible();
    expect(await leaveAsks(page)).toBe(true);
    await expectNoAxeFindings(page);
    await press(page, cardButton(page, CARD_WORDS.pause));
    await press(page, mark(page), true);
    await expect(pop(page)).toContainText(S.network);
    await expect(pop(page)).toContainText(WORDS.network);
    const retry = pop(page).getByRole('button', { name: S.retry, exact: true });
    await expect(retry).toBeFocused();
    await expectNoAxeFindings(page);
    // Still unreachable: the mark stays.
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await puts(page)).length).toBe(2);
    await expect(mark(page)).toHaveText(S.mark.unable);
    await setFakeFailures(page, {});
    await page.keyboard.press('Enter');
    await expect(mark(page)).toHaveText(S.mark.saved);
    await expect(banner(page)).toBeHidden();
    expect(await leaveAsks(page)).toBe(false);
    await expectNoAxeFindings(page);
  });

  test('the banner’s Try now saves again', async ({ page }) => {
    await openRepoApp(page);
    await setFakeFailures(page, { put: 'network' });
    await skipAndBack(page);
    await expect(mark(page)).toHaveText(S.mark.unable);
    await setFakeFailures(page, {});
    await press(page, cardButton(page, CARD_WORDS.pause));
    await press(page, banner(page).getByRole('button', { name: BANNER_WORDS.offline.action }));
    await expect(mark(page)).toHaveText(S.mark.saved);
    await expect(banner(page)).toBeHidden();
  });

  test('an app too large to save: Unable to save, its size the reason, no banner', async ({ page }) => {
    await openRepoApp(page);
    await setFakeFailures(page, { put: 'too-large' });
    await skipAndBack(page);
    await expect(mark(page)).toHaveText(S.mark.unable);
    await expect(banner(page)).toBeHidden();
    await press(page, cardButton(page, CARD_WORDS.pause));
    await press(page, mark(page), true);
    await expect(pop(page)).toContainText(S.unable);
    await expect(pop(page)).toContainText(WORDS.tooLarge(612));
    await expectNoAxeFindings(page);
  });

  test('changed elsewhere: the popover opens by itself; Reload replaces the workspace with the repo’s copy', async ({ page }) => {
    await openRepoApp(page);
    const before = (await pageSnapshot(page)).doc;
    await changeElsewhere(page, 'k1');
    await press(page, cardButton(page, CARD_WORDS.skip));
    await expect(mark(page)).toHaveText(S.mark['changed-elsewhere']);
    await expect(pop(page)).toBeVisible();
    await expect(pop(page)).toBeFocused();
    await expect(pop(page)).toContainText(S.changedElsewhere);
    await expect(pop(page)).toContainText(WORDS.changedElsewhere);
    expect(await leaveAsks(page)).toBe(true);
    await expectNoAxeFindings(page);
    // Changes made now wait: nothing more is written until the person chooses.
    expect((await puts(page)).map((c) => c.outcome)).toEqual(['ok', 'changed-elsewhere']);
    await press(page, pop(page).getByRole('button', { name: S.reload, exact: true }));
    await expect(mark(page)).toHaveText(S.mark.saved);
    expect((await pageSnapshot(page)).doc).toEqual(before);
    await expect(dialog(page)).toBeVisible();
    await expectNoAxeFindings(page);
  });

  test('changed elsewhere: Overwrite saves this session’s copy over the repo’s', async ({ page }) => {
    await openRepoApp(page);
    await changeElsewhere(page, 'k1');
    await press(page, cardButton(page, CARD_WORDS.skip));
    await expect(mark(page)).toHaveText(S.mark['changed-elsewhere']);
    await press(page, pop(page).getByRole('button', { name: S.overwrite, exact: true }));
    await expect(mark(page)).toHaveText(S.mark.saved);
    const last = (await puts(page)).at(-1)!;
    expect(last).toEqual({ call: 'put', key: 'k1', outcome: 'ok' });
    expect(await storedDoc(page, 'k1')).toEqual((await pageSnapshot(page)).doc);
    await expectNoAxeFindings(page);
  });

  test('Save to PDS in ☰ saves now', async ({ page }) => {
    await openRepoApp(page);
    await press(page, cardButton(page, CARD_WORDS.pause));
    const menu = await openMenu(page);
    const save = menu.getByRole('menuitem', { name: HEADER_WORDS.saveToPds });
    await expect(save).toBeFocused();
    await expect(save).not.toHaveAttribute('aria-disabled', 'true');
    await expect(menu).not.toContainText(HEADER_WORDS.saveNeedsSignIn);
    await expectNoAxeFindings(page);
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await puts(page)).length).toBe(1);
    await expect(mark(page)).toHaveText(S.mark.saved);
  });

  test('not signed in: Saved in this browser, Save to PDS dimmed with its note, Sign in, and the app back after a reload', async ({
    page,
  }) => {
    await installFakeRepo(page, fakeRepoConfig());
    await page.goto('/build');
    await expect(dialog(page)).toBeVisible();
    await expect(mark(page)).toHaveText(S.mark['saved-in-browser']);
    await expect(header(page).getByRole('link', { name: S.dashboard })).toHaveCount(0);
    await expect(header(page).getByRole('button', { name: L.signIn, exact: true })).toBeVisible();
    await expectNoAxeFindings(page);
    const first = (await pageSnapshot(page)).session;
    // Answer the framing card, then come back.
    const card = dialog(page);
    await tabTo(page, card.getByRole('radio').first());
    await page.keyboard.press('Space');
    await press(page, cardButton(page, 'Next'));
    await expect.poll(async () => (await pageSnapshot(page)).session).not.toEqual(first);
    const answered = (await pageSnapshot(page)).doc;
    expect(await leaveAsks(page)).toBe(false);
    await page.reload();
    await expect(dialog(page)).toBeVisible();
    expect((await pageSnapshot(page)).doc).toEqual(answered);
    expect(await keptBrowserApp(page)).toMatchObject({ document: answered });
    expect((await fakeRepoLog(page)).filter((c) => c.call === 'put' || c.call === 'create')).toEqual([]);

    await press(page, cardButton(page, CARD_WORDS.pause));
    await press(page, mark(page), true);
    await expect(pop(page)).toHaveText(S.savedInBrowser);
    await page.keyboard.press('Escape');
    const menu = await openMenu(page);
    const save = menu.getByRole('menuitem', { name: HEADER_WORDS.saveToPds });
    await expect(save).toHaveAttribute('aria-disabled', 'true');
    await expect(save).toHaveAccessibleDescription(HEADER_WORDS.saveNeedsSignIn);
    await expect(menu.getByText(HEADER_WORDS.saveNeedsSignIn)).toBeVisible();
    await expectNoAxeFindings(page);
    await page.keyboard.press('Enter');
    await expect(menu).toBeVisible();
  });

  test('a returning visitor signs in: the app moves to the repo, the browser’s copy is cleared, the dashboard opens', async ({ page }) => {
    const record = savedRecordOf('h-at-t7');
    await installFakeRepo(page, fakeRepoConfig());
    await installBrowserApp(page, record);
    await page.goto('/');
    await expect(sheet(page)).toContainText(L.returningHint);
    await page.keyboard.type(FAKE_HANDLE);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/$/);
    await expect.poll(async () => (await fakeRepoLog(page)).filter((c) => c.call === 'create').length).toBe(1);
    expect(await keptBrowserApp(page)).toBeUndefined();
    await expect(page.locator('#workspace')).toBeHidden();
    await expect(sheet(page)).toBeVisible();
    const key = (await fakeRepoLog(page)).find((c) => c.call === 'create')!.key!;
    expect(await storedDoc(page, key)).toEqual(record.document);
    await expectNoAxeFindings(page);
  });

  test('the builder header’s Sign in: the returning visitor’s card over the app, Signing in while under way', async ({ page }) => {
    await installFakeRepo(page, fakeRepoConfig({ fail: { signIn: 'hang' } }));
    await installBrowserApp(page, savedRecordOf('h-at-t7'));
    await page.goto('/build');
    await expect(dialog(page)).toBeVisible();
    await press(page, cardButton(page, CARD_WORDS.pause));
    await press(page, header(page).getByRole('button', { name: L.signIn, exact: true }), true);
    await expect(sheet(page)).toContainText(L.returningHint);
    await expect(sheet(page).getByRole('combobox', { name: L.handleLabel })).toBeFocused();
    await page.keyboard.type(FAKE_HANDLE);
    await page.keyboard.press('Enter');
    await expect(header(page).locator('.header-sign-in')).toContainText(L.signingIn);
    await expectNoAxeFindings(page);
  });

  test('Sign out, the last entry of the handle’s menu, goes to the root, signed out', async ({ page }) => {
    await openRepoApp(page);
    await press(page, cardButton(page, CARD_WORDS.pause));
    await press(page, header(page).getByRole('button', { name: FAKE_HANDLE, exact: true }), true);
    const menu = header(page).getByRole('menu', { name: S.accountMenu });
    await expect(menu).toBeVisible();
    await expect(menu.getByRole('menuitem')).toHaveText([PRIVACY_WORDS.link, S.signOut]);
    await expect(menu.getByRole('menuitem', { name: PRIVACY_WORDS.link })).toBeFocused();
    await page.keyboard.press('End');
    await expect(menu.getByRole('menuitem', { name: S.signOut })).toBeFocused();
    await expectNoAxeFindings(page);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/$/);
    await expect(sheet(page).getByRole('heading', { name: L.doorsHeading })).toBeVisible();
    expect((await fakeRepoLog(page)).map((c) => c.call)).toContain('signOut');
    await expectNoAxeFindings(page);
  });

  test('the leave prompt asks only while saving or unable', async ({ page }) => {
    await openRepoApp(page, { delayMs: 800 });
    expect(await leaveAsks(page)).toBe(false);
    await press(page, cardButton(page, CARD_WORDS.skip));
    await expect(mark(page)).toHaveText(S.mark.saving);
    expect(await leaveAsks(page)).toBe(true);
    await expect(mark(page)).toHaveText(S.mark.saved, { timeout: 10_000 });
    expect(await leaveAsks(page)).toBe(false);
    await setFakeFailures(page, { put: 'refused' });
    await press(page, cardButton(page, CARD_WORDS.back));
    await expect(mark(page)).toHaveText(S.mark.unable, { timeout: 10_000 });
    expect(await leaveAsks(page)).toBe(true);
    await expect(banner(page)).toBeHidden();
    await press(page, cardButton(page, CARD_WORDS.pause));
    await press(page, mark(page), true);
    await expect(pop(page)).toContainText(FAKE_WORDS.refused);
  });

  test('signed in at the root, the dashboard’s header holds the handle and its menu, Sign out included', async ({ page }) => {
    await installFakeRepo(page, fakeRepoConfig({ signedIn: true }));
    await page.goto('/');
    const landingHeader = page.locator('#landing-header');
    const handle = landingHeader.getByRole('button', { name: FAKE_HANDLE, exact: true });
    await press(page, handle, true);
    const menu = landingHeader.getByRole('menu', { name: S.accountMenu });
    await page.keyboard.press('End');
    await expect(menu.getByRole('menuitem', { name: S.signOut })).toBeFocused();
    await expectNoAxeFindings(page);
    await page.keyboard.press('Enter');
    await expect(sheet(page).getByRole('heading', { name: L.doorsHeading })).toBeVisible();
    await expect(landingHeader.getByRole('button', { name: L.signIn, exact: true })).toBeVisible();
  });
});
