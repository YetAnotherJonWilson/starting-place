/**
 * The pictures of the site: one per screen a scenario step names in its Picture column
 * (`notes/scenarios.md`, appspec-design), where the project dashboard shows each beside its
 * drawing. Each entry walks the page to its screen the way a person would, checks that the
 * screen is the one meant, and stops there; `take.shot.ts` takes the picture.
 *
 * To add one: a name, what it shows (the picture's description on the dashboard) and `open`.
 * End `open` with a check that only the right screen passes: a step counts as built because its
 * picture could be taken.
 */
import { expect, type Locator, type Page } from '@playwright/test';
import { DriverSession } from '../../src/driver/driver';
import { finishedCard } from '../../src/templates';
import { FILE_WORDS } from '../../src/templates/file-words';
import { GENERATE_DIALOG_WORDS as G } from '../../src/templates/generate-words';
import { LANDING_WORDS as L } from '../../src/templates/landing-words';
import { CARD_WORDS, HEADER_WORDS as H } from '../../src/templates/page-words';
import { placeholderNotice } from '../../src/templates/placeholder-words';
import { DASHBOARD_WORDS as D } from '../../src/ui/dashboard/words';
import { ago, expectDashboard, MINUTE, openDashboard, shelf, tile } from '../support/dashboard';
import { FAKE_HANDLE, fakeRepoConfig, installBrowserApp, installFakeRepo, savedRecordOf, type FakeFailures } from '../support/fake-repo';

export interface Shot {
  /** The name a scenario step gives: lower-case words joined by hyphens. */
  name: string;
  /** What the picture shows, for a person who cannot see it. */
  shows: string;
  open: (page: Page) => Promise<void>;
}

/** What the person says they would like to build. */
const SENTENCE = 'A grocery list I can add items to';
const APP_NAME = 'Grocery list';

/** The engine's first two questions. */
const [FRAMING, NAMING] = (() => {
  const driver = DriverSession.start();
  const framing = driver.question()!;
  driver.answer(framing.choices![0]!.value);
  return [framing, driver.question()!];
})();

const sheet = (page: Page): Locator => page.locator('#sheet');
const card = (page: Page): Locator => page.locator('#card');
const header = (page: Page): Locator => page.locator('#page-header');
const notice = (page: Page): Locator => page.locator('.file-notice');
const generateDialog = (page: Page): Locator => page.locator('dialog.generate-dialog');
const button = (scope: Locator, name: string): Locator => scope.getByRole('button', { name, exact: true });
/** A door's name goes on with its hint, so it is matched by how it starts. */
const door = (page: Page, name: string): Locator => sheet(page).getByRole('button', { name: new RegExp(`^${name}`) });
const sheetSays = (page: Page, heading: string): Promise<void> =>
  expect(sheet(page).getByRole('heading', { name: heading, exact: true })).toBeVisible();

// ---- the opening card and signing in ----

/** The site's address, not signed in, with nothing kept in the browser. */
async function visit(page: Page, fail?: FakeFailures): Promise<void> {
  await installFakeRepo(page, fakeRepoConfig(fail ? { fail } : {}));
  await page.goto('/');
  await sheetSays(page, L.doorsHeading);
}

async function sayWhatToBuild(page: Page): Promise<void> {
  await door(page, L.appDoor).click();
  await sheet(page).getByRole('textbox', { name: L.textHeading }).fill(SENTENCE);
  await expect(button(sheet(page), L.next)).toBeEnabled();
}

/** Through the app door to its sign-in card. */
async function toAppSignIn(page: Page, fail?: FakeFailures): Promise<void> {
  await visit(page, fail);
  await sayWhatToBuild(page);
  await button(sheet(page), L.next).click();
  await sheetSays(page, L.appHeading);
}

async function signIn(page: Page, handle = FAKE_HANDLE): Promise<void> {
  await sheet(page).getByRole('combobox', { name: L.handleLabel }).fill(handle);
  await button(sheet(page), L.signIn).click();
}

/** The app door's card again, after a sign-in that failed, with the reason and the handle kept. */
async function failSignIn(page: Page, failure: NonNullable<FakeFailures['signIn']>, handle: string, reason: string): Promise<void> {
  await toAppSignIn(page, { signIn: failure });
  await signIn(page, handle);
  await expect(sheet(page)).toContainText(reason);
  await expect(sheet(page).getByRole('combobox', { name: L.handleLabel })).toHaveValue(handle);
}

// ---- the first questions ----

async function expectFirstQuestion(page: Page): Promise<void> {
  await expect(sheet(page)).toBeHidden();
  await expect(card(page)).toContainText(FRAMING!.prompt);
}

