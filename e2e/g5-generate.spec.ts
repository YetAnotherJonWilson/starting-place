/**
 * Task G5: the generate dialog (`builder/ui-spec.md` § 1 items 7, 11 and 13, § 3 item 7, § 6
 * item 15, in appspec-design; `mockups/ui-22-library-contents.html` scene 4,
 * `mockups/ui-27-generate-dialog.html` scenes 1 to 4, 6 and 8, `mockups/ui-02-incomplete.html`'s
 * Update form and warning; `notes/experiment-log.md` entry 40 in appspec-design-deploy). With
 * the fake repo and its publish and deploy switches (`src/net/fake.ts`), by keys alone, an axe
 * scan at each state, at both widths:
 *
 * - signed in: the first screen, the run, the address at the end, the built card and Update;
 * - a lexicon past its time limit, then refused, and Retry; a deploy refused after the build,
 *   Close, and the dialog opened again as the Update one;
 * - Stop generating during the deploy, then Continue generating;
 * - signed out: deploy grayed out with its reason, the download ticked and fixed, the
 *   placeholder name, Generate closing to the download;
 * - an app built before and changed since: the built card's Update, the breaking-records
 *   warning, and the deploy replacing the version there now.
 *
 * Every word comes from `src/templates/generate-words.ts`, `finished.ts` or `page-words.ts`.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { Engine, type EngineSnapshot } from '../src/engine/engine';
import { FAKE_WORDS, type FakeCall } from '../src/net/fake';
import { builtCard, finishedCard } from '../src/templates';
import { GENERATE_DIALOG_WORDS as W } from '../src/templates/generate-words';
import { GENERATE_WORDS } from '../src/templates/page-words';
import { atEachWidth, expectNoAxeFindings, openAt } from './support/helpers';
import { FAKE_HANDLE, fakeRepoConfig, fakeRepoLog, installFakeRepo, savedRecordOf, setFakeFailures } from './support/fake-repo';

const NAME = 'Grocery list';
const NSID = 'place.starting.com.example.tester.temp.groceryItem';
/** The signed-out name: the app's placeholder segment, drawn for it, then the type's part. */
const PLACEHOLDER = /place\.starting\.[a-z][a-z0-9]{15}\.unpublished\.groceryItem/;
const finished = JSON.parse(readFileSync(join(import.meta.dirname, 'states', 'c-finished.state.json'), 'utf8')) as EngineSnapshot;
const doc = finished.doc;

function tabKey(): string {
  return test.info().project.name === 'webkit' ? 'Alt+Tab' : 'Tab';
}

/**
 * Tabs to `target` the short way: forward when it comes after the focused element, back when
 * before. Firefox under Playwright does not wrap Tab past the dialog's last control, as a
 * person's Firefox does through the browser's own bar (experiment-log entry 36).
 */
async function tabTo(page: Page, target: Locator): Promise<void> {
  await expect(target).toBeVisible();
  const back = await target.evaluate((el) => {
    const from = document.activeElement;
    return from !== null && from !== el && (from.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_PRECEDING) !== 0;
  });
  for (let presses = 0; presses < 60; presses++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press(back ? `Shift+${tabKey()}` : tabKey());
  }
  throw new Error(`Tab never reached ${target.toString()}`);
}

/**
 * Waits inside the page until `css` matches `count` nodes (any, with none given), then for the
 * next frame: in Firefox
 * a locator check that polls while the generate dialog inserts its nodes crashes the page once
 * axe has scanned it (experiment-log entry 14; `b2-adopt-a-published-type.spec.ts`). Without
 * the scan the page does not crash.
 */
async function settled(page: Page, css: string, count?: number): Promise<void> {
  await page.waitForFunction(([selector, n]) => {
    const found = document.querySelectorAll(selector).length;
    return n === undefined ? found > 0 : found === n;
  }, [css, count] as const);
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
}

async function press(page: Page, target: Locator): Promise<void> {
  await tabTo(page, target);
  await page.keyboard.press('Enter');
}

