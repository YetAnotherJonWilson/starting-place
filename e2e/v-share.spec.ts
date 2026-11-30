/**
 * T15's shared question (the user's ruling, `notes/experiment-log.md` entry 28 in
 * appspec-design), from a saved state where "add an item" and "check an item" both write
 * Item and intake is closed (`e2e/states/v-share-at-grouping`):
 *
 * - the card asks once whether they share one component, One each listed first;
 * - One component for both: one tile, T12 for it, a checklist chosen with its two fields,
 *   and the document is the one the driver holds;
 * - One each: the first requirement's component alone, and T12 for it.
 *
 * Every word comes from the engine, read in Node from a `DriverSession` resumed from the same
 * saved state. Keys only.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { DriverSession } from '../src/driver/driver';
import type { EngineSnapshot } from '../src/engine/engine';
import type { Card, CardAnswer } from '../src/templates';
import { answerCard, dialog, expectCard } from './support/cards';
import { atEachWidth, expectNoAxeFindings, openAt, withoutPlaceholder } from './support/helpers';

const STATE = 'v-share-at-grouping';

const kind = (componentType: string): CardAnswer => ({ realization: { realization: 'componentType', componentType } });

const ONE: CardAnswer[][] = [[{ share: 'one' }], [kind('checklist'), { labelField: 'name', checkedField: 'done' }, { fit: 'fits' }]];
const EACH: CardAnswer[][] = [[{ share: 'each' }]];

interface Planned {
  cards: Card[][];
  doc: EngineSnapshot['doc'];
  /** The card open after the walk. */
  end: Card;
}

function plan(walk: CardAnswer[][]): Planned {
  const snapshot = JSON.parse(readFileSync(join(import.meta.dirname, 'states', `${STATE}.state.json`), 'utf8')) as EngineSnapshot;
  const driver = DriverSession.load({ status: 'active', snapshot, transcript: [] });
  const cards = walk.map((given) => {
    const q = driver.question()!;
    const shown = given.map((_, i) => {
      const step = q.run!(given.slice(0, i));
      if (!('card' in step)) throw new Error(`${q.templateId} finished early`);
      return step.card;
    });
    expect(driver.answerCards(given)).toEqual({ accepted: true });
    return shown;
  });
  const end = driver.question()?.run?.([]);
  if (end === undefined || !('card' in end)) throw new Error('the walk does not end at a card');
  return { cards, doc: driver.state().snapshot.doc, end: end.card };
}

async function pageSnapshot(page: Page): Promise<EngineSnapshot> {
  const snapshot = await page.evaluate(async () => {
    const entry: string = '/src/ui/main.ts';
    const mod = await import(/* @vite-ignore */ entry);
    return JSON.parse(JSON.stringify(mod.snapshot())) as EngineSnapshot;
  });
  return { ...snapshot, doc: withoutPlaceholder(snapshot.doc) };
}

async function walk(page: Page, p: Planned, walkAnswers: CardAnswer[][]): Promise<void> {
  for (const [q, given] of walkAnswers.entries()) {
    for (const [i, answer] of given.entries()) {
      const card = p.cards[q]![i]!;
      await expectCard(page, card);
      await expectNoAxeFindings(page);
      await answerCard(page, card, answer);
    }
  }
  await expectCard(page, p.end);
  await expectNoAxeFindings(page);
}

atEachWidth(() => {
  test('the shared question: its words, One each first', async ({ page }) => {
    const p = plan(ONE);
    const share = p.cards[0]![0]!;
    await openAt(page, STATE);
    await expectCard(page, share);
    await expect(dialog(page)).toContainText(share.explanation!);
    const radios = dialog(page).getByRole('radio');
    await expect(radios).toHaveCount(2);
    await expect(radios.nth(0)).toHaveAccessibleName(/^\s*One each/);
    await expect(radios.nth(1)).toHaveAccessibleName(/^\s*One component for both/);
    await expectNoAxeFindings(page);
  });

  test('One component for both: one tile, realized as a checklist; the document is the driver’s', async ({ page }) => {
    const p = plan(ONE);
    await openAt(page, STATE);
    await walk(page, p, ONE);
    const tiles = page.getByRole('list', { name: 'Components' }).getByRole('listitem');
    await expect(tiles).toHaveCount(1);
    await expect(tiles.nth(0)).toContainText('Item');
    await expect(tiles.nth(0)).toHaveAttribute('data-kind', 'checklist');
    const doc = (await pageSnapshot(page)).doc;
    expect(doc).toEqual(p.doc);
    expect(doc.components[0]).toMatchObject({ componentType: 'checklist', bindings: { requirementIds: ['r1', 'r2'] } });
  });

  test('One each: the first requirement’s component alone, and its look asked next', async ({ page }) => {
    const p = plan(EACH);
    await openAt(page, STATE);
    await walk(page, p, EACH);
    await expect(dialog(page).getByRole('heading', { name: 'How should “Add an item” be shown?', exact: true })).toBeVisible();
    await expect(page.getByRole('list', { name: 'Components' }).getByRole('listitem')).toHaveCount(1);
    expect((await pageSnapshot(page)).doc).toEqual(p.doc);
  });
});
