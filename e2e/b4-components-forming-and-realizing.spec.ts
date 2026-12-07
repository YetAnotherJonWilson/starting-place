/**
 * The questions that make components (task b4-components), from a saved state where a data
 * type exists, a write and a read are attached to it, and intake is closed
 * (`e2e/states/b4-components-at-grouping`):
 *
 * - T15 asks whether the write and the read, both on Grocery item, share one component;
 *   One each forms the first answer's component (the write);
 * - T12, scenario B's wide card: the filter, the fourteen built-in kinds as tiles; Form, then the
 *   fit confirm;
 * - T15 again, silent, for the read, then T12: List, then the fit confirm;
 * - T11: selecting an item opens a page, named on a second card;
 * - the walk ends at T20's card (pages, another task's), left open.
 *
 * The Components column then shows a tile per component with its picture, and the arrows run
 * between the data type's card in the Data region and each component; the arrows find the
 * data type's card by its `data-type-id`.
 *
 * Every word a test looks for comes from the engine, read in Node from a `DriverSession`
 * resumed from the same saved state. Keys only: Tab (Alt+Tab in WebKit), the arrow keys and
 * Space in a list of choices, typing, Enter on a button.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { DriverSession } from '../src/driver/driver';
import type { EngineSnapshot } from '../src/engine/engine';
import type { Card, CardAnswer, ChoiceOption } from '../src/templates';
import { atEachWidth, expectNoAxeFindings, openAt, withoutPlaceholder } from './support/helpers';

const STATE = 'b4-components-at-grouping';

const kind = (componentType: string): CardAnswer => ({ realization: { realization: 'componentType', componentType } });

/** The card answers of the walk, question by question; an empty list is a silent question. */
const WALK: CardAnswer[][] = [
  [{ share: 'each' }],
  [kind('form'), { fit: 'fits' }],
  [],
  [kind('list'), { fit: 'fits' }],
  [{ open: true }, { detailViewName: 'Grocery item details' }],
];

interface Planned {
  cards: Card[][];
  doc: EngineSnapshot['doc'];
  last: string;
  /** The card the walk ends at: T20's first. */
  end: Card;
}