const gen = (page: Page): Locator => page.locator('dialog.generate-dialog');
const card = (page: Page): Locator => page.locator('#card');
const button = (scope: Locator, name: string): Locator => scope.getByRole('button', { name, exact: true });
const corner = (page: Page, name: string): Locator => page.locator('#generate').getByRole('button', { name, exact: true });
const step = (page: Page, label: string): Locator => gen(page).locator('.generate-step', { hasText: label });

async function calls(page: Page, call: FakeCall['call']): Promise<FakeCall[]> {
  return (await fakeRepoLog(page)).filter((c) => c.call === call);
}

/** Signed in, the finished grocery list stored as `k1` and opened at its address. */
async function openSignedIn(page: Page, options: Parameters<typeof fakeRepoConfig>[0] = {}): Promise<void> {
  await installFakeRepo(page, fakeRepoConfig({ signedIn: true, apps: { k1: 'c-finished' }, ...options }));
  await page.goto('/build/k1');
}

/** The finished card's Generate (or Update), pressed: the dialog's first screen. */
async function openDialog(page: Page, label = finishedCard(doc).generate): Promise<void> {
  await press(page, button(card(page), label));
  await expect(gen(page).getByRole('heading', { level: 2 })).toBeVisible();
}

atEachWidth(() => {
  test('signed in: the first screen, the run, the address, then the built card and Update', async ({ page }) => {
    await openSignedIn(page, { generateDelayMs: 300 });
    await openDialog(page);
    const g = gen(page);
    await expect(g.getByRole('heading', { name: W.title(NAME, false) })).toBeVisible();
    await expect(g.getByLabel(W.description)).toBeFocused();
    await expect(g.getByLabel(W.author)).toHaveValue(`@${FAKE_HANDLE}`);
    const deploy = g.getByRole('checkbox', { name: W.deploy });
    const download = g.getByRole('checkbox', { name: W.download });
    await expect(deploy).toBeChecked();
    await expect(download).not.toBeChecked();
    // The app's own host (entry 54): the name, two hyphens and the handle's first label.
    await expect(g.locator('.generate-meta')).toContainText(`grocery-list--tester.localhost:${new URL(page.url()).port}`);
    const list = g.locator('.generate-what-list > li');
    await expect(list).toHaveText([`${W.willPublish(1)}${NSID}`, W.willBuild, W.willDeploy(false)]);
    await expectNoAxeFindings(page);

    // The download ticked by Space: the list says where it goes.
    await tabTo(page, download);
    await page.keyboard.press('Space');
    await expect(list.nth(3)).toHaveText(`${W.willDownload}grocery-list.zip`);
    await page.keyboard.press('Space');
    await expect(list).toHaveCount(3);
    await tabTo(page, g.getByLabel(W.description));
    await page.keyboard.type('What to buy this week.');

    await press(page, button(g, W.start(false)));
    await expect(g.getByRole('heading', { name: W.running(NAME, false) })).toBeVisible();
    await expect(button(g, W.stop(false))).toBeVisible();
    await expect(button(g, W.close)).toHaveCount(0);
    await expect(step(page, W.publishStep(1))).toBeVisible();
    await expectNoAxeFindings(page);

    await expect(g.getByRole('heading', { name: W.done(NAME, false) })).toBeVisible();
    await expect(g.locator('.generate-step')).toHaveCount(3);
    await expect(g.locator('.generate-step[data-state="done"]')).toHaveCount(3);
    await expect(g.locator('.generate-lexicon')).toHaveText(`✓${NSID} · ${W.lexiconState.done}`);
    const address = `grocery-list--tester.localhost:${new URL(page.url()).port}`;
    await expect(g.locator('.generate-result')).toContainText(W.atAddress);
    await expect(g.locator('.generate-address')).toHaveText(address);
    await expect(g.getByRole('link', { name: `${W.openApp} ›` })).toHaveAttribute('href', `http://${address}`);
    await expect(button(g, W.close)).toBeFocused();
    await expectNoAxeFindings(page);
    expect((await calls(page, 'publish')).map((c) => c.key)).toEqual([NSID]);
    expect((await calls(page, 'deploy')).map((c) => c.key)).toEqual(['k1 grocery-list']);

    // Close: the card says the app is built, with its address; the button reads Update.
    await page.keyboard.press('Enter');
    await expect(g).toBeHidden();
    const built = builtCard(doc, false, true);
    await expect(card(page).getByRole('heading', { name: built.heading })).toBeVisible();
    await expect(card(page).locator('.generate-address')).toHaveText(address);
    await expect(button(card(page), 'Update')).toHaveCount(0);
    await expectNoAxeFindings(page);
    await press(page, card(page).getByRole('button', { name: built.close }));
    await expect(corner(page, GENERATE_WORDS.update)).toBeVisible();

    // The record carries the last generated AppSpec, its address and the description.
    await expect.poll(async () => (await calls(page, 'put')).length).toBeGreaterThan(0);
    const stored = await page.evaluate(() => JSON.parse(sessionStorage.getItem('wizardFakeRepo:state')!).apps.k1.value.generated);
    expect(stored).toMatchObject({ address, published: [NSID], spec: { app: { name: NAME, description: 'What to buy this week.', author: `@${FAKE_HANDLE}` } } });

    // Opened again: the Update one, the description kept, the lexicon already published.
    await press(page, corner(page, GENERATE_WORDS.update));
    await expect(gen(page).getByRole('heading', { name: W.title(NAME, true) })).toBeVisible();
    await expect(gen(page).getByLabel(W.description)).toHaveValue('What to buy this week.');
    await expect(list).toHaveText([W.willBuild, W.willDeploy(true)]);
    await press(page, button(gen(page), W.cancel));
    await expect(gen(page)).toBeHidden();
    await expect(corner(page, GENERATE_WORDS.update)).toBeFocused();
  });

  test('a lexicon past its time limit, then refused; Retry; a deploy refused; Close; the Update dialog', async ({ page }) => {
    await openSignedIn(page, { limitMs: 600, fail: { publish: 'hang' } });
    await openDialog(page);
    await press(page, button(gen(page), W.start(false)));
    const g = gen(page);
    await expect(g.getByRole('heading', { name: W.failed(NAME, false) })).toBeVisible();
    const failure = step(page, W.publishStep(1)).locator('.card-failure');
    await expect(failure.locator('.card-failure-heading')).toHaveText(W.failHead.publish(NSID, true));
    await expect(failure.locator('.card-failure-sentence')).toHaveText(W.failBody.beforeBuild(0, true));
    await expect(failure.locator('.card-failure-reason')).toHaveText(W.reason(`publish ${NSID}`, W.noAnswer));
    await expect(step(page, W.buildStep)).toHaveAttribute('data-state', 'todo');
    await expect(button(g, W.retry)).toBeFocused();
    await expect(button(g, W.close)).toBeVisible();
    await expectNoAxeFindings(page);

    await setFakeFailures(page, { publish: 'refused' });
    await page.keyboard.press('Enter');
    await expect(failure.locator('.card-failure-heading')).toHaveText(W.failHead.publish(NSID, false));
    await expect(failure.locator('.card-failure-reason')).toHaveText(W.reason(`publish ${NSID}`, FAKE_WORDS.refused));

    // Retry with the publish working and the deploy refused: built, but not deployed.
    await setFakeFailures(page, { deploy: 'refused' });
    await press(page, button(g, W.retry));
    await expect(g.getByRole('heading', { name: W.builtNotDeployed(NAME, false) })).toBeVisible();
    const deployFailure = step(page, W.deployStep(false)).locator('.card-failure');
    await expect(deployFailure.locator('.card-failure-heading')).toHaveText(W.failHead.deploy(NAME, false));
    await expect(deployFailure.locator('.card-failure-sentence')).toHaveText(W.failBody.deploy(false));
    await expect(deployFailure.locator('.card-failure-reason')).toHaveText(W.reason('deploy', FAKE_WORDS.refused));
    await expect(step(page, W.buildStep)).toHaveAttribute('data-state', 'done');
    await expect(g.locator('.generate-result')).toHaveCount(0);
    await expectNoAxeFindings(page);
    expect((await calls(page, 'publish')).map((c) => c.outcome)).toEqual(['hang', 'refused', 'ok']);

    // Close: built, so the card says so with no address, and the dialog opened next is the Update one.
    await press(page, button(g, W.close));
    await expect(card(page).getByRole('heading', { name: builtCard(doc, false, false).heading })).toBeVisible();
    await expect(card(page).locator('.generate-result')).toHaveCount(0);
    await press(page, card(page).getByRole('button', { name: builtCard(doc, false, false).close }));
    await press(page, corner(page, GENERATE_WORDS.update));
    await expect(g.getByRole('heading', { name: W.title(NAME, true) })).toBeVisible();
    await expect(g.getByRole('checkbox', { name: W.deploy })).toBeChecked();
    await expect(g.locator('.generate-what-list > li')).toHaveText([W.willBuild, W.willDeploy(false)]);
    await expectNoAxeFindings(page);
  });

  test('Stop generating during the deploy; Continue generating resumes there', async ({ page }) => {
    await openSignedIn(page, { fail: { deploy: 'hang' } });
    await openDialog(page);
    const g = gen(page);
    await tabTo(page, g.getByRole('checkbox', { name: W.download }));
    await page.keyboard.press('Space');
    await press(page, button(g, W.start(false)));
    await expect(step(page, W.deployStep(false))).toHaveAttribute('data-state', 'run');
    await press(page, button(g, W.stop(false)));
    await expect(g.getByRole('heading', { name: W.stopped(NAME, false) })).toBeVisible();
    await expect(step(page, W.deployStep(false))).toHaveAttribute('data-state', 'stop');
    await expect(step(page, W.deployStep(false)).locator('.generate-note')).toHaveText(W.stoppedNote(1, false));
    await expect(step(page, W.downloadStep)).toHaveAttribute('data-state', 'todo');
    await expect(button(g, W.continue(false))).toBeFocused();
    await expectNoAxeFindings(page);

    await setFakeFailures(page, {});
    const download = page.waitForEvent('download');
    await page.keyboard.press('Enter');
    expect((await download).suggestedFilename()).toBe('grocery-list.zip');
    await expect(g.getByRole('heading', { name: W.done(NAME, false) })).toBeVisible();
    expect((await calls(page, 'deploy')).map((c) => c.outcome)).toEqual(['hang', 'ok']);
  });

  test('signed out: deploy grayed out with its reason, the download fixed, the placeholder name; Generate downloads', async ({ page }) => {
    await openAt(page, 'c-finished');
    await openDialog(page);
    const g = gen(page);
    await expect(g.getByLabel(W.author)).toHaveValue('');
    const deploy = g.getByRole('checkbox', { name: W.deploy });
    const download = g.getByRole('checkbox', { name: W.download });
    await expect(deploy).not.toBeChecked();
    await expect(deploy).toHaveAttribute('aria-disabled', 'true');
    await tabTo(page, deploy);
    await expect(g.getByText(W.needsSignIn)).toBeVisible();
    await expect(deploy).toHaveAccessibleDescription(W.needsSignIn);
    await page.keyboard.press('Space');
    await expect(deploy).not.toBeChecked();
    await expect(download).toBeChecked();
    await expect(download).toHaveAccessibleDescription(W.downloadFixed);
    await tabTo(page, download);
    await page.keyboard.press('Space');
    await expect(download).toBeChecked();
    const list = g.locator('.generate-what-list > li');
    await expect(list).toHaveText([new RegExp(`^${W.notPublished(1)}${PLACEHOLDER.source}${W.notPublishedMore}$`), W.willBuild, `${W.willDownload}grocery-list.zip`]);
    await expectNoAxeFindings(page);

    const file = page.waitForEvent('download');
    await press(page, button(g, W.start(false)));
    expect((await file).suggestedFilename()).toBe('grocery-list.zip');
    await expect(g).toBeHidden();
    await expect(card(page).getByRole('heading', { name: builtCard(doc, false, false).heading })).toBeVisible();
    await expectNoAxeFindings(page);
    await press(page, card(page).getByRole('button', { name: builtCard(doc, false, false).close }));
    await expect(corner(page, GENERATE_WORDS.update)).toBeVisible();
  });

  test('built before and changed since: Update on the card, the breaking-records warning, the deploy replacing', async ({ page }) => {
    const record = savedRecordOf('c-finished');
    const last = Engine.load(finished).emit();
    last.dataTypes![0]!.fields.push({ ...last.dataTypes![0]!.fields[0]!, name: 'quantity' });
    const address = 'grocery-list--tester.starting.place';
    const stored = { ...record, generated: { spec: last, address, at: '2026-11-29T10:00:00.000Z', published: [NSID] } };
    await installFakeRepo(page, fakeRepoConfig({ signedIn: true, apps: { k1: stored } }));
    await page.goto('/build/k1');

    const words = builtCard(doc, true, true);
    await expect(card(page).getByRole('heading', { name: words.heading })).toBeVisible();
    await expect(card(page).getByText(words.sentence!)).toBeVisible();
    await expect(card(page).locator('.generate-address')).toHaveText(address);
    await expectNoAxeFindings(page);

    await openDialog(page, words.update!);
    const g = gen(page);
    await expect(g.getByRole('heading', { name: W.title(NAME, true) })).toBeVisible();
    const warning = g.locator('.generate-warning');
    await expect(warning).toContainText(W.breakingTitle);
    await expect(warning).toContainText('The field quantity on Grocery item was removed.');
    await expect(warning.locator('li')).toHaveText([W.breakingBack, W.breakingAnyway]);
    // The field taken out changes the type's lexicon, so it is published again.
    await expect(g.locator('.generate-what-list > li')).toHaveText([`${W.willPublish(1)}${NSID}`, W.willBuild, W.willDeploy(true)]);
    await expectNoAxeFindings(page);

    await press(page, button(g, W.start(true)));
    await settled(page, 'dialog.generate-dialog .generate-step[data-state="done"]', 3);
    await expect(g.getByRole('heading', { name: W.done(NAME, true) })).toBeVisible();
    await expect(g.locator('.generate-step > .generate-step-label')).toHaveText([`${W.publishStep(1)}, ${W.stepState.done}`, `${W.buildStep}, ${W.stepState.done}`, `${W.deployStep(true)}, ${W.stepState.done}`]);
    expect((await calls(page, 'publish')).map((c) => c.key)).toEqual([NSID]);
    await press(page, button(g, W.close));
    await expect(card(page).getByRole('heading', { name: builtCard(doc, false, true).heading })).toBeVisible();
  });

  test("an address of the first kind left in the record is not shown: the deploy goes to the app's own host", async ({ page }) => {
    const record = savedRecordOf('c-finished');
    const last = Engine.load(finished).emit();
    const stored = { ...record, generated: { spec: last, address: `starting.place/apps/${FAKE_HANDLE}/grocery-list`, at: '2026-11-29T10:00:00.000Z', published: [NSID] } };
    await installFakeRepo(page, fakeRepoConfig({ signedIn: true, apps: { k1: stored } }));
    await page.goto('/build/k1');

    const words = builtCard(doc, false, false);
    await expect(card(page).getByRole('heading', { name: words.heading })).toBeVisible();
    await expect(card(page).locator('.generate-address')).toHaveCount(0);
    await press(page, card(page).getByRole('button', { name: words.close }));
    await press(page, corner(page, GENERATE_WORDS.update));
    const g = gen(page);
    await expect(g.getByRole('heading', { name: W.title(NAME, true) })).toBeVisible();
    await expect(g.locator('.generate-what-list > li')).toHaveText([W.willBuild, W.willDeploy(false)]);
    await expect(g.locator('.generate-meta')).toContainText(`grocery-list--tester.localhost:${new URL(page.url()).port}`);
    await expectNoAxeFindings(page);
  });
});