async function toNameAndKind(page: Page): Promise<void> {
  await expectFirstQuestion(page);
  await card(page).getByRole('radio').first().check();
  await button(card(page), 'Next').click();
  await expect(card(page)).toContainText(NAMING!.prompt);
  await card(page).getByRole('textbox', { name: NAMING!.partLabels!.name!, exact: true }).fill(APP_NAME);
}

// ---- an app under way ----

/** Not signed in, the builder open on an app kept in the browser. */
async function openKept(page: Page, state: string): Promise<void> {
  await installFakeRepo(page, fakeRepoConfig());
  await installBrowserApp(page, savedRecordOf(state));
  await page.goto('/build');
  await expect(header(page)).toContainText(APP_NAME);
  await expect(card(page)).toBeVisible();
}

/** Signed in, the builder open on an app of the person's repo. */
async function openSaved(page: Page, state: string, options: Parameters<typeof fakeRepoConfig>[0] = {}): Promise<void> {
  await installFakeRepo(page, fakeRepoConfig({ signedIn: true, apps: { k1: state }, ...options }));
  await page.goto('/build/k1');
  await expect(header(page)).toContainText(APP_NAME);
  await expect(header(page)).toContainText(FAKE_HANDLE);
  await expect(card(page)).toBeVisible();
}

async function expectReady(page: Page): Promise<void> {
  const words = finishedCard(savedRecordOf('c-finished').document);
  await expect(card(page).getByRole('heading', { name: words.heading, exact: true })).toBeVisible();
}

/** The finished card's Generate, pressed: the dialog's first screen. */
async function openGenerate(page: Page): Promise<void> {
  await expectReady(page);
  await button(card(page), finishedCard(savedRecordOf('c-finished').document).generate).click();
  await expect(generateDialog(page).getByRole('heading', { name: G.title(APP_NAME, false) })).toBeVisible();
}

// ---- the dashboard ----

/** Signed in with one app, not finished. */
const openOneApp = (page: Page): Promise<void> => openDashboard(page, { k1: 'h-at-t7' }, { k1: ago(3 * MINUTE) });

/** Signed in with three apps, a finished one first, the last one unreadable when `bad` is set. */
const openSeveral = (page: Page, bad = false): Promise<void> =>
  openDashboard(
    page,
    { k1: 's-shared-done', k2: 'h-at-t7', k3: bad ? { version: 1 } : 'd-map-recipes-network' },
    { k1: ago(3 * MINUTE), k2: ago(5 * 60 * MINUTE), k3: ago(26 * 60 * MINUTE) },
  );

// ---- files ----

/** Presses `opener` and hands the file picker it opens a file. */
async function pick(page: Page, opener: Locator, name: string, text: string): Promise<void> {
  const chooser = page.waitForEvent('filechooser');
  await opener.click();
  await (await chooser).setFiles({ name, mimeType: 'application/json', buffer: Buffer.from(text) });
}

const appFile = (): string => JSON.stringify(savedRecordOf('h-at-t7').document);

async function openFileFromCard(page: Page): Promise<void> {
  await visit(page);
  await pick(page, button(sheet(page), L.finePrintOpen), 'grocery-list.appspec.json', appFile());
  await sheetSays(page, L.appHeading);
  await expect(sheet(page)).toContainText(L.returningHint);
  await expect(header(page)).toContainText(APP_NAME);
}

async function openMenu(page: Page): Promise<Locator> {
  await button(header(page), H.menu).click();
  const menu = header(page).getByRole('menu', { name: H.menu });
  await expect(menu.getByRole('menuitem', { name: H.export })).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: H.openFile })).toBeVisible();
  return menu;
}

/** Not signed in, "Open a file" chosen in the menu: the confirm. */
async function askToReplace(page: Page): Promise<void> {
  await openKept(page, 'h-at-t7');
  await button(card(page), CARD_WORDS.pause).click();
  await expect(card(page)).toBeHidden();
  await (await openMenu(page)).getByRole('menuitem', { name: H.openFile }).click();
  await expect(notice(page).getByRole('heading', { name: FILE_WORDS.replaceHeading })).toBeVisible();
}

