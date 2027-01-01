/**
 * Whole-site walks across stage 3's pieces with the fake account (`src/net/fake.ts`), each
 * start to finish through real page loads, by keys alone, with an axe scan at each state, at
 * both widths (`notes/stage3-inventory.md`, appspec-design):
 *
 * - (a) not signed in: the landing, Create an app, the first answer, Continue without signing
 *   in, a grocery list described to the finished card; a reload reopens it at `/build`; the
 *   browser's back reaches the root, the returning visitor's card, which a reload keeps;
 *   Continue opens the same app, "Saved in this browser";
 * - (b) a returning visitor signs in from that card: the app moves to the repo and the
 *   browser's copy goes; the dashboard shows its tile; the tile opens `/build/<key>`; a burst
 *   of changes is one write; "Saved"; ← Dashboard; the tile's Last saved is the new one;
 * - (c) signed in: the landing skipped, the dashboard; New app creates its record at open, at
 *   `/build/<key>`; a reload restores the same app; the browser's back returns to the dashboard;
 * - (d) a save refused as changed elsewhere, Reload; and again, Overwrite; a reload shows the
 *   repo's copy is this session's;
 * - (e) `/build/<missing key>`, the not-found page; an unreadable record, its page with
 *   Download as-is; signed out at `/build/<key>`, "Sign in to open this app.", and after
 *   sign-in the app opens;
 * - (f) the page door, its card with no Continue, sign-in, the dashboard; an app deleted with
 *   its typed name; Sign out, the landing.
 *
 * The other session of (d) is the fake's own store written from the page, as a second tab's
 * save would write it. Every word comes from the templates, the dashboard's words, the repo's
 * or the fake's own.
 */
import { readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { DriverSession } from '../src/driver/driver';
import type { EngineSnapshot } from '../src/engine/engine';
import { FAKE_WORDS, type FakeCall } from '../src/net/fake';
import { WORDS } from '../src/net/repo';
import { finishedCard, type Card, type CardAnswer } from '../src/templates';
import { LANDING_WORDS as L } from '../src/templates/landing-words';
import { CARD_WORDS, SAVE_WORDS as S } from '../src/templates/page-words';
import { DASHBOARD_WORDS as D } from '../src/ui/dashboard/words';
import { answerCard, expectCard } from './support/cards';
import { atEachWidth, expectNoAxeFindings, withoutPlaceholder } from './support/helpers';
import {
  FAKE_HANDLE,
  fakeRepoConfig,
  fakeRepoLog,
  installBrowserApp,
  installFakeRepo,
  keptBrowserApp,
  savedRecordOf,
} from './support/fake-repo';

// ---------------------------------------------------------------------------
// The plan for (a), in Node
// ---------------------------------------------------------------------------

/** The landing's text card's answer, which the builder takes as the answer to T2. */
const HELD = 'Add items to my grocery list';

/** `e2e/29-whole-app-walks.spec.ts`'s grocery list, its first answer the held one. */
const GROCERY: CardAnswer[][] = [
  [{ fit: 'core' }],
  [{ name: 'Grocery list', description: '', archetype: 'do-led' }],
  [{ text: HELD }],
  [{ saved: 'yes' }, { who: 'user' }],
  [{ mode: 'one' }],
  [{ description: 'add an item to my list' }],
  [{ pick: { choice: 'new' } }],
  [{ several: true }],
  [{ name: 'Grocery item' }],
  [{ fieldName: 'name' }, { fieldType: 'text' }, { required: true }],
  [{ kind: 'manual' }],
  [{ done: true }],
  [{ pick: { choice: 'nothing-else' } }],
  [{ text: 'See what is on my list' }],
  [{ saved: 'yes' }, { who: 'app' }],
  [{ mode: 'one' }],
  [{ description: 'what is on my list' }],
  [{ pick: { choice: 'existing', dataTypeId: 'dt1' } }],
  [{ pick: { choice: 'nothing-else' } }, { from: 'self' }],
  [{ done: true }],
  [{ share: 'each' }],
  [{ realization: { realization: 'componentType', componentType: 'list' } }, { fit: 'fits' }],
  [{ open: true }, { detailViewName: 'Grocery item details' }],
  [],
  [{ realization: { realization: 'componentType', componentType: 'form' } }, { fit: 'fits' }],
  [{ viewName: 'Home' }],
  [{}], // the page's order, kept (build-log entry 32)
  [],
];

interface Question {
  templateId: string;
  cards: Card[];
  answers: CardAnswer[];
}

function plan(walk: CardAnswer[][]): { questions: Question[]; doc: EngineSnapshot['doc'] } {
  const driver = DriverSession.start();
  const questions: Question[] = [];
  for (const answers of walk) {
    const q = driver.question();
    if (q?.run === undefined) throw new Error(`${q?.templateId ?? 'no question'} has no cards`);
    const cards = answers.map((_, i) => {
      const step = q.run!(answers.slice(0, i));
      if (!('card' in step)) throw new Error(`${q.templateId} finished after ${i} cards`);
      return step.card;
    });
    expect(driver.answerCards(answers), q.templateId).toEqual({ accepted: true });
    questions.push({ templateId: q.templateId, cards, answers });
  }
  expect(driver.question(), 'no question is left').toBeUndefined();
  return { questions, doc: driver.state().snapshot.doc };
}

// ---------------------------------------------------------------------------
// Keys and the page
// ---------------------------------------------------------------------------

function tabKey(): string {
  return test.info().project.name === 'webkit' ? 'Alt+Tab' : 'Tab';
}

/** Tab (Shift+Tab with `back`) until `target` has focus. */
async function tabTo(page: Page, target: Locator, back = false): Promise<void> {
  await expect(target).toBeVisible();
  for (let presses = 0; presses < 80; presses++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press(back ? `Shift+${tabKey()}` : tabKey());
  }
  throw new Error(`Tab never reached ${target.toString()}`);
}

async function press(page: Page, target: Locator, back = false): Promise<void> {
  await tabTo(page, target, back);
  await page.keyboard.press('Enter');
}

const sheet = (page: Page): Locator => page.locator('#sheet');
const dialog = (page: Page): Locator => page.locator('#card');
const header = (page: Page): Locator => page.locator('#page-header');
const landingHeader = (page: Page): Locator => page.locator('#landing-header');
const mark = (page: Page): Locator => header(page).locator('.save-mark');
const pop = (page: Page): Locator => page.locator('.save-pop');
const sheetHeading = (page: Page, name: string): Locator => sheet(page).getByRole('heading', { name, exact: true });
const sheetButton = (page: Page, name: string | RegExp): Locator =>
  sheet(page).getByRole('button', typeof name === 'string' ? { name, exact: true } : { name });
const cardButton = (page: Page, name: string): Locator => dialog(page).getByRole('button', { name, exact: true });
const shelf = (page: Page): Locator => page.locator('.dashboard');
const tile = (page: Page, key: string): Locator => shelf(page).locator(`.shelf-tile[data-key="${key}"]`);

async function calls(page: Page, call: FakeCall['call']): Promise<FakeCall[]> {
  return (await fakeRepoLog(page)).filter((c) => c.call === call);
}

async function pageSnapshot(page: Page): Promise<EngineSnapshot> {
  const snapshot = await page.evaluate(async () => {
    const entry: string = '/src/ui/main.ts';
    const mod = await import(/* @vite-ignore */ entry);
    return JSON.parse(JSON.stringify(mod.snapshot())) as EngineSnapshot;
  });
  return { ...snapshot, doc: withoutPlaceholder(snapshot.doc) };
}

/** One record as the fake holds it now: its document and its "last saved". */
async function stored(page: Page, key: string): Promise<{ document: unknown; updatedAt: string } | undefined> {
  return page.evaluate(async (k) => {
    const entry: string = '/src/net/fake.ts';
    const fake = await import(/* @vite-ignore */ entry);
    const got = await fake.fakeRepo().get(k);
    return typeof got === 'object' && 'record' in got ? { document: got.record.document, updatedAt: got.updatedAt } : undefined;
  }, key);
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

/** The dashboard, its tiles listed. */
async function expectDashboard(page: Page): Promise<void> {
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: D.shelfHeading, exact: true })).toBeVisible();
  await expect(shelf(page)).toHaveAttribute('data-listed', '');
  await expect(sheetHeading(page, L.doorsHeading)).toHaveCount(0);
}

