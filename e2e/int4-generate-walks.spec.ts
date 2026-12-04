/**
 * Stage 4's whole-app walks through Generate (`notes/stage4-brief.md`, appspec-design),
 * with the fake account and the fake repo's publish and deploy (`src/net/fake.ts`), by keys
 * alone, with an axe scan at each state, at both widths:
 *
 * - signed in: the dashboard's New app, a grocery list described to the finished card,
 *   Generate with deploy and the download ticked; each step done, the address, the deploy
 *   taking the stripped copy, which the worker serves at the app's own host and which shows
 *   its signed-in page (a stand-in sign-in), and the download holding the generated project; then a field's kind changed on the data type's form, and
 *   Update shows the breaking-records warning;
 * - signed out: the landing to the finished card, Generate, and the download, its record
 *   types named from the app's placeholder segment.
 *
 * Every expected word comes from the templates, the generator or the comparison, run in Node.
 */
import { readFileSync } from 'node:fs';
import JSZip from 'jszip';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { DriverSession } from '../src/driver/driver';
import { Engine, type EngineSnapshot } from '../src/engine/engine';
import { breakingChanges } from '../src/generator/breaking';
import { recordTypeName } from '../src/generator/names';
import { lexiconPath } from '../src/generator/project';
import type { FakeCall } from '../src/net/fake';
import { builtCard, finishedCard, type Card, type CardAnswer } from '../src/templates';
import { GENERATE_DIALOG_WORDS as W } from '../src/templates/generate-words';
import { LANDING_WORDS as L } from '../src/templates/landing-words';
import { GENERATE_WORDS } from '../src/templates/page-words';
import { DASHBOARD_WORDS as D } from '../src/ui/dashboard/words';
import type { AppSpec } from '../src/types/appspec';
import { answerCard, expectCard } from './support/cards';
import { atEachWidth, expectNoAxeFindings } from './support/helpers';
import { FAKE_HANDLE, fakeRepoConfig, fakeRepoLog, installFakeRepo } from './support/fake-repo';
import { serveDeployed, standInSignIn } from './support/deployed-app';

const HELD = 'Add items to my grocery list';
const NAME = 'Grocery list';

/** `e2e/z-stage3-walks.spec.ts`'s grocery list. */
const GROCERY: CardAnswer[][] = [
  [{ fit: 'core' }],
  [{ name: NAME, description: '', archetype: 'do-led' }],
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
  [{}],
  [],
];

interface Question { templateId: string; cards: Card[]; answers: CardAnswer[] }

