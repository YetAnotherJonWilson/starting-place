/**
 * Two whole apps, each walked from the very first question to the finished card by keys
 * alone, from an empty page (no saved state):
 *
 * - a grocery list: a new data type with one field, a list that opens a page for an item,
 *   and a form to add one;
 * - a recipe box: a published type adopted from the network (scenario C, every lookup
 *   answered with a stored response, as `b2-adopt-a-published-type.spec.ts` does), read from
 *   everyone on the network, shown as a list of the fields picked from its definition.
 *
 * Each card is the one the engine's run gives, read in Node from a `DriverSession` walked
 * with the same card answers (`DriverSession.answerCards`), and the page's document at the
 * end is that session's. The axe scan runs at every card and at the finished card.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page, type Route } from '@playwright/test';
import { DriverSession } from '../src/driver/driver';
import type { EngineSnapshot } from '../src/engine/engine';
import { finishedCard, type Card, type CardAnswer, type CardValue, type FoundType, type SearchControl } from '../src/templates';
import { lexiconRecordFields } from '../src/ui/lookups/lexicon-fields';
import type { LexiconDoc } from '../src/ui/lookups/lexicon-garden';
import { answerCard, dialog, expectCard, press, tabKey, tabTo } from './support/cards';
import { atEachWidth, expectNoAxeFindings, withoutPlaceholder } from './support/helpers';

const GROCERY: CardAnswer[][] = [
  [{ fit: 'core' }],
  [{ name: 'Grocery list', description: '', archetype: 'do-led' }],
  [{ text: 'Add items to my grocery list' }],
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
  [{}], // the page's order, kept (experiment-log entry 32)
  [],
];

const RESPONSES = join(import.meta.dirname, 'responses', 'b2-adopt');
const NSID = 'at.functions.recipe';

function stored(name: string): string {
  return readFileSync(join(RESPONSES, name), 'utf8');
}

/** The chosen type as the search card gives it, from the stored definition. */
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

const RECIPES: CardAnswer[][] = [
  [{ fit: 'core' }],
  [{ name: 'Recipe box', description: '', archetype: 'do-led' }],
  [{ text: 'See my saved recipes' }],
  [{ saved: 'yes' }, { who: 'app' }],
  [{ mode: 'one' }],
  [{ description: 'my saved recipes' }],
  [{ pick: { choice: 'already-on-network' } }, { found: foundFromStored() as unknown as CardValue }, { name: 'recipe' }],
  [{ pick: { choice: 'nothing-else' } }, { from: 'network' }],
  [{ who: 'declared' }, { returns: { dataTypeId: 'dt1', list: true } }, { inputs: [] }, { name: 'Recipes from everyone', description: 'my saved recipes' }],
  [{ done: true }],
  [],
  [{ realization: { realization: 'componentType', componentType: 'list' } }, { fields: [{ field: 'title' }, { field: 'steps' }] }, { fit: 'fits' }],
  [{ open: false }],
  [{ viewName: 'Recipes' }],
];

interface Question {
  templateId: string;
  cards: Card[];
  answers: CardAnswer[];
}

interface Planned {
  questions: Question[];
  doc: EngineSnapshot['doc'];
}

/** Walks the answers through a new session, card by card, as the page will. */
function plan(walk: CardAnswer[][]): Planned {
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

/** Answers each lookup with its stored response; any other request is aborted and recorded. */
async function serveLookups(page: Page, unexpected: string[]): Promise<void> {
  await page.route('**/lexicon-garden/xrpc/garden.lexicon.suggest*', async (route: Route) => {
    if (new URL(route.request().url()).searchParams.get('q') === 'recipe') {
      return route.fulfill({ contentType: 'application/json', body: stored('garden-suggest-recipe.json') });
    }
    unexpected.push(route.request().url());
    return route.abort();
  });
  await page.route('**/lexicon-garden/xrpc/com.atproto.lexicon.resolveLexicon*', async (route: Route) => {
    if (new URL(route.request().url()).searchParams.get('nsid') === NSID) {
      return route.fulfill({ contentType: 'application/json', body: stored(`garden-resolve-${NSID}.json`) });
    }
    unexpected.push(route.request().url());
    return route.abort();
  });
  await page.route('https://lexistats.linkedtrust.us/**', async (route: Route) => {
    if (new URL(route.request().url()).pathname === '/api/v1/lexicon-meta') {
      return route.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: stored('lexistats-lexicon-meta.json') });
    }
    unexpected.push(route.request().url());
    return route.abort();
  });
}

