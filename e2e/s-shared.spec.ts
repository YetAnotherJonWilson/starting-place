/**
 * The data question for a shared component (`notes/experiment-log.md` entry 37, in
 * appspec-design-deploy), by keys alone, from `s-shared-done` ("add an item" and "check an
 * item" sharing one checklist, Item, on Home; the finished card showing):
 *
 * - Delete the one data type and Resume: "add an item" is asked again and given a new type,
 *   which re-points the shared checklist; then "check an item" is asked all the same.
 * - Paused there, "check an item" has the focus: its note, below it, shows whole inside the
 *   Requirements column (on a phone, inside the screen).
 * - Generate's list: "go to it →" on "check an item" opens its card.
 *
 * Every word looked for comes from the engine, run in Node on the same state.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { incomplete, remove } from '../src/engine/door';
import { Engine, type EngineSnapshot } from '../src/engine/engine';
import { walkRun } from '../src/engine/walk-run';
import { finishedCard, type Card, type CardAnswer } from '../src/templates';
import { CARD_WORDS, GENERATE_WORDS, HEADER_WORDS } from '../src/templates/page-words';
import { LIST_WORDS } from '../src/templates/incomplete-words';
import { answerCard, dialog, expectCard, tabKey } from './support/cards';
import { atEachWidth, expectNoAxeFindings, openAt } from './support/helpers';
import { onPhone, openPanel } from './support/phone';

const STATE = JSON.parse(readFileSync(join(import.meta.dirname, 'states', 's-shared-done.state.json'), 'utf8')) as EngineSnapshot;
const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

interface Question {
  cards: Card[];
  answers: CardAnswer[];
}

/** "add an item" given a new type, item (name, checked), and the checklist's look again. */
const WALK: CardAnswer[][] = [
  [{ pick: { choice: 'new' } }],
  [{ several: true }],
  [{ name: 'item' }],
  [{ fieldName: 'name' }, { fieldType: 'text' }, { required: true }],
  [{ kind: 'manual' }],
  [{ fieldName: 'checked' }, { fieldType: 'yes-no' }, { required: true }],
  [{ done: true }],
  [{ pick: { choice: 'nothing-else' } }],
  [{ realization: { realization: 'componentType', componentType: 'checklist' } }, { labelField: 'name', checkedField: 'checked' }, { fit: 'fits' }],
];

const PLAN = (() => {
  const engine = Engine.load(copy(STATE));
  remove(engine, { kind: 'dataType', id: 'dt-item' });
  const questions: Question[] = WALK.map((answers) => {
    const q = engine.nextQuestion();
    if (q?.run === undefined) throw new Error(`${q?.templateId ?? 'no question'} has no cards`);
    const cards = answers.map((_, i) => {
      const step = q.run!(answers.slice(0, i));
      if (!('card' in step)) throw new Error(`${q.templateId} finished after ${i} cards`);
      return step.card;
    });
    engine.answer(walkRun(q.run, answers));
    return { cards, answers };
  });
  const next = engine.nextQuestion();
  if (next?.templateId !== 'T6' || next.target !== 'r2') throw new Error('s-shared-done: "check an item" is not asked next');
  const step = next.run!([]);
  if (!('card' in step)) throw new Error('T6 on r2: no card');
  const record = incomplete(engine).find((r) => r.item.kind === 'requirement' && r.item.id === 'r2');
  if (record === undefined) throw new Error('s-shared-done: no record for "check an item"');
  return { questions, r2: step.card, record, before: finishedCard(STATE.doc) };
})();

// ---------------------------------------------------------------------------
// Keys
// ---------------------------------------------------------------------------

async function tabUntil(page: Page, target: Locator): Promise<void> {
  await expect(target).toBeAttached();
  for (let presses = 0; presses < 200; presses++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press(tabKey());
  }
  throw new Error(`Tab never reached ${target.toString()}`);
}

async function activate(page: Page, target: Locator): Promise<void> {
  await tabUntil(page, target);
  await page.keyboard.press('Enter');
}