function plan(): { questions: Question[]; snapshot: EngineSnapshot } {
  const driver = DriverSession.start();
  const questions: Question[] = [];
  for (const answers of GROCERY) {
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
  return { questions, snapshot: driver.state().snapshot };
}

function tabKey(): string {
  return test.info().project.name === 'webkit' ? 'Alt+Tab' : 'Tab';
}

async function tabTo(page: Page, target: Locator): Promise<void> {
  await expect(target).toBeVisible();
  for (let presses = 0; presses < 150; presses++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press(tabKey());
  }
  throw new Error(`Tab never reached ${target.toString()}`);
}

/**
 * Waits inside the page until `css` matches `count` nodes, then for the next frame: in Firefox
 * a locator check that polls while the run inserts its steps crashes the page once axe has
 * scanned it (build-log entry 14; `b2-adopt-a-published-type.spec.ts`). Without the scans
 * the run ends in Firefox as in the other browsers.
 */
async function settled(page: Page, css: string, count: number): Promise<void> {
  await page.waitForFunction(([selector, n]) => document.querySelectorAll(selector).length === n, [css, count] as const);
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
}

async function press(page: Page, target: Locator): Promise<void> {
  await tabTo(page, target);
  await page.keyboard.press('Enter');
}

const sheet = (page: Page): Locator => page.locator('#sheet');
const card = (page: Page): Locator => page.locator('#card');
const gen = (page: Page): Locator => page.locator('dialog.generate-dialog');
const button = (scope: Locator, name: string): Locator => scope.getByRole('button', { name, exact: true });
const corner = (page: Page, name: string): Locator => page.locator('#generate').getByRole('button', { name, exact: true });

async function calls(page: Page, call: FakeCall['call']): Promise<FakeCall[]> {
  return (await fakeRepoLog(page)).filter((c) => c.call === call);
}

async function pageDoc(page: Page): Promise<EngineSnapshot['doc']> {
  return page.evaluate(async () => {
    const entry: string = '/src/ui/main.ts';
    const mod = await import(/* @vite-ignore */ entry);
    return JSON.parse(JSON.stringify(mod.snapshot().doc)) as EngineSnapshot['doc'];
  });
}

/** Answers every card of the walk, but a held first answer's. */
async function walk(page: Page, questions: Question[], skipHeld: boolean): Promise<void> {
  for (const q of questions) {
    if (skipHeld && q.templateId === 'T2' && q.answers[0]?.text === HELD) continue;
    for (const [i, c] of q.cards.entries()) {
      await expectCard(page, c);
      await expectNoAxeFindings(page);
      await answerCard(page, c, q.answers[i]!);
    }
  }
}

/** The downloaded ZIP's files, by path. */
async function zipFiles(path: string): Promise<Map<string, string>> {
  const zip = await JSZip.loadAsync(readFileSync(path));
  const out = new Map<string, string>();
  for (const [name, entry] of Object.entries(zip.files)) if (!entry.dir) out.set(name, await entry.async('string'));
  return out;
}

atEachWidth(() => {
  test('signed in: New app to the finished card, Generate with deploy and download, then a kind changed and Update warns', async ({ page }) => {
    test.setTimeout(240_000);
    const p = plan();
    const naming = { handle: FAKE_HANDLE };
    const nsid = recordTypeName(Engine.load(p.snapshot).emit(), 'dt1', naming);
    await installFakeRepo(page, fakeRepoConfig({ signedIn: true }));
    await page.goto('/');
    await press(page, page.locator('.dashboard').getByRole('button', { name: D.newApp }));
    await expect(page).toHaveURL(/\/build\/fakekey\d+$/);
    const key = new URL(page.url()).pathname.split('/').pop()!;

    await walk(page, p.questions, false);
    const finished = finishedCard(p.snapshot.doc);
    await expect(card(page).getByRole('heading', { name: finished.heading, exact: true })).toBeVisible();
    await expectNoAxeFindings(page);

    // Generate: the first screen, deploy ticked, the download ticked by Space.
    await press(page, button(card(page), finished.generate));
    const g = gen(page);
    await expect(g.getByRole('heading', { name: W.title(NAME, false) })).toBeVisible();
    await expect(g.getByLabel(W.description)).toBeFocused();
    await page.keyboard.type('What to buy this week.');
    await expect(g.getByRole('checkbox', { name: W.deploy })).toBeChecked();
    await tabTo(page, g.getByRole('checkbox', { name: W.download }));
    await page.keyboard.press('Space');
    const list = g.locator('.generate-what-list > li');
    await expect(list).toHaveText([`${W.willPublish(1)}${nsid}`, W.willBuild, W.willDeploy(false), `${W.willDownload}grocery-list.zip`]);
    await expectNoAxeFindings(page);

    const download = page.waitForEvent('download');
    await press(page, button(g, W.start(false)));
    await settled(page, 'dialog.generate-dialog .generate-step[data-state="done"]', 4);
    await expect(g.getByRole('heading', { name: W.done(NAME, false) })).toBeVisible();
    await expect(g.locator('.generate-step > .generate-step-label')).toHaveText([
      `${W.publishStep(1)}, ${W.stepState.done}`,
      `${W.buildStep}, ${W.stepState.done}`,
      `${W.deployStep(false)}, ${W.stepState.done}`,
      `${W.downloadStep}, ${W.stepState.done}`,
    ]);
    const port = new URL(page.url()).port;
    const address = `grocery-list--tester.localhost:${port}`;
    await expect(g.locator('.generate-address')).toHaveText(address);
    await expectNoAxeFindings(page);
    expect((await calls(page, 'publish')).map((c) => c.key)).toEqual([nsid]);
    expect((await calls(page, 'deploy')).map((c) => c.key)).toEqual([`${key} grocery-list`]);

    // The deploy took the deployed copy: the page with its import map, the code stripped to JavaScript.
    const deployed = await page.evaluate(async () => {
      const entry: string = '/src/net/fake.ts';
      const fake = await import(/* @vite-ignore */ entry);
      return fake.fakeDeployedFiles() as { path: string; content: string }[];
    });
    const paths = deployed.map((f) => f.path);
    expect(paths).toContain('src/main.js');
    expect(paths.filter((p) => p.endsWith('.ts'))).toEqual([]);
    const html = deployed.find((f) => f.path === 'index.html')!.content;
    expect(html).toContain('<script type="importmap">');
    expect(html).toContain('./src/main.js');

    // The deployed copy at its own host, through the worker, its libraries from the wizard's
    // origin; signed in through a stand-in, it shows its signed-in page.
    const wizardOrigin = `http://localhost:${port}`;
    const appOrigin = `http://${address}`;
    const app = await page.context().newPage();
    const PDS = 'https://pds.example.test';
    const TESTER = 'did:plc:tester';
    const served = await serveDeployed(app, {
      serverOrigin: wizardOrigin,
      appOrigin,
      wizardOrigin,
      files: deployed,
      site: { did: TESTER, handle: FAKE_HANDLE, slug: 'grocery-list', appId: key, scope: 'atproto' },
      answer: (url) =>
        url.href === `${wizardOrigin}/gen-libs/@atproto/oauth-client-browser.js` ? { contentType: 'text/javascript', body: standInSignIn(TESTER, PDS) } : undefined,
    });
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    await app.route(`${PDS}/**`, (route) => {
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ records: [] }) });
    });
    await app.route('https://public.api.bsky.app/**', (route) =>
      route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ handle: FAKE_HANDLE, displayName: 'Tester' }) }),
    );
    await app.goto(`${appOrigin}/`);
    await expect(app.getByRole('heading', { level: 1, name: NAME })).toBeVisible();
    await expect(app.getByText(TESTER)).toBeVisible();
    await expect(app.getByRole('button', { name: 'Sign Out' })).toBeVisible();
    await app.waitForLoadState('networkidle');
    expect(served.libraries.sort()).toEqual(['200 /gen-libs/@atproto/api.js', '200 /gen-libs/@atproto/oauth-client-browser.js']);
    expect(served.errors).toEqual([]);
    await app.close();

    // The download is the generated project: its lexicon under the handle, the AppSpec with the description and author.
    const got = await download;
    expect(got.suggestedFilename()).toBe('grocery-list.zip');
    const files = await zipFiles((await got.path())!);
    expect(files.has('package.json') && files.has('src/main.ts')).toBe(true);
    expect(JSON.parse(files.get(lexiconPath(nsid))!).id).toBe(nsid);
    const spec = JSON.parse(files.get('appspec.json')!) as AppSpec;
    expect(spec.app).toMatchObject({ name: NAME, description: 'What to buy this week.', author: `@${FAKE_HANDLE}` });

    // Close: built, at its address; close the card too.
    await press(page, button(g, W.close));
    const built = builtCard(p.snapshot.doc, false, true);
    await expect(card(page).getByRole('heading', { name: built.heading })).toBeVisible();
    await expect(card(page).locator('.generate-address')).toHaveText(address);
    await expectNoAxeFindings(page);
    await press(page, card(page).getByRole('button', { name: built.close }));
    await expect(corner(page, GENERATE_WORDS.update)).toBeVisible();

    // The field "name" becomes a number on the data type's form.
    await press(page, page.locator('#data [data-type-id="dt1"]'));
    const form = page.locator('.type-form');
    await expect(form).toBeVisible();
    const kind = form.getByRole('combobox', { name: 'Kind' }).first();
    await tabTo(page, kind);
    await page.keyboard.press('n');
    await expect(kind).toHaveValue('number');
    await expectNoAxeFindings(page);
    await press(page, form.getByRole('button', { name: 'Save' }));
    await expect(form).toBeHidden();

    // Update: the breaking-records warning, its sentence the comparison's.
    const last = Engine.load(p.snapshot).emit();
    const next = structuredClone(last);
    next.dataTypes![0]!.fields.find((f) => f.name === 'name')!.type = 'number';
    const sentences = breakingChanges(next, last, naming, naming).map((b) => b.sentence);
    expect(sentences).toHaveLength(1);
    await press(page, corner(page, GENERATE_WORDS.update));
    await expect(g.getByRole('heading', { name: W.title(NAME, true) })).toBeVisible();
    const warning = g.locator('.generate-warning');
    await expect(warning).toContainText(W.breakingTitle);
    await expect(warning).toContainText(sentences[0]!);
    await expect(warning.locator('li')).toHaveText([W.breakingBack, W.breakingAnyway]);
    await expectNoAxeFindings(page);
  });

  test('signed out: the landing to the finished card, Generate, and the download named from the placeholder', async ({ page }) => {
    test.setTimeout(240_000);
    const p = plan();
    await installFakeRepo(page, fakeRepoConfig());
    await page.goto('/');
    await press(page, sheet(page).getByRole('button', { name: new RegExp(`^${L.appDoor}`) }));
    await expect(sheet(page).getByRole('textbox', { name: L.textHeading })).toBeFocused();
    await page.keyboard.type(HELD);
    await press(page, sheet(page).getByRole('button', { name: L.next, exact: true }));
    await press(page, sheet(page).getByRole('button', { name: L.continueWithout, exact: true }));
    await expect(page).toHaveURL(/\/build$/);

    await walk(page, p.questions, true);
    const finished = finishedCard(p.snapshot.doc);
    await expect(card(page).getByRole('heading', { name: finished.heading, exact: true })).toBeVisible();

    // The app's placeholder segment names its new type, in the dialog and in the download.
    const segment = (await pageDoc(page)).app!.unpublishedSegment!;
    expect(segment).toMatch(/^[a-z][a-z0-9]{15}$/);
    const nsid = recordTypeName(Engine.load(p.snapshot).emit(), 'dt1', { placeholder: segment });

    await press(page, button(card(page), finished.generate));
    const g = gen(page);
    await expect(g.getByRole('heading', { name: W.title(NAME, false) })).toBeVisible();
    await expect(g.getByRole('checkbox', { name: W.deploy })).toHaveAttribute('aria-disabled', 'true');
    await expect(g.getByRole('checkbox', { name: W.download })).toBeChecked();
    await expect(g.locator('.generate-what-list > li').first()).toContainText(nsid);
    await expectNoAxeFindings(page);

    const download = page.waitForEvent('download');
    await press(page, button(g, W.start(false)));
    const got = await download;
    expect(got.suggestedFilename()).toBe('grocery-list.zip');
    const files = await zipFiles((await got.path())!);
    expect(JSON.parse(files.get(lexiconPath(nsid))!).id).toBe(nsid);
    expect((JSON.parse(files.get('appspec.json')!) as AppSpec).app.unpublishedSegment).toBe(segment);
    await expect(g).toBeHidden();
    await expect(card(page).getByRole('heading', { name: builtCard(p.snapshot.doc, false, false).heading })).toBeVisible();
    await expectNoAxeFindings(page);
    expect([...(await calls(page, 'publish')), ...(await calls(page, 'deploy'))]).toEqual([]);
  });
});
