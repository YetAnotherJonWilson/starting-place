/**
 * A new data type, made card by card and drawn on the map (`builder/ui-spec.md` § 1 items 4,
 * 14 and 15, in appspec-design; scenario E of `mockups/ui-09-question-cards.html`, the Data
 * part of `mockups/ui-04-layout-d.html`).
 *
 * - From a saved state just before T7: several, the name, a text field, a field of a fixed
 *   set of values with its values, a reference to another of its own kind, where records
 *   come from, and No more fields. The type slides into "App user’s repo (PDS)" with its
 *   line and its fields; a name the wizard keeps is refused under the box.
 * - From a saved state at T14 (the type is read from everyone): the warning line shows,
 *   Yes discloses what it means, and once answered the warning goes and the id field shows.
 *
 * Every word a test looks for comes from the engine, read in Node from a `DriverSession`
 * on the same saved state. Keys: Tab (Alt+Tab in WebKit), the arrow keys in a list, typing,
 * Enter on a button.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { DriverSession } from '../src/driver/driver';
import type { EngineSnapshot } from '../src/engine/engine';
import type { Card, CardAnswer, ChoiceControl, LineControl } from '../src/templates';
import { atEachWidth, expectNoAxeFindings, openAt, withoutPlaceholder } from './support/helpers';

function stateOf(name: string): EngineSnapshot {
  return JSON.parse(readFileSync(join(import.meta.dirname, 'states', `${name}.state.json`), 'utf8')) as EngineSnapshot;
}

/** The card answers of the walk from just before T7, question by question. */
const MAKE_ITEM: CardAnswer[][] = [
  [{ several: true }],
  [{ name: 'Grocery item' }],
  [{ fieldName: 'name' }, { fieldType: 'text' }, { required: true }],
  [{ kind: 'manual' }],
  [{ fieldName: 'status' }, { fieldType: 'enum' }, { required: false }],
  [{ values: [{ entry: 'value', value: 'to buy' }, { entry: 'value', value: 'bought' }] }],
  [{ fieldName: 'goes with' }, { fieldType: 'reference' }, { refTarget: 'dt1' }, { required: false }],
  [{ done: true }],
];

interface Planned {
  cards: Card[][];
  doc: EngineSnapshot['doc'];
  /** The first card of the question after the walk. */
  after: Card;
}