async function expectDoors(page: Page): Promise<void> {
  await expect(sheetHeading(page, L.doorsHeading)).toBeVisible();
  await expect(landingHeader(page).getByRole('button', { name: L.signIn, exact: true })).toBeVisible();
}

/** Types the handle in the sign-in card's box, focused, and signs in by Enter. */
async function signIn(page: Page): Promise<void> {
  const box = sheet(page).getByRole('combobox', { name: L.handleLabel });
  await expect(box).toBeFocused();
  await page.keyboard.type(FAKE_HANDLE);
  await page.keyboard.press('Enter');
}

/** Sign out from the handle's menu in `where`, a header. */
async function signOut(page: Page, where: Locator): Promise<void> {
  await press(page, where.getByRole('button', { name: FAKE_HANDLE, exact: true }), true);
  const menu = where.getByRole('menu', { name: S.accountMenu });
  await page.keyboard.press('End');
  await expect(menu.getByRole('menuitem', { name: S.signOut })).toBeFocused();
  await expectNoAxeFindings(page);
  await page.keyboard.press('Enter');
}

/** A saved state whose card takes a skip, and Back after it. */
const SKIPPABLE = 'c-before-grouping';
const SKIPPABLE_NAME = savedRecordOf(SKIPPABLE).document.app!.name;

