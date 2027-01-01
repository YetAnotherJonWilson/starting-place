/**
 * Task N3: the addresses, the landing's cards, the sign-in card and the not-found page
 * (`builder/ui-spec.md` § 1 items 1 and 2, § 3 item 9, § 7 items 1 and 4, in appspec-design;
 * `notes/stage3-inventory.md` N3 to N5 and `notes/build-log.md` entry 31 in
 * appspec-design). By keys alone, with an axe scan at each state, at both widths.
 *
 * Sign-in and the repo are the fakes of `src/net/fake.ts`, installed by `./support/fake-repo.ts`.
 * Every word comes from `src/templates/landing-words.ts`, the engine's templates, `FILE_WORDS`
 * or the fake's own.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { DriverSession } from '../src/driver/driver';
import type { EngineSnapshot } from '../src/engine/engine';
import { recordOf, type SavedRecord } from '../src/engine/record';
import { FILE_WORDS } from '../src/templates/file-words';
import { LANDING_WORDS as W } from '../src/templates/landing-words';
import { DASHBOARD_WORDS } from '../src/ui/dashboard/words';
import { atEachWidth, expectNoAxeFindings } from './support/helpers';
import { FAKE_HANDLE, HANDLE_SEARCH, fakeRepoConfig, installBrowserApp, installFakeRepo } from './support/fake-repo';
import { FAKE_WORDS } from '../src/net/fake';

function stateOf(name: string): EngineSnapshot {
  return JSON.parse(readFileSync(join(import.meta.dirname, 'states', `${name}.state.json`), 'utf8')) as EngineSnapshot;
}

const PARTWAY = stateOf('h-at-t7');
const PARTWAY_RECORD: SavedRecord = recordOf(PARTWAY);
const APP_NAME = PARTWAY.doc.app!.name;
const NEWER_RECORD = { ...PARTWAY_RECORD, version: 99 };
const NEWER = 'This app was saved by a newer version of the builder, which this one cannot open.';
const HELD = 'A list of the books I have read, with a line about each';

/** The engine's first two questions, as the driver asks them. */
const FIRST = (() => {
  const driver = DriverSession.start();
  const framing = driver.question()!;
  driver.answer(framing.choices![0]!.value);
  const naming = driver.question()!;
  return { framing, naming };
})();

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

/** Shift+Tab until `target` has focus: back up the page, to the header. */
async function tabBackTo(page: Page, target: Locator): Promise<void> {
  await expect(target).toBeVisible();
  for (let presses = 0; presses < 40; presses++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press(`Shift+${tabKey()}`);
  }
  throw new Error(`Shift+Tab never reached ${target.toString()}`);
}

async function press(page: Page, target: Locator): Promise<void> {
  await tabTo(page, target);
  await page.keyboard.press('Enter');
}

const sheet = (page: Page): Locator => page.locator('#sheet');
const landingHeader = (page: Page): Locator => page.locator('#landing-header');
const heading = (page: Page, name: string): Locator => sheet(page).getByRole('heading', { name, exact: true });
const button = (page: Page, name: string | RegExp): Locator =>
  sheet(page).getByRole('button', typeof name === 'string' ? { name, exact: true } : { name });
const handleBox = (page: Page): Locator => sheet(page).getByRole('combobox', { name: W.handleLabel });
const textBox = (page: Page): Locator => sheet(page).getByRole('textbox', { name: W.textHeading });
const dialog = (page: Page): Locator => page.getByRole('dialog');

async function pageSnapshot(page: Page): Promise<EngineSnapshot> {
  return page.evaluate(async () => {
    const entry: string = '/src/ui/main.ts';
    const mod = await import(/* @vite-ignore */ entry);
    return JSON.parse(JSON.stringify(mod.snapshot())) as EngineSnapshot;
  });
}

/** The opening card, by its doors. */
async function expectDoors(page: Page): Promise<void> {
  await expect(heading(page, W.doorsHeading)).toBeVisible();
  await expect(button(page, new RegExp(`^${W.pageDoor}`))).toBeVisible();
  await expect(button(page, new RegExp(`^${W.appDoor}`))).toContainText(W.appDoorHint);
}

