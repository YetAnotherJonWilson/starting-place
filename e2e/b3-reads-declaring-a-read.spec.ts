/**
 * Declaring a read (`mockups/ui-09-question-cards.html` scenario A, in appspec-design), from
 * two saved states made through the real engine (`npm run states`), by keys alone:
 *
 * - a read of everyone's grocery items (T16): who answers, what it returns, an input added
 *   on the inputs card, the sort left as it starts, and the read's name; the Data region then
 *   shows the type in its own container with the read's line;
 * - a read of a set of people's grocery items (T13): the set decided at setup, what it
 *   returns, and no inputs.
 *
 * Each walk ends on the next card the engine asks for, the intake's re-offer.
 *
 * Every word a test looks for comes from the engine: each card is read in Node from a
 * `DriverSession` resumed from the same state and given the same card answers.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { DriverSession } from '../src/driver/driver';
import type { EngineSnapshot } from '../src/engine/engine';
import type { Card, CardAnswer, ChoiceControl } from '../src/templates';
import { atEachWidth, expectNoAxeFindings, openAt, withoutPlaceholder } from './support/helpers';

const NETWORK: CardAnswer[] = [
  { who: 'declared' },
  { returns: { dataTypeId: 'dt-item', list: true } },
  { inputs: [{ name: 'shop', type: 'record|dt-item', starts: 'none' }] },
  { sort: { field: 'added', direction: 'desc' } },
  { name: 'Items nearby', description: 'what others nearby are adding' },
];
const SET: CardAnswer[] = [{ set: 'configured' }, { returns: { dataTypeId: 'dt-item', list: true } }, { inputs: [] }];

interface Planned {
  cards: Card[];
  doc: EngineSnapshot['doc'];
  /** The question asked next: the intake's re-offer. */
  next: string;
}

/** Each card of the question asked at the saved state, and the document after its answer. */
function plan(state: string, answers: CardAnswer[]): Planned {
  const snapshot = JSON.parse(readFileSync(join(import.meta.dirname, 'states', `${state}.state.json`), 'utf8')) as EngineSnapshot;
  const driver = DriverSession.load({ status: 'active', snapshot, transcript: [] });
  const q = driver.question();
  if (q?.run === undefined) throw new Error(`no run for ${q?.templateId}`);
  const cards: Card[] = [];
  for (let i = 0; i < answers.length; i++) {
    const step = q.run(answers.slice(0, i));
    if (!('card' in step)) throw new Error(`${q.templateId} finished early`);
    cards.push(step.card);
  }
  expect(driver.answerCards(answers)).toEqual({ accepted: true });
  const next = driver.question()?.run?.([]);
  if (next === undefined || !('card' in next)) throw new Error('no card is asked next');
  return { cards, doc: driver.state().snapshot.doc, next: next.card.prompt };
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
  for (let presses = 0; presses < 40; presses++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press(tabKey());
  }
  throw new Error(`Tab never reached ${target.toString()}`);
}

/** Picks a choice by keys: Tab to the list, then the arrow keys to the choice. */
async function pick(page: Page, label: string): Promise<void> {
  const card = dialog(page);
  const target = card.getByRole('radio', { name: new RegExp(`^\\s*${escapeRegExp(label)}`) });
  await expect(target).toHaveCount(1);
  await tabTo(page, card.locator('input[type="radio"]:not([disabled])').first());
  for (let presses = 0; presses < 12; presses++) {
    if (await target.evaluate((el) => el === document.activeElement)) break;
    await page.keyboard.press('ArrowDown');
  }
  if (!(await target.isChecked())) await page.keyboard.press('Space');
  await expect(target).toBeChecked();
}

async function press(page: Page, name: string | RegExp): Promise<void> {
  await tabTo(page, dialog(page).getByRole('button', typeof name === 'string' ? { name, exact: true } : { name }));
  await page.keyboard.press('Enter');
}

async function typeInto(page: Page, box: Locator, words: string): Promise<void> {
  await tabTo(page, box);
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type(words);
  await expect(box).toHaveValue(words);
}

function labelOf(card: Card, value: unknown): string {
  const control = card.controls.find((c) => c.kind === 'choice') as ChoiceControl | undefined;
  for (const section of control?.sections ?? []) {
    for (const o of section.options) if (JSON.stringify(o.value) === JSON.stringify(value)) return o.label;
  }
  throw new Error(`no row with ${JSON.stringify(value)} on ${card.step}`);
}

async function expectCard(page: Page, card: Card): Promise<void> {
  await expect(dialog(page).getByRole('heading', { name: card.prompt, exact: true })).toBeVisible();
  if (card.counter !== undefined) await expect(dialog(page)).toContainText(card.counter);
}

async function pageSnapshot(page: Page): Promise<EngineSnapshot> {
  const snapshot = await page.evaluate(async () => {
    const entry: string = '/src/ui/main.ts';
    const mod = await import(/* @vite-ignore */ entry);
    return JSON.parse(JSON.stringify(mod.snapshot())) as EngineSnapshot;
  });
  return { ...snapshot, doc: withoutPlaceholder(snapshot.doc) };
}

type At = (state: string) => Promise<void>;