function plan(): Planned {
  const snapshot = JSON.parse(readFileSync(join(import.meta.dirname, 'states', `${STATE}.state.json`), 'utf8')) as EngineSnapshot;
  const driver = DriverSession.load({ status: 'active', snapshot, transcript: [] });
  const cards: Card[][] = [];
  for (const given of WALK) {
    const q = driver.question();
    if (q?.run === undefined) throw new Error(`no run for ${q?.templateId}`);
    const shown: Card[] = [];
    for (let i = 0; i < given.length; i++) {
      const step = q.run(given.slice(0, i));
      if (!('card' in step)) throw new Error(`${q.templateId} finished early`);
      shown.push(step.card);
    }
    if (given.length === 0 && !('done' in q.run([]))) throw new Error(`${q.templateId} is not silent`);
    cards.push(shown);
    expect(driver.answerCards(given)).toEqual({ accepted: true });
  }
  const end = driver.question()?.run?.([]);
  if (end === undefined || !('card' in end)) throw new Error('the walk does not end at a card');
  return { cards, doc: driver.state().snapshot.doc, last: driver.question()?.templateId ?? 'none', end: end.card };
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const dialog = (page: Page): Locator => page.getByRole('dialog');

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

/** Picks a choice (a row or a tile) by keys: Tab to the list, then the arrow keys to it. */
async function pick(page: Page, label: string): Promise<void> {
  const card = dialog(page);
  const target = card.getByRole('radio', { name: new RegExp(`^\\s*${escapeRegExp(label)}`) });
  await expect(target).toHaveCount(1);
  await tabTo(page, card.locator('input[type="radio"]:not([disabled])').first());
  for (let presses = 0; presses < 16; presses++) {
    if (await target.evaluate((el) => el === document.activeElement)) break;
    await page.keyboard.press('ArrowDown');
  }
  if (!(await target.isChecked())) await page.keyboard.press('Space');
  await expect(target).toBeChecked();
}

async function press(page: Page, name: string): Promise<void> {
  await tabTo(page, dialog(page).getByRole('button', { name, exact: true }));
  await page.keyboard.press('Enter');
}

/** The label of the row or tile whose value is `value`. */
function labelOf(card: Card, value: unknown): string {
  const options: ChoiceOption[] = card.controls.flatMap((c) =>
    c.kind === 'choice' ? c.sections.flatMap((s) => s.options) : c.kind === 'tiles' ? [...c.tiles, ...c.after.flatMap((s) => s.options)] : [],
  );
  const found = options.find((o) => JSON.stringify(o.value) === JSON.stringify(value));
  if (found === undefined) throw new Error(`no row with ${JSON.stringify(value)} on ${card.step}`);
  return found.label;
}

async function expectCard(page: Page, card: Card): Promise<void> {
  await expect(dialog(page).getByRole('heading', { name: card.prompt, exact: true })).toBeVisible();
  await expect(dialog(page)).toContainText(card.title);
  if (card.counter !== undefined) await expect(dialog(page)).toContainText(card.counter);
}

type At = (state: string) => Promise<void>;

async function walk(page: Page, p: Planned, at: At = async () => {}): Promise<void> {
  await openAt(page, STATE);
  const [[share], [formKinds, formConfirm], , [listKinds, listConfirm], [selects, pageName]] = p.cards as [
    [Card], [Card, Card], unknown, [Card, Card], [Card, Card],
  ];

  // T15 asks once whether the two share a component; One each.
  await expectCard(page, share);
  await at('the shared question');
  await pick(page, labelOf(share, 'each'));
  await press(page, share.button);

  // The card open is T12's, beside the new tile.
  await expectCard(page, formKinds);
  await expect(dialog(page).getByRole('radio')).toHaveCount(16);
  await at('the realization card');
  const filter = dialog(page).getByRole('searchbox');
  await tabTo(page, filter);
  await page.keyboard.type('tick');
  await expect(dialog(page).locator('.option.tile:visible')).toHaveCount(1);
  await expect(dialog(page).locator('.option.tile:visible')).toContainText(labelOf(formKinds, kind('checklist').realization));
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('Backspace');
  await expect(dialog(page).locator('.option.tile:visible')).toHaveCount(14);
  await pick(page, labelOf(formKinds, kind('form').realization));
  await press(page, formKinds.button);
  await expectCard(page, formConfirm);
  await pick(page, labelOf(formConfirm, 'fits'));
  await press(page, formConfirm.button);

  // T15 was silent again: the read's T12.
  await expectCard(page, listKinds);
  await pick(page, labelOf(listKinds, kind('list').realization));
  await press(page, listKinds.button);

  await expectCard(page, listConfirm);
  await at('the fit confirm');
  await pick(page, labelOf(listConfirm, 'fits'));
  await press(page, listConfirm.button);

  await expectCard(page, selects);
  await at('what selecting an item opens');
  await pick(page, labelOf(selects, true));
  await press(page, selects.button);

  await expectCard(page, pageName);
  const line = dialog(page).getByRole('textbox');
  await expect(line).toHaveValue('Grocery item details');
  await at('naming the page');
  await press(page, pageName.button);

  // The walk ends at T20's card, left open.
  await expectCard(page, p.end);
  await at('the end');
}

async function pageSnapshot(page: Page): Promise<EngineSnapshot> {
  const snapshot = await page.evaluate(async () => {
    const entry: string = '/src/ui/main.ts';
    const mod = await import(/* @vite-ignore */ entry);
    return JSON.parse(JSON.stringify(mod.snapshot())) as EngineSnapshot;
  });
  return { ...snapshot, doc: withoutPlaceholder(snapshot.doc) };
}

atEachWidth(() => {
  test('T15 one each, T12 to a list and a form, T11: the document is the one the driver holds', async ({ page }) => {
    const p = plan();
    expect(p.last).toBe('T20');
    await walk(page, p);
    expect((await pageSnapshot(page)).doc).toEqual(p.doc);
  });

  test('the Components column shows a tile per component with its picture, and the arrows run to and from the data type', async ({ page }) => {
    const p = plan();
    await walk(page, p);
    // The form, the list, the detail on the page it opens (made with no card of its own).
    const tiles = page.getByRole('list', { name: 'Components' }).getByRole('listitem');
    await expect(tiles).toHaveCount(3);
    for (const [i, c] of p.doc.components.entries()) await expect(tiles.nth(i)).toContainText(c.name);
    await expect(tiles.nth(0)).toHaveAttribute('data-kind', 'form');
    await expect(tiles.nth(1)).toHaveAttribute('data-kind', 'list');
    await expect(tiles.nth(2)).toHaveAttribute('data-kind', 'detail');
    await expect(tiles.nth(1).locator('.pic.p-list .li')).toHaveCount(4);
    await expect(tiles.nth(0).locator('.pic.p-form .in')).toHaveCount(2);
    // What the arrows say, in words, for a screen reader.
    await expect(tiles.nth(1)).toContainText('lists Grocery item');
    await expect(tiles.nth(0)).toContainText('writes Grocery item');

    // The Data region's card of the type, which the arrows find by its `data-type-id`.
    await expect(page.locator('#data [data-type-id="dt-item"]')).toContainText('Grocery item');
    const arrows = page.locator('svg.map-arrows g.map-arrow');
    await expect(arrows).toHaveCount(3);
    await expect(arrows.nth(0)).toHaveAttribute('data-way', 'write');
    await expect(arrows.nth(0)).toContainText('write');
    await expect(arrows.nth(1)).toHaveAttribute('data-way', 'read');
    await expect(arrows.nth(1)).toContainText('list');
    await expect(arrows.nth(2)).toHaveAttribute('data-way', 'read');
    await expect(arrows.nth(2)).toContainText('get');
    await expectNoAxeFindings(page);
  });

  test('the axe scan reports nothing at each state of the walk', async ({ page }) => {
    test.setTimeout(60_000);
    const scanned: string[] = [];
    await walk(page, plan(), async (state) => {
      await expectNoAxeFindings(page);
      scanned.push(state);
    });
    expect(scanned).toHaveLength(6);
  });
});