/** From the doors through the text card to the app door's sign-in card, the answer typed. */
async function toAppSignIn(page: Page): Promise<void> {
  await press(page, button(page, new RegExp(`^${W.appDoor}`)));
  await expect(textBox(page)).toBeFocused();
  await page.keyboard.type(HELD);
  await press(page, button(page, W.next));
  await expect(heading(page, W.appHeading)).toBeVisible();
}

async function signInAs(page: Page, handle: string): Promise<void> {
  await expect(handleBox(page)).toBeFocused();
  await page.keyboard.type(handle);
  await press(page, button(page, W.signIn));
}

/** Answers the framing and name cards by keys, as test 15 does. */
async function answerFramingAndName(page: Page): Promise<void> {
  const card = dialog(page);
  await expect(card).toContainText(FIRST.framing.prompt);
  await tabTo(page, card.getByRole('radio', { name: new RegExp(`^\\s*${FIRST.framing.choices![0]!.label}`) }));
  await page.keyboard.press('Space');
  await press(page, card.getByRole('button', { name: 'Next', exact: true }));
  await expect(card).toContainText(FIRST.naming.prompt);
  await tabTo(page, card.getByRole('radio', { name: new RegExp(`^\\s*${FIRST.naming.choices![0]!.label}`) }));
  await page.keyboard.press('Space');
  await tabTo(page, card.getByRole('textbox', { name: FIRST.naming.partLabels!.name!, exact: true }));
  await page.keyboard.type('Reading Log');
  await press(page, card.getByRole('button', { name: FIRST.naming.buttonLabel!, exact: true }));
}

/** The held answer is the first answer, in Answers, and its card was never asked. */
async function expectHeldAnswer(page: Page): Promise<void> {
  await expect(page.getByRole('list', { name: 'Answers' }).getByRole('listitem').filter({ hasText: HELD })).toHaveCount(1);
  const snap = await pageSnapshot(page);
  expect(snap.doc.answers[0]?.text).toBe(HELD);
}