/** Each card the walk meets from a saved state, and the document at its end, from the headless driver. */
function plan(state: string, answers: CardAnswer[][]): Planned {
  const driver = DriverSession.load({ status: 'active', snapshot: stateOf(state), transcript: [] });
  const cards: Card[][] = [];
  for (const given of answers) {
    const q = driver.question();
    if (q?.run === undefined) throw new Error(`no run for ${q?.templateId}`);
    const shown: Card[] = [];
    for (let i = 0; i < given.length; i++) {
      const step = q.run(given.slice(0, i));
      if (!('card' in step)) throw new Error(`${q.templateId} finished early`);
      shown.push(step.card);
    }
    cards.push(shown);
    expect(driver.answerCards(given)).toEqual({ accepted: true });
  }
  const next = driver.question()?.run?.([]);
  if (next === undefined || !('card' in next)) throw new Error('no card after the walk');
  return { cards, doc: driver.state().snapshot.doc, after: next.card };
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const dialog = (page: Page): Locator => page.getByRole('dialog');
// Found also while the diagram's panel is closed on a phone (`src/ui/phone.ts`).
const ownRepo = (page: Page): Locator => page.getByRole('list', { name: 'App user’s repo (PDS)', includeHidden: true });
const tabKey = (): string => (test.info().project.name === 'webkit' ? 'Alt+Tab' : 'Tab');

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
  const radios = card.locator('input[type="radio"]:not([disabled])');
  const stop = await radios.evaluateAll((els) => Math.max(0, (els as HTMLInputElement[]).findIndex((el) => el.checked)));
  await tabTo(page, radios.nth(stop));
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

async function type(page: Page, box: Locator, words: string): Promise<void> {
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

type At = (state: string) => Promise<void>;

/** One field through the name, kind, (which type) and required cards. */
async function addField(page: Page, cards: Card[], given: CardAnswer[]): Promise<void> {
  const [name, kind, ...rest] = cards as [Card, Card, ...Card[]];
  await expectCard(page, name);
  await type(page, dialog(page).getByRole('textbox', { name: 'Field name', exact: true }), String(given[0]!.fieldName));
  await press(page, name.button);
  await expectCard(page, kind);
  await pick(page, labelOf(kind, given[1]!.fieldType));
  await press(page, kind.button);
  for (const [i, card] of rest.entries()) {
    await expectCard(page, card);
    const answer = given[i + 2]!;
    await pick(page, labelOf(card, Object.values(answer)[0]));
    await press(page, card.button);
  }
}

async function walk(page: Page, p: Planned, at: At = async () => {}): Promise<void> {
  await openAt(page, 'b1-data-before-t7');
  const [[several], [name], text, [whereFrom], status, [values], goesWith, [noMore]] = p.cards as [
    [Card], [Card], Card[], [Card], Card[], [Card], Card[], [Card],
  ];
  await expectCard(page, several);
  await at('several or one');
  await pick(page, labelOf(several, true));
  await press(page, several.button);

  await expectCard(page, name);
  await at('the name');
  await type(page, dialog(page).getByRole('textbox', { name: 'Name', exact: true }), 'Grocery item');
  await press(page, name.button);

  // The type slides into the user's repo, with only the created date the wizard adds.
  const item = ownRepo(page).getByRole('listitem', { includeHidden: true });
  await expect(item).toHaveCount(1);
  await expect(item).toContainText('Grocery item');
  await expect(item).toContainText('record · 1 field');
  await expect(item).toContainText('createdAt');

  // A name the wizard keeps is refused under the box, and Next waits.
  await expectCard(page, text[0]!);
  await at('the first field name');
  const fieldName = dialog(page).getByRole('textbox', { name: 'Field name', exact: true });
  await type(page, fieldName, 'id');
  const refusal = (text[0]!.controls[0] as LineControl).refuse!('id')!;
  await expect(dialog(page).getByText(refusal, { exact: true })).toBeVisible();
  await expect(dialog(page).getByRole('button', { name: text[0]!.button, exact: true })).toBeDisabled();
  await at('a name the wizard keeps');
  await addField(page, text, MAKE_ITEM[2]!);

  await expectCard(page, whereFrom);
  await at('where records come from');
  await pick(page, labelOf(whereFrom, 'manual'));
  await press(page, whereFrom.button);
  await expect(item).toContainText('record · 2 fields');

  await addField(page, status, MAKE_ITEM[4]!);
  await expectCard(page, values);
  const valueRow = dialog(page).getByRole('group', { name: 'Add a value' });
  for (const v of ['to buy', 'bought']) {
    await type(page, valueRow.getByRole('textbox', { name: 'A value' }), v);
    await tabTo(page, valueRow.getByRole('button', { name: 'Add', exact: true }));
    await page.keyboard.press('Enter');
  }
  await expect(dialog(page).getByRole('list', { name: 'Values so far' }).getByRole('listitem')).toHaveCount(2);
  await at('the values');
  await press(page, /^No more values/);
  await press(page, values.button);

  await addField(page, goesWith.slice(0, 2), MAKE_ITEM[6]!.slice(0, 2));
  const [, , which, required] = goesWith as [Card, Card, Card, Card];
  await expectCard(page, which);
  await at('which type');
  await expect(dialog(page)).toContainText('another one of these');
  await pick(page, labelOf(which, 'dt1'));
  await press(page, which.button);
  await expectCard(page, required);
  await pick(page, labelOf(required, false));
  await press(page, required.button);

  await expectCard(page, noMore);
  await press(page, /^No more fields/);
  await press(page, noMore.button);

  await expectCard(page, p.after);
  await at('the type on the map');
}

atEachWidth((width) => {
  test('a new data type, card by card, lands in the user’s repo with its line and fields', async ({ page }) => {
    const p = plan('b1-data-before-t7', MAKE_ITEM);
    await walk(page, p);
    const item = ownRepo(page).getByRole('listitem', { includeHidden: true });
    await expect(item).toContainText('record · 4 fields');
    await expect(item).toContainText('createdAt, name, status, goes with');
    const doc = await page.evaluate(async () => {
      const entry: string = '/src/ui/main.ts';
      const mod = await import(/* @vite-ignore */ entry);
      return JSON.parse(JSON.stringify(mod.snapshot().doc)) as EngineSnapshot['doc'];
    });
    expect(withoutPlaceholder(doc)).toEqual(p.doc);
  });

  test('the axe scan reports nothing at each state of the walk', async ({ page }) => {
    test.setTimeout(90_000);
    const scanned: string[] = [];
    await walk(page, plan('b1-data-before-t7', MAKE_ITEM), async (state) => {
      await expectNoAxeFindings(page);
      scanned.push(state);
    });
    expect(scanned).toHaveLength(8);
  });

  test('working together: the warning line shows, Yes discloses what it means, and the answer clears it', async ({ page }) => {
    const p = plan('b1-data-at-t14', []);
    await openAt(page, 'b1-data-at-t14');
    const item = ownRepo(page).getByRole('listitem', { includeHidden: true });
    await expect(item).toContainText('working together: not chosen yet');
    await expectCard(page, p.after);
    await expectNoAxeFindings(page);
    const yes = labelOf(p.after, true);
    await pick(page, yes);
    const disclosure = (p.after.controls[0] as ChoiceControl).sections[0]!.options[0]!.disclosure!;
    await expect(dialog(page).getByText(disclosure, { exact: true })).toBeVisible();
    await expectNoAxeFindings(page);
    if (width === 1440) {
      const cardBox = (await dialog(page).boundingBox())!;
      const itemBox = (await item.boundingBox())!;
      expect(cardBox.x).toBeGreaterThanOrEqual(itemBox.x + itemBox.width);
    }
    await press(page, p.after.button);
    await expect(item).not.toContainText('working together');
    await expect(item).toContainText('name, id');
  });

  if (width === 360) {
    test('at 360px the page does not scroll sideways at any state of the walk', async ({ page }) => {
      await walk(page, plan('b1-data-before-t7', MAKE_ITEM), async (state) => {
        const sizes = await page.evaluate(() => ({
          content: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth),
          visible: document.documentElement.clientWidth,
        }));
        expect(sizes.content, `no sideways scroll at ${state}`).toBeLessThanOrEqual(sizes.visible);
      });
    });
  }
});