const header = (page: Page): Locator => page.locator('#page-header');
const typeForm = (page: Page): Locator => page.locator('.type-form');
const requirement = (page: Page, id: string): Locator => page.locator(`#requirements-list > li[data-id="${id}"]`);
const list = (page: Page): Locator => page.locator('dialog.incomplete-list');

/** Opens the app, closes the finished card, deletes its one data type, and Resumes. */
async function deleteAndResume(page: Page): Promise<void> {
  await openAt(page, 's-shared-done');
  await expect(dialog(page).getByRole('heading', { name: PLAN.before.heading, exact: true })).toBeVisible();
  await activate(page, dialog(page).getByRole('button', { name: PLAN.before.close, exact: true }));
  await expect(header(page)).toContainText(`${HEADER_WORDS.workflow} ${HEADER_WORDS.paused}`);
  await activate(page, page.locator('#data [data-type-id="dt-item"]'));
  await activate(page, typeForm(page).getByRole('button', { name: 'Delete' }));
  await expect(typeForm(page).getByRole('button', { name: 'Keep' })).toBeFocused();
  await page.keyboard.press(`Shift+${tabKey()}`);
  await page.keyboard.press('Enter');
  await expect(typeForm(page)).toBeHidden();
  await expectNoAxeFindings(page);
  await activate(page, header(page).getByRole('button', { name: HEADER_WORDS.resume }));
  await expect(header(page)).toContainText(`${HEADER_WORDS.workflow} ${HEADER_WORDS.dialog}`);
}

atEachWidth(() => {
  test('after "add an item" re-points the shared checklist, "check an item" is still asked, its note shows whole, and "go to it" opens its card', async ({ page }) => {
    await deleteAndResume(page);
    for (const q of PLAN.questions) {
      for (const [i, card] of q.cards.entries()) {
        await expectCard(page, card);
        await expectNoAxeFindings(page);
        await answerCard(page, card, q.answers[i]!);
      }
    }
    await expectCard(page, PLAN.r2);
    await expectNoAxeFindings(page);

    // Paused, "check an item" takes the focus, and its note shows whole.
    await activate(page, dialog(page).getByRole('button', { name: CARD_WORDS.pause, exact: true }));
    await expect(header(page)).toContainText(`${HEADER_WORDS.workflow} ${HEADER_WORDS.paused}`);
    await expect(dialog(page)).toHaveCount(0);
    await openPanel(page, 'Requirements');
    const r2 = requirement(page, 'r2');
    await tabUntil(page, r2);
    const tip = r2.locator(':scope > .mark-tip');
    await expect(tip).toBeVisible();
    await expect(tip).toContainText(PLAN.record.sentence);
    const shown = await tip.evaluate((el) => {
      const box = el.getBoundingClientRect();
      const column = el.closest('.section-body')!.getBoundingClientRect();
      return { box: box.toJSON() as DOMRect, column: column.toJSON() as DOMRect, screen: { bottom: innerHeight, right: innerWidth } };
    });
    const frame = onPhone(page) ? { top: 0, left: 0, ...shown.screen } : shown.column;
    expect(shown.box.height).toBeGreaterThan(0);
    expect(shown.box.top).toBeGreaterThanOrEqual(frame.top);
    expect(shown.box.bottom).toBeLessThanOrEqual(frame.bottom);
    expect(shown.box.left).toBeGreaterThanOrEqual(frame.left);
    expect(shown.box.right).toBeLessThanOrEqual(frame.right);
    await expectNoAxeFindings(page);

    // Generate's list: "go to it →" on "check an item" opens its card.
    await activate(page, page.locator('#generate').getByRole('button', { name: GENERATE_WORDS.button }));
    await expect(list(page)).toBeVisible();
    const item = list(page).getByRole('listitem').filter({ hasText: PLAN.record.sentence }).filter({ hasText: PLAN.record.name });
    await expect(item).toHaveCount(1);
    await expectNoAxeFindings(page);
    await activate(page, item.getByRole('button', { name: LIST_WORDS.goTo }));
    await expect(list(page)).toBeHidden();
    await expectCard(page, PLAN.r2);
    await expect(header(page)).toContainText(`${HEADER_WORDS.workflow} ${HEADER_WORDS.dialog}`);
    await expectNoAxeFindings(page);
  });
});