atEachWidth(() => {
  test('the root, not signed in: the opening card over the backdrop, the header with the name and Sign in', async ({ page }) => {
    await page.goto('/');
    await expectDoors(page);
    await expect(heading(page, W.doorsHeading)).toBeFocused();
    await expect(sheet(page)).toContainText(
      `${W.finePrintSignInBefore}${W.finePrintSignIn}${W.finePrintOpenBefore}${W.finePrintOpen}${W.finePrintAfter}`,
    );
    await expect(landingHeader(page)).toContainText(W.toolName);
    await expect(landingHeader(page).getByRole('button', { name: W.signIn, exact: true })).toBeVisible();
    await expect(page.locator('#workspace')).toBeHidden();
    await expect(sheet(page).getByText('Question 1')).toHaveCount(0);
    await expectNoAxeFindings(page);
  });

  test('the page door: its sign-in card has ← and Sign in only, and ← goes back to the doors', async ({ page }) => {
    await page.goto('/');
    await press(page, button(page, new RegExp(`^${W.pageDoor}`)));
    await expect(heading(page, W.pageHeading)).toBeVisible();
    await expect(sheet(page)).toContainText(W.pageLine);
    await expect(sheet(page)).toContainText(`${W.newBefore}${W.newLink}${W.newAfter}`);
    await expect(sheet(page).getByRole('link', { name: W.newLink })).toHaveAttribute('href', W.newHref);
    await expect(handleBox(page)).toBeFocused();
    await expect(handleBox(page)).toHaveAttribute('placeholder', W.handlePlaceholder);
    await expect(button(page, W.continueWithout)).toHaveCount(0);
    await expect(sheet(page).getByRole('button')).toHaveCount(2);
    await expectNoAxeFindings(page);
    await press(page, button(page, W.backToDoors));
    await expectDoors(page);
  });

  test('the app door: Question 1 with a rotating placeholder, Next only once something is typed', async ({ page }) => {
    await page.goto('/');
    await press(page, button(page, new RegExp(`^${W.appDoor}`)));
    await expect(heading(page, W.textHeading)).toBeVisible();
    await expect(sheet(page)).toContainText(W.questionLabel);
    await expect(textBox(page)).toBeFocused();
    await expectNoAxeFindings(page);
    const first = await textBox(page).getAttribute('placeholder');
    expect(W.placeholders).toContain(first);
    await expect.poll(() => textBox(page).getAttribute('placeholder'), { timeout: 8000 }).not.toBe(first);
    await expect(button(page, W.next)).toBeDisabled();
    await page.keyboard.type('   ');
    await expect(button(page, W.next)).toBeDisabled();
    await page.keyboard.type(HELD);
    await expect(button(page, W.next)).toBeEnabled();
    await press(page, button(page, W.backToDoors));
    await expectDoors(page);
  });

  test('the app door’s sign-in card: ← back to the text card with the answer still in it', async ({ page }) => {
    await page.goto('/');
    await toAppSignIn(page);
    await expect(sheet(page)).toContainText(W.appHint);
    await expect(button(page, W.continueWithout)).toBeVisible();
    await expect(sheet(page)).not.toContainText(HELD);
    await expectNoAxeFindings(page);
    await press(page, button(page, W.backToQuestion));
    await expect(textBox(page)).toHaveValue(HELD);
  });

  test('Continue without signing in: the builder at /build, one history entry, the framing and name cards, the held answer first', async ({
    page,
  }) => {
    await page.goto('/');
    const before = await page.evaluate(() => history.length);
    await toAppSignIn(page);
    await press(page, button(page, W.continueWithout));
    await expect(page).toHaveURL(/\/build$/);
    await expect(dialog(page)).toContainText(FIRST.framing.prompt);
    await expect(sheet(page)).toBeHidden();
    await expect(page.locator('#page-header')).toBeVisible();
    await expectNoAxeFindings(page);
    await answerFramingAndName(page);
    await expectHeldAnswer(page);
    expect(await page.evaluate(() => history.length)).toBe(before + 1);
    // The app is kept in the browser now, so the root shows the returning visitor's card.
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    await expect(heading(page, W.appHeading)).toBeVisible();
    await expect(sheet(page)).toContainText(W.returningHint);
  });

  test('signing in through the app door: "signing in" while under way, then the builder with the held answer', async ({ page }) => {
    await installFakeRepo(page, fakeRepoConfig({ fail: { signIn: 'hang' } }));
    await page.goto('/');
    await toAppSignIn(page);
    await signInAs(page, 'alice.test');
    const submit = sheet(page).locator('.sheet-row button.primary');
    await expect(submit).toContainText(W.signingIn);
    await expect(submit).toHaveAttribute('aria-disabled', 'true');
    await expect(handleBox(page)).toHaveValue('alice.test');
    await expectNoAxeFindings(page);
  });

  test('signed in through the app door, the builder opens with the framing and name cards, the held answer first', async ({ page }) => {
    await installFakeRepo(page, fakeRepoConfig());
    await page.goto('/');
    await toAppSignIn(page);
    await signInAs(page, 'alice.test');
    await expect(dialog(page)).toContainText(FIRST.framing.prompt);
    await expect(page).toHaveURL(/\/build\/fakekey\d+$/);
    await answerFramingAndName(page);
    await expectHeldAnswer(page);
  });

  test('a handle that does not resolve: the card back, the handle kept, the sentence under the box', async ({ page }) => {
    await installFakeRepo(page, fakeRepoConfig({ fail: { signIn: 'not-found' } }));
    await page.goto('/');
    await toAppSignIn(page);
    await signInAs(page, 'alice.bsky.socail');
    await expect(sheet(page)).toContainText(W.notFound);
    await expect(handleBox(page)).toHaveValue('alice.bsky.socail');
    await expect(handleBox(page)).toBeFocused();
    await expect(handleBox(page)).toHaveAccessibleDescription(W.notFound);
    await expect(button(page, W.continueWithout)).toBeVisible();
    await expectNoAxeFindings(page);
  });

  test('the handle box: empty after a sign-in, no handle kept; suggestions as you type; arrows and Enter pick', async ({ page }) => {
    await installFakeRepo(page, fakeRepoConfig());
    await page.route(`${HANDLE_SEARCH}*`, (route) =>
      route.fulfill({
        json: { actors: [{ handle: 'alice.bsky.social', displayName: 'Alice' }, { handle: 'alicia.example.com' }] },
      }),
    );
    // A list an earlier version kept is cleared, and signing in keeps nothing.
    await page.goto('/');
    await page.evaluate(() => localStorage.setItem('wizard.signedInHandles', JSON.stringify(['ali.kept.example'])));
    await page.goto('/');
    await toAppSignIn(page);
    expect(await page.evaluate(() => localStorage.getItem('wizard.signedInHandles'))).toBeNull();
    await expect(handleBox(page)).toHaveValue('');
    await signInAs(page, FAKE_HANDLE);
    await expect(dialog(page)).toContainText(FIRST.framing.prompt);
    expect(await page.evaluate((handle) => Object.keys(localStorage).filter((k) => localStorage.getItem(k)!.includes(handle)), FAKE_HANDLE)).toEqual([]);
    // Signed out (the fake's session is in sessionStorage), the card again.
    await page.evaluate(() => sessionStorage.clear());
    await page.goto('/');
    await toAppSignIn(page);
    await expect(handleBox(page)).toHaveValue('');
    await handleBox(page).pressSequentially('ali');
    const options = sheet(page).getByRole('option');
    await expect(options).toHaveText([/Alice\s*@alice\.bsky\.social/, /@alicia\.example\.com/]);
    await expect(handleBox(page)).toHaveAttribute('aria-expanded', 'true');
    await expectNoAxeFindings(page);
    await page.keyboard.press('ArrowDown');
    await expect(options.first()).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('Enter');
    await expect(handleBox(page)).toHaveValue('alice.bsky.social');
    await expect(options).toHaveCount(0);
    await expect(handleBox(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(handleBox(page)).toBeFocused();
    // Escape closes the list and leaves the card open.
    await handleBox(page).pressSequentially('x');
    await handleBox(page).fill('al');
    // Waited for inside the page: in Firefox a check that polls while the list is drawn crashes the
    // page once axe has scanned it (build-log entry 14).
    await page.waitForFunction(() => document.querySelector('.handle-option') !== null);
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    await expect(options.first()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(options).toHaveCount(0);
    await expect(handleBox(page)).toBeVisible();
  });

  for (const [failure, sentence] of [
    ['refused', W.refused],
    ['return-failed', W.returnFailed],
  ] as const) {
    test(`a sign-in that comes back ${failure}: the app door’s card again, the handle kept, the answer still held`, async ({ page }) => {
      await installFakeRepo(page, fakeRepoConfig({ fail: { signIn: failure } }));
      await page.goto('/');
      await toAppSignIn(page);
      await signInAs(page, 'alice.bsky.social');
      await expect(sheet(page)).toContainText(sentence);
      await expect(heading(page, W.appHeading)).toBeVisible();
      await expect(handleBox(page)).toHaveValue('alice.bsky.social');
      await expectNoAxeFindings(page);
      await press(page, button(page, W.backToQuestion));
      await expect(textBox(page)).toHaveValue(HELD);
    });
  }

  test('the fine print’s Sign in: the page door’s words, ← back to the doors; signed in, the dashboard', async ({ page }) => {
    await installFakeRepo(page, fakeRepoConfig());
    await page.goto('/');
    await press(page, button(page, W.finePrintSignIn));
    await expect(heading(page, W.pageHeading)).toBeVisible();
    await expect(sheet(page)).toContainText(W.pageLine);
    await expect(button(page, W.continueWithout)).toHaveCount(0);
    await expectNoAxeFindings(page);
    await press(page, button(page, W.backToDoors));
    await expectDoors(page);
    await press(page, button(page, W.finePrintSignIn));
    await signInAs(page, 'alice.test');
    await expect(heading(page, DASHBOARD_WORDS.shelfHeading)).toBeVisible();
    await expect(page).toHaveURL(/\/$/);
    await expectNoAxeFindings(page);
  });

  test('the header’s Sign in from the text card: ← goes back to the text card, the answer in it', async ({ page }) => {
    await page.goto('/');
    await press(page, button(page, new RegExp(`^${W.appDoor}`)));
    await page.keyboard.type(HELD);
    await tabBackTo(page, landingHeader(page).getByRole('button', { name: W.signIn, exact: true }));
    await page.keyboard.press('Enter');
    await expect(heading(page, W.pageHeading)).toBeVisible();
    await expectNoAxeFindings(page);
    await press(page, button(page, W.back));
    await expect(textBox(page)).toHaveValue(HELD);
  });

  test('Open it here: the file’s app behind the card with the returning hint; ← to the doors; Continue opens it at /build', async ({
    page,
  }) => {
    await page.goto('/');
    const open = async (): Promise<void> => {
      const chooser = page.waitForEvent('filechooser');
      await press(page, button(page, W.finePrintOpen));
      await (await chooser).setFiles({ name: 'grocery-list.appspec.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(PARTWAY.doc)) });
      await expect(heading(page, W.appHeading)).toBeVisible();
    };
    await open();
    await expect(sheet(page)).toContainText(W.returningHint);
    await expect(page.locator('#workspace')).toBeVisible();
    await expect(page.locator('#page-header')).toContainText(APP_NAME);
    expect(await page.locator('#workspace').evaluate((el) => (el as HTMLElement).inert)).toBe(true);
    await expectNoAxeFindings(page);
    await press(page, button(page, W.backToDoors));
    await expectDoors(page);
    await expect(page.locator('#workspace')).toBeHidden();
    await open();
    await press(page, button(page, W.continueWithout));
    await expect(page).toHaveURL(/\/build$/);
    await expect(sheet(page)).toBeHidden();
    await expect(page.locator('#page-header')).toContainText(APP_NAME);
    await expect(dialog(page)).toBeVisible();
    await expect(dialog(page)).not.toContainText(FIRST.framing.prompt);
    await expect(dialog(page)).not.toContainText(FIRST.naming.prompt);
    await expectNoAxeFindings(page);
  });

  test('Open it here with a file that will not open: the reason in place on the opening card', async ({ page }) => {
    await page.goto('/');
    const chooser = page.waitForEvent('filechooser');
    await press(page, button(page, W.finePrintOpen));
    await (await chooser).setFiles({ name: 'notes.json', mimeType: 'application/json', buffer: Buffer.from('not json') });
    await expect(sheet(page)).toContainText(FILE_WORDS.refusedHeading);
    await expect(sheet(page)).toContainText(FILE_WORDS.notJson);
    await expectDoors(page);
    await expectNoAxeFindings(page);
  });

  test('a returning visitor: the card at once over the saved app, no ←; Continue opens it with no framing or name cards', async ({
    page,
  }) => {
    await installFakeRepo(page, fakeRepoConfig());
    await installBrowserApp(page, PARTWAY_RECORD);
    await page.goto('/');
    await expect(heading(page, W.appHeading)).toBeVisible();
    await expect(sheet(page)).toContainText(W.returningHint);
    await expect(button(page, W.backToDoors)).toHaveCount(0);
    await expect(button(page, W.backToQuestion)).toHaveCount(0);
    await expect(page.locator('#page-header')).toContainText(APP_NAME);
    await expect(handleBox(page)).toBeFocused();
    await expectNoAxeFindings(page);
    await press(page, button(page, W.continueWithout));
    await expect(page).toHaveURL(/\/build$/);
    await expect(sheet(page)).toBeHidden();
    await expect(dialog(page)).toBeVisible();
    await expect(dialog(page)).not.toContainText(FIRST.framing.prompt);
    expect((await pageSnapshot(page)).doc).toEqual(PARTWAY.doc);
    await expectNoAxeFindings(page);
    await page.goBack();
    // Waits inside the page first: in Firefox, a locator check that polls while the page draws the
    // card crashes it once axe has scanned it (build-log entry 14).
    await page.waitForFunction((words) => document.querySelector('#sheet')?.textContent?.includes(words) === true, W.appHeading);
    await expect(heading(page, W.appHeading)).toBeVisible();
    await expect(sheet(page)).toContainText(W.returningHint);
  });

  test('a returning visitor whose sign-in comes back refused: the card again over the app, the handle kept', async ({ page }) => {
    await installFakeRepo(page, fakeRepoConfig({ fail: { signIn: 'refused' } }));
    await installBrowserApp(page, PARTWAY_RECORD);
    await page.goto('/');
    await signInAs(page, 'alice.bsky.social');
    await expect(sheet(page)).toContainText(W.refused);
    await expect(sheet(page)).toContainText(W.returningHint);
    await expect(handleBox(page)).toHaveValue('alice.bsky.social');
    await expect(page.locator('#page-header')).toContainText(APP_NAME);
    await expectNoAxeFindings(page);
  });

  test('/build/<key> not signed in: "Sign in to open this app." with Sign in its one button; after sign-in the app opens', async ({
    page,
  }) => {
    await installFakeRepo(page, fakeRepoConfig({ apps: { '3lgrocery': PARTWAY_RECORD } }));
    await page.goto('/build/3lgrocery');
    await expect(heading(page, W.openHeading)).toBeVisible();
    await expect(sheet(page).getByRole('button')).toHaveCount(1);
    await expect(button(page, W.signIn)).toBeVisible();
    await expect(landingHeader(page)).toContainText(W.toolName);
    await expectNoAxeFindings(page);
    await signInAs(page, 'alice.test');
    await expect(page).toHaveURL(/\/build\/3lgrocery$/);
    await expect(page.locator('#page-header')).toContainText(APP_NAME);
    await expect(dialog(page)).toBeVisible();
    expect((await pageSnapshot(page)).doc).toEqual(PARTWAY.doc);
    await expectNoAxeFindings(page);
  });

  test('/build/<key> signed in with no such record: the not-found page', async ({ page }) => {
    await installFakeRepo(page, fakeRepoConfig({ signedIn: true }));
    await page.goto('/build/3lgone');
    await expect(heading(page, W.noPage)).toBeVisible();
    await expect(sheet(page).getByRole('link', { name: W.toRoot })).toHaveAttribute('href', '/');
    await expectNoAxeFindings(page);
  });

  test('/build/<key> signed in, a record that will not read: its reason, Download as-is, a link to the dashboard', async ({ page }) => {
    await installFakeRepo(page, fakeRepoConfig({ signedIn: true, apps: { '3lnewer': NEWER_RECORD } }));
    await page.goto('/build/3lnewer');
    await expect(heading(page, W.unreadableHeading)).toBeVisible();
    await expect(sheet(page)).toContainText(NEWER);
    await expect(sheet(page).getByRole('link', { name: W.toDashboard })).toHaveAttribute('href', '/');
    await expectNoAxeFindings(page);
    const download = page.waitForEvent('download');
    await press(page, button(page, W.downloadAsIs));
    const file = await download;
    expect(file.suggestedFilename()).toBe('3lnewer.json');
    expect(JSON.parse(readFileSync(await file.path(), 'utf8'))).toMatchObject(NEWER_RECORD);
  });

  test('/build/<key> signed in, the repo says it will not read: its reason and a link to the dashboard', async ({ page }) => {
    await installFakeRepo(page, fakeRepoConfig({ signedIn: true, apps: { '3lbad': PARTWAY_RECORD }, fail: { get: 'unreadable' } }));
    await page.goto('/build/3lbad');
    await expect(heading(page, W.unreadableHeading)).toBeVisible();
    await expect(sheet(page)).toContainText(FAKE_WORDS.unreadable);
    await expect(button(page, W.downloadAsIs)).toBeVisible();
    await expectNoAxeFindings(page);
  });

  test('an address nothing knows: the not-found page, its link back to the root', async ({ page }) => {
    await page.goto('/nowhere/at-all');
    await expect(heading(page, W.noPage)).toBeVisible();
    await expect(sheet(page).getByRole('heading')).toHaveCount(1);
    await expectNoAxeFindings(page);
    await press(page, sheet(page).getByRole('link', { name: W.toRoot }));
    await expect(page).toHaveURL(/\/$/);
    await expectDoors(page);
  });

  test('signed in at the root, or at /build, the dashboard', async ({ page }) => {
    await installFakeRepo(page, fakeRepoConfig({ signedIn: true }));
    await page.goto('/');
    await expect(heading(page, DASHBOARD_WORDS.shelfHeading)).toBeVisible();
    await expectNoAxeFindings(page);
    await page.goto('/build');
    await expect(heading(page, DASHBOARD_WORDS.shelfHeading)).toBeVisible();
    await expect(page).toHaveURL(/\/$/);
  });

  test('/build not signed in with nothing in the browser: a new app, its framing card first', async ({ page }) => {
    await page.goto('/build');
    await expect(dialog(page)).toContainText(FIRST.framing.prompt);
    await expect(sheet(page)).toBeHidden();
    await expectNoAxeFindings(page);
  });
});