atEachWidth(() => {
  test('(a) not signed in: the landing to the finished card, kept in the browser; the returning visitor’s card, Continue', async ({ page }) => {
    test.setTimeout(180_000);
    const p = plan(GROCERY);
    await installFakeRepo(page, fakeRepoConfig());
    await page.goto('/');
    await expectDoors(page);
    await expectNoAxeFindings(page);

    await press(page, sheetButton(page, new RegExp(`^${L.appDoor}`)));
    await expect(sheet(page).getByRole('textbox', { name: L.textHeading })).toBeFocused();
    await page.keyboard.type(HELD);
    await expectNoAxeFindings(page);
    await press(page, sheetButton(page, L.next));
    await expect(sheetHeading(page, L.appHeading)).toBeVisible();
    await expectNoAxeFindings(page);
    await press(page, sheetButton(page, L.continueWithout));
    await expect(page).toHaveURL(/\/build$/);

    // The held answer is T2's: its card is never shown.
    for (const q of p.questions) {
      if (q.templateId === 'T2' && q.answers[0]?.text === HELD) continue;
      for (const [i, card] of q.cards.entries()) {
        await expectCard(page, card);
        await expectNoAxeFindings(page);
        await answerCard(page, card, q.answers[i]!);
      }
    }
    const finished = finishedCard(p.doc);
    await expect(dialog(page).getByRole('heading', { name: finished.heading, exact: true })).toBeVisible();
    await expect(mark(page)).toHaveText(S.mark['saved-in-browser']);
    expect((await pageSnapshot(page)).doc).toEqual(p.doc);
    await expect.poll(async () => withoutPlaceholder(((await keptBrowserApp(page)) as { document?: unknown } | undefined)?.document)).toEqual(p.doc);
    await expectNoAxeFindings(page);

    // A reload at /build reopens the same app (§ 3 item 9).
    await page.reload();
    await expect(page).toHaveURL(/\/build$/);
    await expect(dialog(page).getByRole('heading', { name: finished.heading, exact: true })).toBeVisible();
    expect((await pageSnapshot(page)).doc).toEqual(p.doc);
    await expectNoAxeFindings(page);

    // The browser's back: the root, which is the returning visitor's card over the app.
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    await expect(sheet(page)).toContainText(L.returningHint);
    await expect(sheetButton(page, L.continueWithout)).toBeVisible();
    await expect(sheet(page).getByRole('button', { name: /Back/ })).toHaveCount(0);
    await expectNoAxeFindings(page);
    await page.reload();
    await expect(sheet(page)).toContainText(L.returningHint);
    await expectNoAxeFindings(page);

    await press(page, sheetButton(page, L.continueWithout));
    await expect(page).toHaveURL(/\/build$/);
    await expect(sheet(page)).toBeHidden();
    expect((await pageSnapshot(page)).doc).toEqual(p.doc);
    await expect(mark(page)).toHaveText(S.mark['saved-in-browser']);
    expect([...(await calls(page, 'create')), ...(await calls(page, 'put'))]).toEqual([]);
    await expectNoAxeFindings(page);
  });

  test('(b) the returning visitor signs in: the app moves to the repo; its tile opens it; one write per burst; ← Dashboard', async ({ page }) => {
    const record = savedRecordOf(SKIPPABLE);
    await installFakeRepo(page, fakeRepoConfig());
    await installBrowserApp(page, record);
    await page.goto('/');
    await expect(sheet(page)).toContainText(L.returningHint);
    await expectNoAxeFindings(page);
    await signIn(page);

    await expectDashboard(page);
    const moved = shelf(page).locator('.shelf-tile[data-key]');
    await expect(moved).toHaveCount(1);
    await expect(moved).toContainText(SKIPPABLE_NAME);
    await expect(moved).toContainText(D.savedJustNow);
    const key = (await moved.getAttribute('data-key'))!;
    expect(await calls(page, 'create')).toEqual([{ call: 'create', key, outcome: 'ok' }]);
    expect(await keptBrowserApp(page)).toBeUndefined();
    expect((await stored(page, key))?.document).toEqual(record.document);
    // The scan is of the dashboard loaded afresh: in Playwright's Firefox a scan right after
    // the sign-in's load crashed the page every time (build-log entry 14).
    await page.reload();
    await expectDashboard(page);
    await expectNoAxeFindings(page);

    await press(page, tile(page, key).getByRole('button', { name: new RegExp(`^(${D.edit}|${D.continueIn})$`) }));
    await expect(page).toHaveURL(new RegExp(`/build/${key}$`));
    await expect(dialog(page)).toBeVisible();
    await expect(mark(page)).toHaveText(S.mark.saved);
    expect(await calls(page, 'create')).toHaveLength(1);
    await expectNoAxeFindings(page);

    const before = (await stored(page, key))!.updatedAt;
    await press(page, cardButton(page, CARD_WORDS.skip));
    await press(page, cardButton(page, CARD_WORDS.back));
    await expect(mark(page)).toHaveText(S.mark.saving);
    await expect(mark(page)).toHaveText(S.mark.saved);
    expect(await calls(page, 'put')).toEqual([{ call: 'put', key, swapCid: expect.any(String), outcome: 'ok' }]);
    const after = await stored(page, key);
    expect(after?.document).toEqual((await pageSnapshot(page)).doc);
    expect(after!.updatedAt > before).toBe(true);
    await expectNoAxeFindings(page);

    // ← Dashboard, a plain link to the root.
    await press(page, cardButton(page, CARD_WORDS.pause));
    await press(page, header(page).getByRole('link', { name: S.dashboard }), true);
    await expectDashboard(page);
    await expect(tile(page, key)).toContainText(D.savedJustNow);
    expect(await shelf(page).locator('.shelf-tile[data-key]').count()).toBe(1);
    await expectNoAxeFindings(page);
  });

  test('(c) signed in: the dashboard at the root; New app’s record made at open; a reload restores it; back to the dashboard', async ({ page }) => {
    await installFakeRepo(page, fakeRepoConfig({ signedIn: true }));
    await page.goto('/');
    await expectDashboard(page);
    await expectNoAxeFindings(page);

    await press(page, shelf(page).getByRole('button', { name: D.newApp }));
    await expect(page).toHaveURL(/\/build\/fakekey\d+$/);
    const key = new URL(page.url()).pathname.split('/').pop()!;
    expect(await calls(page, 'create')).toEqual([{ call: 'create', key, outcome: 'ok' }]);
    await expect(dialog(page)).toBeVisible();
    await expect(mark(page)).toHaveText(S.mark.saved);
    await expect(header(page)).toContainText(D.untitled);
    await expectNoAxeFindings(page);

    // An answer, saved, then a reload: the same app, with it.
    await tabTo(page, dialog(page).getByRole('radio').first());
    await page.keyboard.press('Space');
    await press(page, cardButton(page, 'Next'));
    await expect.poll(async () => (await calls(page, 'put')).map((c) => c.outcome)).toEqual(['ok']);
    await expect(mark(page)).toHaveText(S.mark.saved);
    const answered = (await pageSnapshot(page)).doc;
    await page.reload();
    await expect(page).toHaveURL(new RegExp(`/build/${key}$`));
    await expect(dialog(page)).toBeVisible();
    await expect(mark(page)).toHaveText(S.mark.saved);
    expect((await pageSnapshot(page)).doc).toEqual(answered);
    expect(await calls(page, 'create')).toHaveLength(1);
    await expectNoAxeFindings(page);

    await page.goBack();
    await expectDashboard(page);
    await expect(tile(page, key)).toBeVisible();
    // The scan is of the dashboard loaded afresh, as in (b).
    await page.reload();
    await expectDashboard(page);
    await expectNoAxeFindings(page);
  });

  test('(d) two sessions: a save refused as changed elsewhere, Reload; again, Overwrite', async ({ page }) => {
    await installFakeRepo(page, fakeRepoConfig({ signedIn: true, apps: { k1: SKIPPABLE } }));
    await page.goto('/');
    await expectDashboard(page);
    await press(page, tile(page, 'k1').getByRole('button', { name: new RegExp(`^(${D.edit}|${D.continueIn})$`) }));
    await expect(page).toHaveURL(/\/build\/k1$/);
    await expect(mark(page)).toHaveText(S.mark.saved);

    await changeElsewhere(page, 'k1');
    const theirs = (await stored(page, 'k1'))!.document;
    await press(page, cardButton(page, CARD_WORDS.skip));
    await expect(mark(page)).toHaveText(S.mark['changed-elsewhere']);
    await expect(pop(page)).toBeFocused();
    await expect(pop(page)).toContainText(WORDS.changedElsewhere);
    await expectNoAxeFindings(page);
    await press(page, pop(page).getByRole('button', { name: S.reload, exact: true }));
    await expect(mark(page)).toHaveText(S.mark.saved);
    expect((await pageSnapshot(page)).doc).toEqual(theirs);
    await expectNoAxeFindings(page);

    await changeElsewhere(page, 'k1');
    await press(page, cardButton(page, CARD_WORDS.skip));
    await expect(mark(page)).toHaveText(S.mark['changed-elsewhere']);
    await expect(pop(page)).toBeFocused();
    await press(page, pop(page).getByRole('button', { name: S.overwrite, exact: true }));
    await expect(mark(page)).toHaveText(S.mark.saved);
    expect((await calls(page, 'put')).at(-1)).toEqual({ call: 'put', key: 'k1', outcome: 'ok' });
    const ours = (await pageSnapshot(page)).session;
    await expectNoAxeFindings(page);

    // A reload reads the repo's copy: this session's.
    await page.reload();
    await expect(mark(page)).toHaveText(S.mark.saved);
    expect((await pageSnapshot(page)).session).toEqual(ours);
    await expectNoAxeFindings(page);
  });

  test('(e) a missing key, an unreadable record, and a signed-out address that opens after sign-in', async ({ page }) => {
    await installFakeRepo(page, fakeRepoConfig({ signedIn: true, apps: { k1: SKIPPABLE, kbad: { version: 1 } } }));
    await page.goto('/build/kgone');
    await expect(sheetHeading(page, L.noPage)).toBeVisible();
    await expectNoAxeFindings(page);
    await press(page, sheet(page).getByRole('link', { name: L.toRoot }));
    await expectDashboard(page);

    await page.goto('/build/kbad');
    await expect(sheetHeading(page, L.unreadableHeading)).toBeVisible();
    await expect(sheet(page)).toContainText(FAKE_WORDS.unreadable);
    await expectNoAxeFindings(page);
    const download = page.waitForEvent('download');
    await press(page, sheetButton(page, L.downloadAsIs));
    const file = await download;
    expect(file.suggestedFilename()).toBe('kbad.json');
    expect(JSON.parse(readFileSync(await file.path(), 'utf8'))).toMatchObject({ version: 1 });
    await press(page, sheet(page).getByRole('link', { name: L.toDashboard }));
    await expectDashboard(page);

    await signOut(page, landingHeader(page));
    await expectDoors(page);
    await page.goto('/build/k1');
    await expect(sheetHeading(page, L.openHeading)).toBeVisible();
    await expect(sheet(page).getByRole('button')).toHaveCount(1);
    await expectNoAxeFindings(page);
    await signIn(page);
    await expect(page).toHaveURL(/\/build\/k1$/);
    await expect(header(page)).toContainText(SKIPPABLE_NAME);
    await expect(dialog(page)).toBeVisible();
    await expect(mark(page)).toHaveText(S.mark.saved);
    expect((await pageSnapshot(page)).doc).toEqual(savedRecordOf(SKIPPABLE).document);
    await expectNoAxeFindings(page);
  });

  test('(f) the page door signs in to the dashboard; an app deleted by its typed name; Sign out, the landing', async ({ page }) => {
    await installFakeRepo(page, fakeRepoConfig({ apps: { k1: 'g-finished' } }));
    await page.goto('/');
    await expectDoors(page);
    await press(page, sheetButton(page, new RegExp(`^${L.pageDoor}`)));
    await expect(sheetHeading(page, L.pageHeading)).toBeVisible();
    await expect(sheet(page)).toContainText(L.pageLine);
    await expect(sheetButton(page, L.continueWithout)).toHaveCount(0);
    await expect(sheetButton(page, L.backToDoors)).toBeVisible();
    await expectNoAxeFindings(page);
    await signIn(page);
    await expectDashboard(page);
    await expect(tile(page, 'k1')).toContainText('Grocery list');
    await expectNoAxeFindings(page);

    await press(page, tile(page, 'k1').getByRole('button', { name: D.deleteLabel('Grocery list') }));
    const typed = shelf(page).getByRole('textbox', { name: D.typeToConfirm('Grocery list') });
    await expect(typed).toBeFocused();
    await page.keyboard.type('Grocery list');
    await expectNoAxeFindings(page);
    await page.keyboard.press('Enter');
    await expect(tile(page, 'k1')).toHaveCount(0);
    expect((await calls(page, 'delete')).map((c) => c.key)).toEqual(['k1']);
    await page.reload();
    await expectDashboard(page);
    await expect(tile(page, 'k1')).toHaveCount(0);
    await expectNoAxeFindings(page);

    await signOut(page, landingHeader(page));
    await expect(page).toHaveURL(/\/$/);
    await expectDoors(page);
    await expectNoAxeFindings(page);
  });
});
