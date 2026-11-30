/**
 * A deleted data type's question comes back (`notes/experiment-log.md` entry 36, in
 * appspec-design-deploy), by keys alone, from `q-grocery-done` (the grocery list walked to the
 * end, its finished card showing):
 *
 * - Close the finished card, delete the one data type from its form, and Resume: the dialog
 *   asks again what saved information "add an item to my list" involves. Answered with
 *   something new, the new type's questions follow, then the form's look, then the same
 *   question for "what is on my list", which offers the new type, then the list's and the
 *   detail's look, and the finished card again. Never the Before generating card.
 * - After the deletion, Generate's list: "go to it →" on a component left without its data
 *   type opens the card that asks its requirement's data, not the map.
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
import { GENERATE_WORDS, HEADER_WORDS } from '../src/templates/page-words';
import { LIST_WORDS } from '../src/templates/incomplete-words';
import { answerCard, dialog, expectCard, tabKey } from './support/cards';
import { atEachWidth, expectNoAxeFindings, openAt } from './support/helpers';

const STATE = JSON.parse(readFileSync(join(import.meta.dirname, 'states', 'q-grocery-done.state.json'), 'utf8')) as EngineSnapshot;
const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** The engine in Node as the page leaves it after the deletion. */
function afterDelete(): Engine {
  const engine = Engine.load(copy(STATE));
  remove(engine, { kind: 'dataType', id: 'dt1' });
  return engine;
}

interface Question {
  templateId: string;
  cards: Card[];
  answers: CardAnswer[];
}

/** Answers the engine's questions in order, as the page will, keeping each card shown. */
function advance(engine: Engine, walk: CardAnswer[][]): Question[] {
  return walk.map((answers) => {
    const q = engine.nextQuestion();
    if (q?.run === undefined) throw new Error(`${q?.templateId ?? 'no question'} has no cards`);
    const cards = answers.map((_, i) => {
      const step = q.run!(answers.slice(0, i));
      if (!('card' in step)) throw new Error(`${q.templateId} finished after ${i} cards`);
      return step.card;
    });
    engine.answer(walkRun(q.run, answers));
    return { templateId: q.templateId, cards, answers };
  });
}

/** The new type's id: the deleted one's is never made again. */
const MADE = 'dt2';
const WALK: CardAnswer[][] = [
  [{ pick: { choice: 'new' } }],
  [{ several: true }],
  [{ name: 'Shopping item' }],
  [{ fieldName: 'title' }, { fieldType: 'text' }, { required: true }],
  [{ kind: 'manual' }],
  [{ done: true }],
  [{ pick: { choice: 'nothing-else' } }],
  [{ realization: { realization: 'componentType', componentType: 'form' } }, { fit: 'fits' }],
  [{ pick: { choice: 'existing', dataTypeId: MADE } }],
  [{ pick: { choice: 'nothing-else' } }, { from: 'self' }],
  [{ realization: { realization: 'componentType', componentType: 'list' } }, { fit: 'fits' }],
  [{ realization: { realization: 'componentType', componentType: 'detail' } }, { fit: 'fits' }],
];
const PLAN = (() => {
  const engine = afterDelete();
  const questions = advance(engine, WALK);
  if (engine.nextQuestion() !== undefined || incomplete(engine).length > 0) throw new Error('q-grocery-done: the walk does not finish');
  if (!engine.doc.dataTypes!.some((t) => t.id === MADE)) throw new Error(`q-grocery-done: the new type is not ${MADE}`);
  return { questions, finished: finishedCard(engine.doc), before: finishedCard(STATE.doc) };
})();

/** The card "go to it →" on the detail component opens: its requirement's data question. */
const GO_TO = (() => {
  const engine = afterDelete();
  const record = incomplete(engine).find((r) => r.item.kind === 'component' && r.item.id === 'c3')!;
  engine.askFirst('T6', 'r2');
  const step = engine.nextQuestion()!.run!([]);
  if (!('card' in step)) throw new Error('T6 on r2: no card');
  return { record, card: step.card };
})();

