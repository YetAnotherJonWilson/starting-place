/**
 * Adopting a data type already out on the network (`builder/ui-spec.md` § 1 item 15, the
 * search with preview; scenario C of `mockups/ui-09-question-cards.html`, in appspec-design):
 * from a saved state at T6, search "recipe", pick a result, see its fields, adopt it, and find
 * it in the document. Also: the search failing and Retry (§ 1 item 13, the card in place),
 * and the Browse popular tab.
 *
 * Every lookup request is answered with a stored response recorded once from the real service
 * (§ 5 item 9 point 1), kept in `e2e/responses/b2-adopt/`. A request with no stored response
 * is aborted and fails the test. Every word looked for comes from the engine's run.
 *
 * Keys: Tab (Alt+Tab in WebKit) moves focus; arrows move a radio pick or a tab; typing fills a
 * box; Enter presses a button.
 *
 * After each step that fetches, the test waits for the card's end state inside the page
 * (`settled`) before any locator check: in Firefox, once axe has scanned the page, a locator
 * check that polls while the page inserts a node from a timer or a fetch crashes the page. It
 * is not this card's doing: a node inserted by a timer into the grocery state's T3.5 card does
 * it too. Waiting inside the page with `waitForFunction` does not.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Locator, type Page, type Route } from '@playwright/test';
import { DriverSession } from '../src/driver/driver';
import type { EngineSnapshot } from '../src/engine/engine';
import type { Card, CardAnswer, CardValue, FoundType, SearchControl } from '../src/templates';
import { lexiconRecordFields } from '../src/ui/lookups/lexicon-fields';
import type { LexiconDoc } from '../src/ui/lookups/lexicon-garden';
import { atEachWidth, expectNoAxeFindings, openAt } from './support/helpers';

const STATE = 'b2-adopt-at-t6';
const RESPONSES = join(import.meta.dirname, 'responses', 'b2-adopt');
const NSID = 'at.functions.recipe';

function stored(name: string): string {
  return readFileSync(join(RESPONSES, name), 'utf8');
}

/** The chosen type as the search card gives it, from the stored definition (not in the catalog). */
function foundFromStored(): FoundType {
  const { schema } = JSON.parse(stored(`garden-resolve-${NSID}.json`)) as { schema: LexiconDoc };
  const record = lexiconRecordFields(schema)!;
  return {
    nsid: NSID,
    description: schema.defs.main!.description!,
    cardinality: record.cardinality,
    fields: [
      ...record.fields.map((f) => ({ name: f.name, required: f.required === true, type: f.type })),
      ...record.unmapped.map((u) => ({ name: u.name, required: false, lexiconType: u.lexiconType })),
    ],
  };
}

/** The cards of the run from the saved state, read in Node from the engine. */
function runCards(found?: FoundType): { attach: Card; find: Card; preview?: Card } {
  const snapshot = JSON.parse(readFileSync(join(import.meta.dirname, 'states', `${STATE}.state.json`), 'utf8')) as EngineSnapshot;
  const driver = DriverSession.load({ status: 'active', snapshot, transcript: [] } as Parameters<typeof DriverSession.load>[0]);
  const run = driver.question()!.run!;
  const card = (sofar: CardAnswer[]): Card => {
    const step = run(sofar);
    if (!('card' in step)) throw new Error('the run finished early');
    return step.card;
  };
  const pick = { pick: { choice: 'already-on-network' } };
  return {
    attach: card([]),
    find: card([pick]),
    ...(found !== undefined ? { preview: card([pick, { found: found as unknown as CardValue }]) } : {}),
  };
}

/** The card the attach loop asks next, once the stored type is adopted as “recipe”. */
function againAfterAdopting(): Card {
  const snapshot = JSON.parse(readFileSync(join(import.meta.dirname, 'states', `${STATE}.state.json`), 'utf8')) as EngineSnapshot;
  const driver = DriverSession.load({ status: 'active', snapshot, transcript: [] } as Parameters<typeof DriverSession.load>[0]);
  const found = { found: foundFromStored() as unknown as CardValue };
  expect(driver.answerCards([{ pick: { choice: 'already-on-network' } }, found, { name: 'recipe' }])).toEqual({ accepted: true });
  const step = driver.question()!.run!([]);
  if (!('card' in step)) throw new Error('no card after adopting');
  return step.card;
}

