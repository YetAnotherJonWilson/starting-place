/**
 * Stage-1 leftovers (task d-leftovers), each from a saved state of its own:
 *
 * - a data type's lines (its fields, its reads, its warnings) sit inside the type's card on
 *   the map (`d-map-recipes-network`, `d-adopt-at-t6`);
 * - an open card never covers the region it points at: beside the Data region, a wide card
 *   with no room for its whole width narrows to fit beside it (`d-adopt-at-t6`), and the
 *   realization card sits clear of the Components column (`d-map-recipes-network`);
 * - T15's card for a requirement that arrives after the component it could join or be
 *   connected to: ticking items off joins the list (`d-t15-late-tick-off`); a list after a
 *   search box is connected to it (`d-t15-late-list`);
 * - T11 offers a page that already shows the list's type as the page an item opens
 *   (`d-t11-existing-page`).
 *
 * Every word a test looks for comes from the engine, read in Node from a `DriverSession`
 * resumed from the same saved state. Keys only. At 360px the card sits over the item: the
 * phone layout is its own piece of work, so the placement checks run at 1440px (and once at
 * 1024px, where the wide card has to narrow).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { DriverSession } from '../src/driver/driver';
import type { EngineSnapshot } from '../src/engine/engine';
import type { Card, CardAnswer } from '../src/templates';
import { answerCard, dialog, expectCard } from './support/cards';
import { atEachWidth, expectNoAxeFindings, openAt, withoutPlaceholder } from './support/helpers';

function driverAt(state: string): DriverSession {
  const snapshot = JSON.parse(readFileSync(join(import.meta.dirname, 'states', `${state}.state.json`), 'utf8')) as EngineSnapshot;
  return DriverSession.load({ status: 'active', snapshot, transcript: [] });
}

/** The cards the open question shows for `answers`, and the card after the answer is taken. */
function plan(state: string, answers: CardAnswer[]): { cards: Card[]; next: Card; doc: EngineSnapshot['doc'] } {
  const driver = driverAt(state);
  const q = driver.question()!;
  const cards = answers.map((_, i) => {
    const step = q.run!(answers.slice(0, i));
    if (!('card' in step)) throw new Error(`${q.templateId} finished after ${i} cards`);
    return step.card;
  });
  expect(driver.answerCards(answers)).toEqual({ accepted: true });
  const step = driver.question()!.run!([]);
  if (!('card' in step)) throw new Error('no card follows');
  return { cards, next: step.card, doc: driver.state().snapshot.doc };
}

async function pageSnapshot(page: Page): Promise<EngineSnapshot> {
  const snapshot = await page.evaluate(async () => {
    const entry: string = '/src/ui/main.ts';
    const mod = await import(/* @vite-ignore */ entry);
    return JSON.parse(JSON.stringify(mod.snapshot())) as EngineSnapshot;
  });
  return { ...snapshot, doc: withoutPlaceholder(snapshot.doc) };
}

type Box = { x: number; y: number; width: number; height: number };
const box = async (l: Locator): Promise<Box> => (await l.boundingBox())!;
const inside = (inner: Box, outer: Box): boolean =>
  inner.x >= outer.x - 0.5 && inner.y >= outer.y - 0.5 && inner.x + inner.width <= outer.x + outer.width + 0.5 && inner.y + inner.height <= outer.y + outer.height + 0.5;
const apart = (a: Box, b: Box): boolean => a.x + a.width <= b.x + 0.5 || b.x + b.width <= a.x + 0.5;

/** Each type's card has its border round it, and every line of the type lies inside. */
async function expectLinesInside(page: Page): Promise<void> {
  const types = page.locator('#data .map-type');
  expect(await types.count()).toBeGreaterThan(0);
  for (const type of await types.all()) {
    // The card's border is drawn round the whole type, not round its name and line alone.
    expect(await type.evaluate((el) => getComputedStyle(el).borderTopStyle)).toBe('solid');
    const card = await box(type);
    const lines = type.locator(':scope > span:visible');
    expect(await lines.count()).toBeGreaterThan(2);
    for (const line of await lines.all()) expect(inside(await box(line), card), await line.innerText()).toBe(true);
  }
}