async function walkNetwork(page: Page, p: Planned, at: At): Promise<void> {
  const [who, returns, inputs, sort, name] = p.cards as [Card, Card, Card, Card, Card];
  await openAt(page, 'b3-reads-network');
  await expectCard(page, who);
  await at('who answers');
  await pick(page, labelOf(who, 'declared'));
  await press(page, who.button);

  await expectCard(page, returns);
  await at('what it returns');
  await pick(page, labelOf(returns, { dataTypeId: 'dt-item', list: true }));
  await press(page, returns.button);

  await expectCard(page, inputs);
  await at('inputs, none yet');
  const card = dialog(page);
  const addRow = card.getByRole('group', { name: 'Add an input' });
  await typeInto(page, addRow.getByRole('textbox', { name: 'Name', exact: true }), 'shop');
  await tabTo(page, addRow.getByRole('button', { name: 'Add', exact: true }));
  await page.keyboard.press('Enter');
  const added = card.getByRole('list', { name: 'Added so far' }).getByRole('listitem');
  await expect(added).toHaveCount(1);
  await expect(added.first()).toContainText('shop');
  await at('inputs, one added');
  const done = card.getByRole('button', { name: /^No more inputs/ });
  await tabTo(page, done);
  await page.keyboard.press('Enter');
  await expect(done).toHaveAttribute('aria-pressed', 'true');
  await press(page, inputs.button);

  await expectCard(page, sort);
  await at('sort');
  await expect(dialog(page).getByRole('combobox', { name: 'Which way' })).toHaveValue('desc');
  await press(page, sort.button);

  await expectCard(page, name);
  await at('name');
  await typeInto(page, dialog(page).getByRole('textbox', { name: 'Name', exact: true }), 'Items nearby');
  await press(page, name.button);
  await expect(dialog(page).getByRole('heading', { name: p.next, exact: true })).toBeVisible();
  await at('the read declared');
}

async function walkSet(page: Page, p: Planned, at: At): Promise<void> {
  const [which, returns, inputs] = p.cards as [Card, Card, Card];
  await openAt(page, 'b3-reads-set');
  await expectCard(page, which);
  await at('which people');
  await pick(page, labelOf(which, 'configured'));
  await press(page, which.button);

  await expectCard(page, returns);
  await at('what the set read returns');
  await pick(page, labelOf(returns, { dataTypeId: 'dt-item', list: true }));
  await press(page, returns.button);

  await expectCard(page, inputs);
  await at('inputs');
  await press(page, /^No more inputs/);
  await press(page, inputs.button);
  await expect(dialog(page).getByRole('heading', { name: p.next, exact: true })).toBeVisible();
  await at('the set read declared');
}

const none: At = async () => {};

atEachWidth((width) => {
  test('a read from the network, by keys: the document holds the read the driver holds', async ({ page }) => {
    const p = plan('b3-reads-network', NETWORK);
    await walkNetwork(page, p, none);
    const doc = (await pageSnapshot(page)).doc;
    expect(doc).toEqual(p.doc);
    expect(doc.reads).toEqual([
      {
        id: 'read1',
        name: 'Items nearby',
        description: 'what others nearby are adding',
        returns: { dataTypeId: 'dt-item', list: true },
        inputs: [{ name: 'shop', type: { dataTypeId: 'dt-item' } }],
        orderBy: { field: 'added', direction: 'desc' },
        from: 'network',
        answeredBy: { contract: 'declared' },
      },
    ]);
  });

  test('a read from the network shows on the map: its type in the network’s container, with the read’s line', async ({ page }) => {
    await walkNetwork(page, plan('b3-reads-network', NETWORK), none);
    // On a phone the diagram's panel is closed while the next card is open in another.
    const diagram = page.getByRole('region', { name: 'App diagram', includeHidden: true });
    const heading = diagram.getByRole('heading', { name: 'Gathered from the network', includeHidden: true });
    if (width < 1024) await expect(heading).toBeAttached();
    else await expect(heading).toBeVisible();
    await expect(diagram.getByRole('listitem', { includeHidden: true }).filter({ hasText: 'Grocery item' })).toContainText(
      'read by “what others nearby are adding” · from everyone on the network',
    );
  });

  test('a read of a set of people decided at setup, by keys: the document holds the set', async ({ page }) => {
    const p = plan('b3-reads-set', SET);
    await walkSet(page, p, none);
    const doc = (await pageSnapshot(page)).doc;
    expect(doc).toEqual(p.doc);
    expect(doc.reads).toEqual([{ id: 'read1', returns: { dataTypeId: 'dt-item', list: true }, from: { set: 'configured' } }]);
  });

  test('the axe scan reports nothing at each state of both reads', async ({ page }) => {
    test.setTimeout(90_000);
    const scanned: string[] = [];
    const at: At = async (state) => {
      await expectNoAxeFindings(page);
      scanned.push(state);
    };
    await walkNetwork(page, plan('b3-reads-network', NETWORK), at);
    await walkSet(page, plan('b3-reads-set', SET), at);
    expect(scanned).toHaveLength(11);
  });

  if (width === 360) {
    test('at 360px the page does not scroll sideways while declaring a read', async ({ page }) => {
      const at: At = async (state) => {
        const sizes = await page.evaluate(() => ({
          content: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth),
          visible: document.documentElement.clientWidth,
        }));
        expect(sizes.content, `no sideways scroll at ${state}`).toBeLessThanOrEqual(sizes.visible);
      };
      await walkNetwork(page, plan('b3-reads-network', NETWORK), at);
    });
  }
});