/** Answers each lookup with its stored response; `suggest` may be swapped to fail. */
async function serveLookups(page: Page, unexpected: string[], suggest: { fail: boolean } = { fail: false }): Promise<void> {
  await page.route('**/lexicon-garden/xrpc/garden.lexicon.suggest*', async (route: Route) => {
    const q = new URL(route.request().url()).searchParams.get('q');
    if (suggest.fail) return route.abort('internetdisconnected');
    if (q === 'recipe') return route.fulfill({ contentType: 'application/json', body: stored('garden-suggest-recipe.json') });
    unexpected.push(route.request().url());
    return route.abort();
  });
  await page.route('**/lexicon-garden/xrpc/com.atproto.lexicon.resolveLexicon*', async (route: Route) => {
    const nsid = new URL(route.request().url()).searchParams.get('nsid');
    if (nsid === NSID) return route.fulfill({ contentType: 'application/json', body: stored(`garden-resolve-${NSID}.json`) });
    unexpected.push(route.request().url());
    return route.abort();
  });
  await page.route('https://lexistats.linkedtrust.us/**', async (route: Route) => {
    if (new URL(route.request().url()).pathname === '/api/v1/lexicon-meta') {
      return route.fulfill({
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*' },
        body: stored('lexistats-lexicon-meta.json'),
      });
    }
    unexpected.push(route.request().url());
    return route.abort();
  });
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function dialog(page: Page): Locator {
  return page.getByRole('dialog');
}

function tabKey(): string {
  return test.info().project.name === 'webkit' ? 'Alt+Tab' : 'Tab';
}

async function tabTo(page: Page, target: Locator): Promise<void> {
  await expect(target).toBeVisible();
  for (let presses = 0; presses < 60; presses++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press(tabKey());
  }
  throw new Error(`Tab never reached ${target.toString()}`);
}

/** Picks a radio by keys within `group`: Tab to the group's first, then the arrows. */
async function pickIn(page: Page, group: Locator, label: string): Promise<void> {
  const target = group.getByRole('radio', { name: new RegExp(`^\\s*${escapeRegExp(label)}`) });
  await expect(target).toHaveCount(1);
  await tabTo(page, group.locator('input[type="radio"]:not([disabled])').first());
  for (let presses = 0; presses < 12; presses++) {
    if (await target.evaluate((el) => el === document.activeElement)) break;
    await page.keyboard.press('ArrowDown');
  }
  if (!(await target.isChecked())) await page.keyboard.press('Space');
  await expect(target).toBeChecked();
}

/**
 * Waits inside the page, by the DOM alone, until the card shows what a fetch brings (see the
 * header), then for the next frame.
 */
async function settled(page: Page, css: string): Promise<void> {
  await page.waitForFunction((selector) => document.querySelector(selector) !== null, css);
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
}

/** The card's primary button can be used: the chosen result's fields have come. */
const READY = '#card button.primary:not([disabled])';
/** A search has answered: results, nothing found, or its failure. */
const ANSWERED = '#card .card-tab-panel:not([hidden]) .card-results, #card .card-failure, #card .card-search-results > p:not(:empty)';

/**
 * Picks a result by keys: Tab to the first result, then the arrows, each move fetching that
 * result's fields; checked by CSS while the fetch runs.
 */
async function pickResult(page: Page, nsid: string): Promise<void> {
  const rows = page.locator('#card .card-tab-panel:not([hidden]) .card-results input[type="radio"]');
  const names = await page.locator('#card .card-tab-panel:not([hidden]) .card-results .card-result-nsid').evaluateAll((els) =>
    els.map((el) => el.firstChild?.textContent ?? ''),
  );
  const index = names.indexOf(nsid);
  if (index < 0) throw new Error(`no result ${nsid} in ${names.join(', ')}`);
  await rows.first().evaluate((el) => el.scrollIntoView());
  for (let presses = 0; presses < 60; presses++) {
    if (await rows.first().evaluate((el) => el === document.activeElement)) break;
    await page.keyboard.press(tabKey());
  }
  for (let i = 0; i < index; i++) await page.keyboard.press('ArrowDown');
  if (index === 0) await page.keyboard.press('Space');
  await settled(page, READY);
  expect(await rows.nth(index).isChecked()).toBe(true);
}

async function press(page: Page, name: string): Promise<void> {
  await tabTo(page, dialog(page).getByRole('button', { name, exact: true }));
  await page.keyboard.press('Enter');
}

async function expectCard(page: Page, card: Card): Promise<void> {
  await expect(dialog(page).getByRole('heading', { name: card.prompt, exact: true })).toBeVisible();
  if (card.counter !== undefined) await expect(dialog(page)).toContainText(card.counter);
}

function words(card: Card): SearchControl['words'] {
  const control = card.controls.find((c) => c.kind === 'search');
  if (control?.kind !== 'search') throw new Error('no search on the card');
  return control.words;
}

async function pageSnapshot(page: Page): Promise<EngineSnapshot> {
  return page.evaluate(async () => {
    const entry: string = '/src/ui/main.ts';
    const mod = await import(/* @vite-ignore */ entry);
    return JSON.parse(JSON.stringify(mod.snapshot())) as EngineSnapshot;
  });
}

/** From the first card to the search card. */
async function toSearch(page: Page): Promise<Card> {
  const { attach, find } = runCards();
  await openAt(page, STATE);
  await expectCard(page, attach);
  await expectNoAxeFindings(page);
  await pickIn(page, dialog(page), 'Something already out on the network');
  await press(page, attach.button);
  await expectCard(page, find);
  await expectNoAxeFindings(page);
  return find;
}

async function typeQuery(page: Page, find: Card, text: string): Promise<void> {
  await tabTo(page, dialog(page).getByRole('textbox', { name: words(find).queryLabel }));
  await page.keyboard.type(text);
  await settled(page, '#card .card-results, #card .card-failure');
}

atEachWidth(() => {
  test('search “recipe”, see one’s fields, adopt it: the document has it, read only, on the requirement', async ({ page }) => {
    const unexpected: string[] = [];
    await serveLookups(page, unexpected);
    const find = await toSearch(page);
    await typeQuery(page, find, 'recipe');
    const results = dialog(page).getByRole('group', { name: words(find).resultsLabel });
    await expect(results.getByRole('radio', { name: new RegExp(`^${escapeRegExp(NSID)}`) })).toBeVisible();
    // Only record types are offered: the queries and procedures Lexicon Garden suggests are not.
    await expect(results.getByRole('radio', { name: /^africa\.kandake\.asha\.recipe\.get/ })).toHaveCount(0);
    await expectNoAxeFindings(page);

    await pickResult(page, NSID);
    await press(page, find.button);

    // The preview's words, from the run given the type the stored responses describe.
    const { preview } = runCards(foundFromStored());
    await expectCard(page, preview!);
    const table = dialog(page).getByRole('table');
    const rows = preview!.controls.find((c) => c.kind === 'table')!;
    if (rows.kind !== 'table') throw new Error('no table');
    await expect(table.getByRole('row')).toHaveCount(rows.rows.length + 1);
    await expect(table.getByRole('row', { name: /^title text required/ })).toBeVisible();
    const line = preview!.controls.find((c) => c.kind === 'line')!;
    if (line.kind !== 'line') throw new Error('no name line');
    const name = dialog(page).getByRole('textbox', { name: line.label });
    await expect(name).toHaveValue('recipe');
    await expectNoAxeFindings(page);
    await press(page, preview!.button);

    // The attach loop asks again, and the type is in the document.
    await expectCard(page, againAfterAdopting());
    await expectNoAxeFindings(page);
    const { doc } = await pageSnapshot(page);
    const adopted = doc.dataTypes?.find((t) => t.lexicon?.nsid === NSID);
    expect(adopted).toMatchObject({ name: 'recipe', source: 'existing-lexicon', fields: [] });
    expect(doc.requirements[0]!.dataTypeIds).toEqual([adopted!.id]);
    // The re-offer lists it as attached.
    await expect(dialog(page).getByRole('radio', { name: /^recipe/ })).toBeDisabled();
    expect(unexpected).toEqual([]);
  });

  test('the search failing shows its sentence and Retry in the card; Retry brings the results', async ({ page }) => {
    const unexpected: string[] = [];
    const suggest = { fail: true };
    await serveLookups(page, unexpected, suggest);
    // The catalog fails too, so the search has nothing at all.
    await page.route('https://lexistats.linkedtrust.us/**', (route) => route.abort('internetdisconnected'));
    const find = await toSearch(page);
    const w = words(find);
    await typeQuery(page, find, 'recipe');
    const alert = dialog(page).getByRole('alert');
    await expect(alert).toContainText(w.searchFailed.heading);
    await expect(alert).toContainText(w.searchFailed.sentence);
    await expect(dialog(page).getByRole('textbox', { name: w.queryLabel })).toHaveValue('recipe');
    await expectNoAxeFindings(page);

    suggest.fail = false;
    await tabTo(page, alert.getByRole('button', { name: w.retry, exact: true }));
    await page.keyboard.press('Enter');
    await settled(page, '#card .card-results');
    await expect(dialog(page).getByRole('radio', { name: new RegExp(`^${escapeRegExp(NSID)}`) })).toBeVisible();
    await expect(dialog(page).getByRole('alert')).toHaveCount(0);
    expect(unexpected).toEqual([]);
  });

  test('Browse popular lists the most-used record types by category, and an address can be typed directly', async ({ page }) => {
    const unexpected: string[] = [];
    await serveLookups(page, unexpected);
    const find = await toSearch(page);
    const w = words(find);
    await tabTo(page, dialog(page).getByRole('tab', { name: w.searchTab }));
    await page.keyboard.press('ArrowRight');
    await settled(page, ANSWERED);
    const browse = dialog(page).getByRole('tab', { name: w.browseTab });
    await expect(browse).toHaveAttribute('aria-selected', 'true');
    const panel = dialog(page).getByRole('tabpanel', { name: w.browseTab });
    const catalog = JSON.parse(stored('lexistats-lexicon-meta.json')) as {
      lexicons: { nsid: string; schema_type?: string; unique_users_7d?: number; category?: string }[];
    };
    const records = catalog.lexicons.filter((l) => l.schema_type === 'record');
    const top = [...records].sort((a, b) => (b.unique_users_7d ?? 0) - (a.unique_users_7d ?? 0))[0]!;
    await expect(panel.getByRole('radio').first()).toHaveAccessibleName(new RegExp(`^${escapeRegExp(top.nsid)}`));
    await expect(panel.getByRole('button', { name: new RegExp(`^Show more \\(${records.length - 20} remaining\\)`) })).toBeVisible();
    await expectNoAxeFindings(page);

    // One category: every result is in it.
    const pills = panel.getByRole('group', { name: w.categoriesLabel });
    await tabTo(page, pills.getByRole('button', { name: /^social [0-9]/ }));
    await page.keyboard.press('Enter');
    const social = records.filter((l) => l.category === 'social').length;
    await expect(panel.getByRole('radio')).toHaveCount(Math.min(social, 20));

    // The address typed directly, then Look up.
    await tabTo(page, dialog(page).getByRole('textbox', { name: w.directLabel }));
    await page.keyboard.type(NSID);
    await page.keyboard.press('Enter');
    await settled(page, READY);
    await expectNoAxeFindings(page);
    expect(unexpected).toEqual([]);
  });
});