/** The wide search card, beside the Data region: "Something already out on the network", then Next. */
async function openSearch(page: Page): Promise<void> {
  await openAt(page, 'd-adopt-at-t6');
  const driver = driverAt('d-adopt-at-t6');
  const first = driver.question()!.run!([]);
  if (!('card' in first)) throw new Error('T6 shows no card');
  await answerCard(page, first.card, { pick: { choice: 'already-on-network' } });
  await expect(page.locator('#card[data-wide]')).toBeVisible();
}

atEachWidth((width) => {
  test('a data type’s fields, reads and warnings sit inside its card', async ({ page }) => {
    await openAt(page, 'd-map-recipes-network');
    await expect(page.locator('#data .map-type-reads')).toBeVisible();
    await expectLinesInside(page);
    await expectNoAxeFindings(page);
  });

  test('a wide card beside the Data region never covers it', async ({ page }) => {
    await openSearch(page);
    await expectNoAxeFindings(page);
    if (width === 360) return;
    const card = page.locator('#card');
    for (const size of [1440, 1024]) {
      await page.setViewportSize({ width: size, height: 800 });
      // The card is placed again once the resize reaches it.
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      await expect(async () => {
        expect(await card.getAttribute('data-side')).toBe('right');
        expect(apart(await box(card), await box(page.locator('#data')))).toBe(true);
        // Narrowed or not, the card stays on the page.
        expect((await box(card)).x + (await box(card)).width).toBeLessThanOrEqual(size);
      }).toPass({ timeout: 2000 });
    }
  });

  test('the realization card sits clear of the Components column', async ({ page }) => {
    await openAt(page, 'd-map-recipes-network');
    await expect(page.locator('#card[data-wide]')).toBeVisible();
    await expectNoAxeFindings(page);
    if (width === 360) return;
    await expect(async () => {
      expect(apart(await box(page.locator('#card')), await box(page.locator('#components')))).toBe(true);
    }).toPass();
  });

  test('T15: ticking items off, after the list was made, can join the list', async ({ page }) => {
    const answer = { where: { place: 'join', componentId: 'c1' } };
    const p = plan('d-t15-late-tick-off', [answer]);
    await openAt(page, 'd-t15-late-tick-off');
    const [card] = p.cards as [Card];
    await expectCard(page, card);
    await expect(dialog(page)).toContainText('Or make it part of a component you have');
    await expectNoAxeFindings(page);
    await answerCard(page, card, answer);
    // The joined list's look is asked again.
    await expectCard(page, p.next);
    expect((await pageSnapshot(page)).doc).toEqual(p.doc);
    await expectNoAxeFindings(page);
  });

  test('T15: a list arriving after a search box can be its own component, set by the box', async ({ page }) => {
    const answer = { where: { place: 'wire', inputComponentId: 'c1' } };
    const p = plan('d-t15-late-list', [answer]);
    await openAt(page, 'd-t15-late-list');
    const [card] = p.cards as [Card];
    await expectCard(page, card);
    await expect(dialog(page)).toContainText(card.explanation!);
    await expectNoAxeFindings(page);
    await answerCard(page, card, answer);
    await expectCard(page, p.next);
    const doc = (await pageSnapshot(page)).doc;
    expect(doc).toEqual(p.doc);
    expect(doc.components.map((c) => c.name)).toEqual(['Type a search', 'My grocery list']);
  });

  test('T11: a page that already shows the item can be the page it opens', async ({ page }) => {
    const driver = driverAt('d-t11-existing-page');
    const pageId = driver.state().snapshot.doc.views.find((v) => v.name === 'Grocery item details')!.id;
    const answer = { open: pageId };
    const p = plan('d-t11-existing-page', [answer]);
    await openAt(page, 'd-t11-existing-page');
    const [card] = p.cards as [Card];
    await expectCard(page, card);
    await expect(dialog(page)).toContainText('Or open a page you already have');
    await expectNoAxeFindings(page);
    await answerCard(page, card, answer);
    await expectCard(page, p.next);
    const doc = (await pageSnapshot(page)).doc;
    expect(doc).toEqual(p.doc);
    expect(doc.components.find((c) => c.id === driver.question()!.target)?.parameterizes).toBe(pageId);
    await expectNoAxeFindings(page);
  });
});