export const SHOTS: Shot[] = [
  { name: 'two-doors', shows: 'The opening card and its two doors.', open: (page) => visit(page) },
  {
    name: 'what-to-build',
    shows: 'The card "What would you like to build?" with a sentence typed in.',
    open: async (page) => {
      await visit(page);
      await sayWhatToBuild(page);
    },
  },
  { name: 'sign-in-app', shows: 'The sign-in card behind the app door, with "Continue without signing in".', open: (page) => toAppSignIn(page) },
  {
    name: 'sign-in-page',
    shows: 'The sign-in card behind the page door, with no way around it.',
    open: async (page) => {
      await visit(page);
      await door(page, L.pageDoor).click();
      await sheetSays(page, L.pageHeading);
      await expect(button(sheet(page), L.continueWithout)).toHaveCount(0);
    },
  },
  {
    name: 'sign-in-not-found',
    shows: 'The sign-in card saying the handle could not be found.',
    open: (page) => failSignIn(page, 'not-found', 'maya.bsky.socail', L.notFound),
  },
  {
    name: 'sign-in-refused',
    shows: 'The sign-in card saying the person did not approve the wizard.',
    open: (page) => failSignIn(page, 'refused', 'maya.bsky.social', L.refused),
  },
  {
    name: 'sign-in-failed',
    shows: 'The sign-in card saying something went wrong on the way back.',
    open: (page) => failSignIn(page, 'return-failed', 'maya.bsky.social', L.returnFailed),
  },
  {
    name: 'sign-in-returning',
    shows: 'The sign-in card over the app kept in the browser.',
    open: async (page) => {
      await installFakeRepo(page, fakeRepoConfig());
      await installBrowserApp(page, savedRecordOf('h-at-t7'));
      await page.goto('/');
      await sheetSays(page, L.appHeading);
      await expect(sheet(page)).toContainText(L.returningHint);
      await expect(button(sheet(page), L.backToDoors)).toHaveCount(0);
    },
  },
  {
    name: 'kept-app',
    shows: 'The builder on the app kept in the browser, at the next question.',
    open: async (page) => {
      await openFileFromCard(page);
      await button(sheet(page), L.continueWithout).click();
      await expect(sheet(page)).toBeHidden();
      await expect(card(page)).toBeVisible();
      await expect(card(page)).not.toContainText(FRAMING!.prompt);
    },
  },
  {
    name: 'first-question',
    shows: 'The builder, not signed in, with the first question in the middle.',
    open: async (page) => {
      await toAppSignIn(page);
      await button(sheet(page), L.continueWithout).click();
      await expectFirstQuestion(page);
    },
  },
  {
    name: 'first-question-signed-in',
    shows: 'The builder, signed in, with the first question in the middle.',
    open: async (page) => {
      await toAppSignIn(page);
      await signIn(page);
      await expectFirstQuestion(page);
      await expect(header(page)).toContainText(FAKE_HANDLE);
    },
  },
  {
    name: 'name-and-kind',
    shows: 'The card asking the app’s name and kind, not signed in.',
    open: async (page) => {
      await toAppSignIn(page);
      await button(sheet(page), L.continueWithout).click();
      await toNameAndKind(page);
    },
  },
  {
    name: 'name-and-kind-signed-in',
    shows: 'The card asking the app’s name and kind, signed in.',
    open: async (page) => {
      await toAppSignIn(page);
      await signIn(page);
      await toNameAndKind(page);
    },
  },
  {
    name: 'answering',
    shows: 'The builder part way through: the map filling in, and a question beside the part it is about.',
    open: (page) => openKept(page, 'b5-views-first-page'),
  },
  {
    name: 'placeholder-name',
    shows: 'The notice that the new data type’s name is a placeholder, with the next question still open.',
    open: async (page) => {
      await openKept(page, 'b1-data-before-t7');
      await card(page).getByRole('radio', { name: /^\s*Several/ }).check();
      await button(card(page), 'Next').click();
      await card(page).getByRole('textbox', { name: 'Name', exact: true }).fill('Grocery item');
      await button(card(page), 'Next').click();
      await expect(page.locator('#banner')).toContainText(placeholderNotice('Grocery item').sentence);
      await expect(card(page).getByRole('textbox', { name: 'Field name', exact: true })).toBeVisible();
    },
  },
  {
    name: 'ready-to-generate',
    shows: 'The card saying the app is ready to generate, not signed in.',
    open: async (page) => {
      await openKept(page, 'c-finished');
      await expectReady(page);
    },
  },
  {
    name: 'ready-to-generate-signed-in',
    shows: 'The card saying the app is ready to generate, signed in.',
    open: async (page) => {
      await openSaved(page, 'c-finished');
      await expectReady(page);
    },
  },
  {
    name: 'generate-download-only',
    shows: 'The generate dialog, not signed in: the download alone, the address grayed out.',
    open: async (page) => {
      await openKept(page, 'c-finished');
      await openGenerate(page);
      await expect(generateDialog(page).getByRole('checkbox', { name: G.deploy })).toHaveAttribute('aria-disabled', 'true');
      await expect(generateDialog(page).getByRole('checkbox', { name: G.download })).toBeChecked();
    },
  },
  {
    name: 'generate-what-will-happen',
    shows: 'The generate dialog, signed in: a description, an author, and the list of what will happen.',
    open: async (page) => {
      await openSaved(page, 'c-finished');
      await openGenerate(page);
      await generateDialog(page).getByLabel(G.description).fill('What to buy this week.');
      await expect(generateDialog(page).locator('.generate-what-list > li')).toHaveCount(3);
    },
  },
  {
    name: 'generate-running',
    shows: 'The generate dialog with its steps under way.',
    open: async (page) => {
      // The last step never answers, so the picture always finds the run at the same place.
      await openSaved(page, 'c-finished', { fail: { deploy: 'hang' } });
      await openGenerate(page);
      await button(generateDialog(page), G.start(false)).click();
      await expect(generateDialog(page).getByRole('heading', { name: G.running(APP_NAME, false) })).toBeVisible();
      await expect(generateDialog(page).locator('.generate-step[data-state="run"]')).toContainText(G.deployStep(false));
    },
  },
  { name: 'dashboard', shows: 'The dashboard: the shelf with three apps.', open: (page) => openSeveral(page) },
  { name: 'dashboard-one-app', shows: 'The dashboard: the shelf with one app, not finished.', open: openOneApp },
  {
    name: 'dashboard-app-will-not-open',
    shows: 'The dashboard: a tile saying why its app cannot be opened.',
    open: async (page) => {
      await openSeveral(page, true);
      await expect(tile(page, 'k3')).toContainText(D.unreadable);
      await tile(page, 'k3').scrollIntoViewIfNeeded();
    },
  },
  {
    name: 'dashboard-delete',
    shows: 'The dashboard: a tile asking for the app’s name before it is deleted.',
    open: async (page) => {
      await openSeveral(page);
      await button(tile(page, 'k1'), D.deleteLabel('Checklist')).click();
      const confirm = shelf(page).locator('.shelf-tile.is-confirm');
      await confirm.getByRole('textbox').fill('Checklist');
      await expect(button(confirm, D.delete)).toBeEnabled();
    },
  },
  {
    name: 'new-app',
    shows: 'The builder on a new app, with the first question.',
    open: async (page) => {
      await openSeveral(page);
      await button(shelf(page), D.newApp).click();
      await expect(header(page)).toContainText(D.untitled);
      await expectFirstQuestion(page);
    },
  },
  {
    name: 'builder',
    shows: 'The builder opened from an app’s tile, with the way back to the dashboard at the left of its header.',
    open: async (page) => {
      await openSeveral(page);
      await button(tile(page, 'k2'), D.continueIn).click();
      await expect(header(page)).toContainText(APP_NAME);
      await expect(card(page)).toBeVisible();
    },
  },
  {
    name: 'builder-menu',
    shows: 'The builder’s menu, with Export and "Open a file".',
    open: async (page) => {
      await openKept(page, 'h-at-t7');
      await button(card(page), CARD_WORDS.pause).click();
      await openMenu(page);
    },
  },
  {
    name: 'file-sign-in',
    shows: 'The sign-in card over the app a file opened.',
    open: openFileFromCard,
  },
  {
    name: 'file-saved-to-repo',
    shows: 'The dashboard, with the file’s app on the shelf.',
    open: async (page) => {
      await openFileFromCard(page);
      await signIn(page);
      await expectDashboard(page);
      await expect(shelf(page).locator('.shelf-tile[data-key]')).toHaveCount(1);
      await expect(shelf(page)).toContainText(D.savedJustNow);
    },
  },
  {
    name: 'file-in-builder',
    shows: 'The builder, signed in, on the app a file opened.',
    open: async (page) => {
      await openDashboard(page, { k1: 'd-map-recipes-network' }, { k1: ago(3 * MINUTE) });
      await pick(page, button(shelf(page), D.openFile), 'grocery-list.appspec.json', appFile());
      await expect(header(page)).toContainText(APP_NAME);
      await expect(card(page)).toBeVisible();
    },
  },
  { name: 'file-replaces-app', shows: 'The confirm before a file takes the place of the app kept in the browser.', open: askToReplace },
  {
    name: 'file-will-not-open',
    shows: 'The reason a file could not be opened.',
    open: async (page) => {
      await askToReplace(page);
      await pick(page, button(notice(page), FILE_WORDS.chooseFile), 'notes.json', 'shopping: eggs, milk');
      await expect(notice(page).getByRole('heading', { name: FILE_WORDS.refusedHeading })).toBeVisible();
      await expect(notice(page)).toContainText(FILE_WORDS.notJson);
    },
  },
];