/**
 * Waits inside the page until `css` matches, then for the next frame: in Firefox a locator
 * check that polls while a fetch inserts a node crashes the page once axe has scanned it
 * (`b2-adopt-a-published-type.spec.ts`).
 */
async function settled(page: Page, css: string): Promise<void> {
  await page.waitForFunction((selector) => document.querySelector(selector) !== null, css);
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
}

/** The search card: type the query, pick the stored result by keys, then Next. */
async function search(page: Page, card: Card): Promise<void> {
  const control = card.controls.find((c): c is SearchControl => c.kind === 'search')!;
  await tabTo(page, dialog(page).getByRole('textbox', { name: control.words.queryLabel }));
  await page.keyboard.type('recipe');
  await settled(page, '#card .card-results');
  const rows = page.locator('#card .card-tab-panel:not([hidden]) .card-results input[type="radio"]');
  const names = await page.locator('#card .card-tab-panel:not([hidden]) .card-results .card-result-nsid').evaluateAll((els) =>
    els.map((el) => el.firstChild?.textContent ?? ''),
  );
  const index = names.indexOf(NSID);
  expect(index, `${NSID} is among the results`).toBeGreaterThanOrEqual(0);
  for (let presses = 0; presses < 60; presses++) {
    if (await rows.first().evaluate((el) => el === document.activeElement)) break;
    await page.keyboard.press(tabKey());
  }
  for (let i = 0; i < index; i++) await page.keyboard.press('ArrowDown');
  if (index === 0) await page.keyboard.press('Space');
  await settled(page, '#card button.primary:not([disabled])');
  await press(page, card.button);
}

async function pageSnapshot(page: Page): Promise<EngineSnapshot> {
  const snapshot = await page.evaluate(async () => {
    const entry: string = '/src/ui/main.ts';
    const mod = await import(/* @vite-ignore */ entry);
    return JSON.parse(JSON.stringify(mod.snapshot())) as EngineSnapshot;
  });
  return { ...snapshot, doc: withoutPlaceholder(snapshot.doc) };
}

/** Walks every question's cards from the empty page, scanning at each card, to the finished card. */
async function walk(page: Page, p: Planned): Promise<void> {
  await page.goto('/build');
  for (const q of p.questions) {
    for (const [i, card] of q.cards.entries()) {
      await expectCard(page, card);
      await expectNoAxeFindings(page);
      if (card.controls.some((c) => c.kind === 'search')) await search(page, card);
      else await answerCard(page, card, q.answers[i]!);
    }
  }
  const finished = finishedCard(p.doc);
  await expect(dialog(page).getByRole('heading', { name: finished.heading, exact: true })).toBeVisible();
  await expect(page.locator('#card')).toHaveAttribute('data-place', 'centered');
  await expectNoAxeFindings(page);
}

atEachWidth(() => {
  test('a grocery list, from the first question to the finished card: the document is the driver’s', async ({ page }) => {
    test.setTimeout(120_000);
    const p = plan(GROCERY);
    await walk(page, p);
    expect((await pageSnapshot(page)).doc).toEqual(p.doc);
    // The page opened from the list holds a detail of the item.
    const detail = p.doc.views.find((v) => v.name === 'Grocery item details');
    expect(detail?.componentIds.map((id) => p.doc.components.find((c) => c.id === id)?.componentType)).toEqual(['detail']);
  });

  test('a recipe box that adopts a published type and reads it from the network, to the finished card', async ({ page }) => {
    test.setTimeout(120_000);
    const unexpected: string[] = [];
    await serveLookups(page, unexpected);
    const p = plan(RECIPES);
    await walk(page, p);
    expect((await pageSnapshot(page)).doc).toEqual(p.doc);
    expect(p.doc.dataTypes?.[0]).toMatchObject({ source: 'existing-lexicon', cardinality: 'collection', fields: [{ name: 'steps' }, { name: 'title' }] });
    expect(p.doc.reads?.[0]).toMatchObject({ from: 'network', returns: { dataTypeId: 'dt1', list: true } });
    expect(unexpected).toEqual([]);
  });
});