// ---------------------------------------------------------------------------
// Keys
// ---------------------------------------------------------------------------

async function tabUntil(page: Page, target: Locator, back = false): Promise<void> {
  await expect(target).toBeAttached();
  for (let presses = 0; presses < 200; presses++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press(back ? `Shift+${tabKey()}` : tabKey());
  }
  throw new Error(`Tab never reached ${target.toString()}`);
}

async function activate(page: Page, target: Locator): Promise<void> {
  await tabUntil(page, target);
  await page.keyboard.press('Enter');
}

const header = (page: Page): Locator => page.locator('#page-header');
const typeCard = (page: Page, id: string): Locator => page.locator(`#data [data-type-id="${id}"]`);
const typeForm = (page: Page): Locator => page.locator('.type-form');
const generateButton = (page: Page): Locator => page.locator('#generate').getByRole('button', { name: GENERATE_WORDS.button });
/** Found by its class: by name, Playwright's Firefox crashes at a later axe scan (`g-incomplete-and-text.spec.ts`). */
const list = (page: Page): Locator => page.locator('dialog.incomplete-list');

/** Opens the finished grocery list, closes the finished card, and deletes its one data type from its form. */
async function deleteTheType(page: Page): Promise<void> {
  await openAt(page, 'q-grocery-done');
  await expect(dialog(page).getByRole('heading', { name: PLAN.before.heading, exact: true })).toBeVisible();
  await activate(page, dialog(page).getByRole('button', { name: PLAN.before.close, exact: true }));
  await expect(header(page)).toContainText(`${HEADER_WORDS.workflow} ${HEADER_WORDS.paused}`);
  await activate(page, typeCard(page, 'dt1'));
  const form = typeForm(page);
  await activate(page, form.getByRole('button', { name: 'Delete' }));
  await expect(form.getByRole('group', { name: 'Delete this data type, “Grocery item”?' })).toBeVisible();
  await expect(form.getByRole('button', { name: 'Keep' })).toBeFocused();
  await expectNoAxeFindings(page);
  await page.keyboard.press(`Shift+${tabKey()}`);
  await page.keyboard.press('Enter');
  await expect(form).toBeHidden();
  await expect(typeCard(page, 'dt1')).toHaveCount(0);
  await expect(header(page)).toContainText(`${HEADER_WORDS.workflow} ${HEADER_WORDS.paused}`);
  await expectNoAxeFindings(page);
}

atEachWidth(() => {
  test('deleting the one data type, Resume asks its question again, and the dialog goes on to the finish', async ({ page }) => {
    await deleteTheType(page);
    await activate(page, header(page).getByRole('button', { name: HEADER_WORDS.resume }));
    await expect(header(page)).toContainText(`${HEADER_WORDS.workflow} ${HEADER_WORDS.dialog}`);
    for (const q of PLAN.questions) {
      for (const [i, card] of q.cards.entries()) {
        await expectCard(page, card);
        await expect(list(page)).toBeHidden();
        await expectNoAxeFindings(page);
        await answerCard(page, card, q.answers[i]!);
      }
    }
    await expect(dialog(page).getByRole('heading', { name: PLAN.finished.heading, exact: true })).toBeVisible();
    await expectNoAxeFindings(page);
  });

  test('after the deletion, "go to it" on a component left without data opens its requirement’s card', async ({ page }) => {
    await deleteTheType(page);
    await activate(page, generateButton(page));
    await expect(list(page)).toBeVisible();
    const item = list(page).getByRole('listitem').filter({ hasText: GO_TO.record.sentence }).filter({ hasText: GO_TO.record.name });
    await expect(item).toHaveCount(1);
    await expectNoAxeFindings(page);
    await activate(page, item.getByRole('button', { name: LIST_WORDS.goTo }));
    await expect(list(page)).toBeHidden();
    await expectCard(page, GO_TO.card);
    await expect(header(page)).toContainText(`${HEADER_WORDS.workflow} ${HEADER_WORDS.dialog}`);
    await expectNoAxeFindings(page);
  });
});
