/**
 * Whole-app walks across stage 2's pieces, by keys alone, with an axe scan at each state:
 *
 * - (a) a grocery list started in the dialog from an empty page, paused partway; a
 *   requirement reworded and the second answer's requirement deleted on the map; resumed and
 *   finished to the finished card;
 * - (b) from the finished grocery list (`g-finished`), its data type deleted; the incomplete
 *   list; the two requirements' data questions skipped; the generation gate's cards (T19)
 *   remove one component and send the other to the manual workflow, where it is deleted and a
 *   data type is added by hand for each requirement; the dialog finishes the rest, and
 *   Generate is enabled;
 * - (c) a finished app (`e-grocery-done`) exported, then opened again from the ☰ menu: the
 *   finished card, nothing incomplete;
 * - (d) Edit as text renames the data type, and the map shows the new name;
 * - (e) Back across several answers and a skipped question (`c-at-t7`).
 *
 * Each card is the one the engine's run gives, read in Node from an engine given the same
 * answers and the same changes through the engine's door, and the page's document at the end
 * of a walk is that engine's.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { DriverSession } from '../src/driver/driver';
import { handIn, incomplete, remove } from '../src/engine/door';
import { Engine, type EngineSnapshot } from '../src/engine/engine';
import { walkRun } from '../src/engine/walk-run';
import { catalogById, finishedCard, type Card, type CardAnswer, type WorkingAppSpec } from '../src/templates';
import { FILE_WORDS } from '../src/templates/file-words';
import { LIST_WORDS, MARK_WORDS, TEXT_WORDS } from '../src/templates/incomplete-words';
import { CARD_WORDS, GENERATE_WORDS, HEADER_WORDS } from '../src/templates/page-words';
import { answerCard, dialog, expectCard, tabKey } from './support/cards';
import { atEachWidth, expectNoAxeFindings, openAt, withoutPlaceholder } from './support/helpers';
import { openPanel } from './support/phone';

const stateOf = (name: string): EngineSnapshot =>
  JSON.parse(readFileSync(join(import.meta.dirname, 'states', `${name}.state.json`), 'utf8')) as EngineSnapshot;
const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

// ---------------------------------------------------------------------------
// The plan, in Node
// ---------------------------------------------------------------------------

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

/** A data type added by hand, as the page's side run writes it: T8's name, then one field. */
function addTypeByHand(engine: Engine, requirementId: string, name: string, field: string): string {
  const trial = Engine.load(engine.save());
  trial.session.draftDataType = { forRequirementId: requirementId };
  catalogById.get('T8')!.mutate(trial.doc, trial.session, { name } as never, requirementId);
  const id = trial.doc.dataTypes!.at(-1)!.id;
  catalogById.get('T9')!.mutate(trial.doc, trial.session, { fieldName: field, fieldType: 'text', required: true } as never, id);
  handIn(engine, trial.doc);
  return id;
}

// ---------------------------------------------------------------------------
// Keys
// ---------------------------------------------------------------------------

/** Presses Tab (Shift+Tab with `back`) until `target` has focus. */
async function tabUntil(page: Page, target: Locator, back = false): Promise<void> {
  await expect(target).toBeAttached();
  for (let presses = 0; presses < 200; presses++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press(back ? `Shift+${tabKey()}` : tabKey());
  }
  throw new Error(`Tab never reached ${target.toString()}`);
}

/**
 * Tabs to `target` the short way: forward when it comes after the focused element, back when
 * before. Firefox under Playwright does not wrap Tab past either end of the page.
 */
async function tabToward(page: Page, target: Locator): Promise<void> {
  await expect(target).toBeAttached();
  const back = await target.evaluate((el) => {
    const from = document.activeElement;
    return from !== null && from !== el && (from.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_PRECEDING) !== 0;
  });
  await tabUntil(page, target, back);
}

async function activate(page: Page, target: Locator, back = false): Promise<void> {
  await tabUntil(page, target, back);
  await page.keyboard.press('Enter');
}

/** Replaces what the focused box holds by keys. */
async function retype(page: Page, box: Locator, text: string): Promise<void> {
  await expect(box).toBeFocused();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type(text);
  await expect(box).toHaveValue(text);
}

/** Opens the ☰ menu by keys and chooses an entry with the arrow keys. */
async function menu(page: Page, entry: string): Promise<void> {
  await activate(page, header(page).getByRole('button', { name: HEADER_WORDS.menu }));
  const item = header(page).getByRole('menu').getByRole('menuitem', { name: entry });
  for (let presses = 0; presses < 6; presses++) {
    if (await item.evaluate((el) => el === document.activeElement)) break;
    await page.keyboard.press('ArrowDown');
  }
  await expect(item).toBeFocused();
  await page.keyboard.press('Enter');
}

/** In a confirm under an item, Keep has focus; Shift+Tab reaches Remove. */
async function confirmRemove(page: Page): Promise<void> {
  await expect(page.locator('.del-confirm').getByRole('button', { name: 'Keep' })).toBeFocused();
  await expectNoAxeFindings(page);
  await page.keyboard.press(`Shift+${tabKey()}`);
  await expect(page.locator('.del-confirm').getByRole('button', { name: 'Remove' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('.del-confirm')).toHaveCount(0);
}

/** Answers each question's cards on the page, scanning at each card. */
async function answerAll(page: Page, questions: Question[]): Promise<void> {
  for (const q of questions) {
    for (const [i, card] of q.cards.entries()) {
      await expectCard(page, card);
      await expectNoAxeFindings(page);
      await answerCard(page, card, q.answers[i]!);
    }
  }
}

// ---------------------------------------------------------------------------
// The page
// ---------------------------------------------------------------------------

const header = (page: Page): Locator => page.locator('#page-header');
const requirement = (page: Page, id: string): Locator => page.locator(`#requirements-list > li[data-id="${id}"]`);
const tile = (page: Page, id: string): Locator => page.locator(`#components .map-tile[data-component-id="${id}"]`);
const typeCard = (page: Page, id: string): Locator => page.locator(`#data [data-type-id="${id}"]`);
const generateButton = (page: Page): Locator => page.locator('#generate').getByRole('button', { name: GENERATE_WORDS.button });
const list = (page: Page): Locator => page.getByRole('dialog', { name: LIST_WORDS.title });
const finishedHeading = (page: Page, doc: WorkingAppSpec): Locator =>
  dialog(page).getByRole('heading', { name: finishedCard(doc).heading, exact: true });

async function pageSnapshot(page: Page): Promise<EngineSnapshot> {
  const snapshot = await page.evaluate(async () => {
    const entry: string = '/src/ui/main.ts';
    const mod = await import(/* @vite-ignore */ entry);
    return JSON.parse(JSON.stringify(mod.snapshot())) as EngineSnapshot;
  });
  return { ...snapshot, doc: withoutPlaceholder(snapshot.doc) };
}

/** Closes the finished card by keys: the dialog paused. */
async function closeFinished(page: Page, doc: WorkingAppSpec): Promise<void> {
  await expect(finishedHeading(page, doc)).toBeVisible();
  await activate(page, dialog(page).getByRole('button', { name: finishedCard(doc).close, exact: true }));
  await expect(header(page)).toContainText(`${HEADER_WORDS.workflow} ${HEADER_WORDS.paused}`);
}

// ---------------------------------------------------------------------------
// (a) Pause partway, change and delete on the map, resume and finish
// ---------------------------------------------------------------------------

const A_BEFORE_PAUSE: CardAnswer[][] = [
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
];
const A_REWORDED = 'add a grocery item to my list';
// After the change and the deletion: T2's re-offer, then the form for the reworded
// requirement, then the second answer's questions again, the page, and the list.
const A_AFTER_RESUME: CardAnswer[][] = [
  [{ done: true }],
  [],
  [{ realization: { realization: 'componentType', componentType: 'form' } }, { fit: 'fits' }],
  [{ saved: 'yes' }, { who: 'app' }],
  [{ viewName: 'Home' }],
  [{ mode: 'one' }],
  [{ description: 'what is on my list' }],
  [{ pick: { choice: 'existing', dataTypeId: 'dt1' } }],
  [{ pick: { choice: 'nothing-else' } }, { from: 'self' }],
  [],
  [{ realization: { realization: 'componentType', componentType: 'list' } }, { fit: 'fits' }],
  [],
  [{ open: false }],
  [{}], // the page's order, kept (build-log entry 32)
];

function planA() {
  const engine = Engine.load(DriverSession.start().state().snapshot);
  const before = advance(engine, A_BEFORE_PAUSE);
  const paused = engine.nextQuestion()!.run!([]);
  if (!('card' in paused)) throw new Error('no card to pause on');
  const reworded = copy(engine.doc);
  reworded.requirements.find((r) => r.id === 'r1')!.description = A_REWORDED;
  handIn(engine, reworded);
  remove(engine, { kind: 'requirement', id: 'r2' });
  const after = advance(engine, A_AFTER_RESUME);
  expect(engine.nextQuestion(), 'no question is left').toBeUndefined();
  return { before, paused: paused.card, after, doc: engine.doc };
}

// ---------------------------------------------------------------------------
// (b) A data type deleted from the finished app, fixed through T19 and by hand
// ---------------------------------------------------------------------------

const remove19 = { choice: { subject: 'dangling', action: 'remove' } };
const fix19 = { choice: { subject: 'dangling', action: 'fix' } };
const build19 = { choice: { subject: 'requirement', action: 'build' } };
const place19 = { choice: { subject: 'component', action: 'place' } };
// Each requirement was given its data type by hand, its data question having been skipped.
const B_DIALOG_AFTER_HAND: CardAnswer[][] = [
  [build19],
  [build19],
  [],
  [],
  [{ realization: { realization: 'componentType', componentType: 'form' } }, { fit: 'fits' }],
  [place19],
  [{ realization: { realization: 'componentType', componentType: 'list' } }, { fit: 'fits' }],
  [place19],
  [],
  [{ open: false }],
  [{}], // the page's order, kept (build-log entry 32)
];
/** The two data types added by hand, one for each requirement, the first with no data first. */
const B_BY_HAND = [
  { requirementId: 'r1', name: 'Grocery item' },
  { requirementId: 'r2', name: 'Shopping item' },
] as const;

function planB() {
  const engine = Engine.load(stateOf('g-finished'));
  remove(engine, { kind: 'dataType', id: 'dt-item' });
  const records = incomplete(engine);
  engine.requestGeneration();
  // The requirements' data questions come back first (build-log entry 36): skipped here,
  // so the gate asks about the components left without data.
  const skipped: Card[] = [];
  while (engine.nextQuestion()?.templateId === 'T6') {
    const step = engine.nextQuestion()!.run!([]);
    if (!('card' in step)) throw new Error('T6 has no card');
    skipped.push(step.card);
    engine.skip();
  }
  const gate = advance(engine, [[remove19], [fix19]]);
  remove(engine, { kind: 'component', id: 'c-list' });
  const typeIds = B_BY_HAND.map(({ requirementId, name }) => {
    const typeId = addTypeByHand(engine, requirementId, name, 'name');
    const several = copy(engine.doc);
    several.dataTypes!.find((t) => t.id === typeId)!.cardinality = 'collection';
    handIn(engine, several);
    return typeId;
  });
  const rest = advance(engine, B_DIALOG_AFTER_HAND);
  expect(engine.nextQuestion(), 'no question is left').toBeUndefined();
  expect(incomplete(engine)).toEqual([]);
  return { records, skipped, gate, typeIds, rest, doc: engine.doc };
}

// ---------------------------------------------------------------------------
// (e) Back across several answers and a skip
// ---------------------------------------------------------------------------

const E_ANSWERS: CardAnswer[][] = [[{ several: true }], [{ name: 'Grocery item' }], [{ fieldName: 'name' }, { fieldType: 'text' }, { required: true }]];

function planE() {
  const engine = Engine.load(stateOf('c-at-t7'));
  const answered = advance(engine, E_ANSWERS);
  const skipped = engine.nextQuestion()!.run!([]);
  if (!('card' in skipped)) throw new Error('no card to skip');
  engine.skip();
  const next = engine.nextQuestion()!.run!([]);
  if (!('card' in next)) throw new Error('no card after the skip');
  return { answered, skipped: skipped.card, next: next.card };
}

atEachWidth(() => {
  test('(a) a grocery list paused partway, a requirement reworded and another deleted on the map, resumed to the finished card', async ({ page }) => {
    test.setTimeout(180_000);
    const p = planA();
    await page.goto('/build');
    await answerAll(page, p.before);
    await expectCard(page, p.paused);
    await activate(page, dialog(page).getByRole('button', { name: CARD_WORDS.pause, exact: true }));
    await expect(page.locator('#card')).toBeHidden();
    await expect(header(page)).toContainText(`${HEADER_WORDS.workflow} ${HEADER_WORDS.paused}`);
    await expectNoAxeFindings(page);

    // The first requirement reworded in place.
    await openPanel(page, 'Requirements');
    await activate(page, requirement(page, 'r1'));
    await activate(page, requirement(page, 'r1').getByRole('button', { name: 'Change' }));
    await retype(page, requirement(page, 'r1').getByRole('textbox', { name: 'Requirement' }), A_REWORDED);
    await expectNoAxeFindings(page);
    await page.keyboard.press('Enter');
    await expect(requirement(page, 'r1')).toContainText(A_REWORDED);
    expect((await pageSnapshot(page)).doc.requirements[0]!.description).toBe(A_REWORDED);

    // The second answer's requirement deleted from its ×; the answer stays, marked.
    await activate(page, requirement(page, 'r2').locator('.del-x[aria-label="Delete this requirement"]'));
    await confirmRemove(page);
    expect((await pageSnapshot(page)).doc.requirements.map((r) => r.id)).toEqual(['r1']);
    await expect(page.locator('#answers-list > li').nth(1)).toHaveClass(/is-dangling/);
    await expectNoAxeFindings(page);

    // Resume: the engine's next question, not the card put away.
    await activate(page, header(page).getByRole('button', { name: HEADER_WORDS.resume }), true);
    await answerAll(page, p.after);
    await expect(finishedHeading(page, p.doc)).toBeVisible();
    await expectNoAxeFindings(page);
    const doc = (await pageSnapshot(page)).doc;
    expect(doc).toEqual(p.doc);
    // The reworded requirement named its component.
    expect(doc.components.find((c) => c.bindings.requirementIds?.includes('r1'))?.name).toBe('Add a grocery item to my list');
  });

  test('(b) the data type deleted from the finished app: the incomplete list, its questions skipped, T19 and the manual workflow fix it, Generate is enabled', async ({ page }) => {
    test.setTimeout(180_000);
    const p = planB();
    const start = stateOf('g-finished').doc;
    await openAt(page, 'g-finished');
    await closeFinished(page, start);

    // The data type deleted from its form.
    await openPanel(page, 'App diagram');
    await activate(page, typeCard(page, 'dt-item'));
    const form = page.locator('.type-form');
    await activate(page, form.getByRole('button', { name: 'Delete' }));
    await confirmRemove(page);
    await expect(form).toBeHidden();

    // Marked on the map; Generate dimmed with the count, and its list.
    await expect(tile(page, 'c-add')).toHaveClass(/is-dangling/);
    await expect(page.locator('#generate')).toContainText(`${p.records.length} ${MARK_WORDS.count(p.records.length)}`);
    await expect(generateButton(page)).toHaveAttribute('aria-disabled', 'true');
    await expectNoAxeFindings(page);
    await activate(page, generateButton(page));
    await expect(list(page).getByRole('listitem')).toHaveCount(p.records.length);
    for (const [i, r] of p.records.entries()) await expect(list(page).getByRole('listitem').nth(i)).toContainText(r.sentence);
    await expectNoAxeFindings(page);

    // The gate: one component removed, the other sent to the manual workflow.
    await activate(page, list(page).getByRole('button', { name: LIST_WORDS.dialog }));
    for (const card of p.skipped) {
      await expectCard(page, card);
      await expectNoAxeFindings(page);
      await activate(page, dialog(page).getByRole('button', { name: CARD_WORDS.skip, exact: true }));
    }
    await answerAll(page, p.gate);
    await expect(page.locator('#card')).toBeHidden();
    await expect(header(page)).toContainText(`${HEADER_WORDS.workflow} ${HEADER_WORDS.manual}`);
    await expect(tile(page, 'c-add')).toHaveCount(0);
    await expect(tile(page, 'c-list')).toBeFocused();
    await expectNoAxeFindings(page);

    // By hand: the component deleted, a data type added for each requirement.
    await activate(page, tile(page, 'c-list').locator('.del-x[aria-label="Delete this component"]'));
    await confirmRemove(page);
    for (const [i, { requirementId, name }] of B_BY_HAND.entries()) {
      const typeId = p.typeIds[i]!;
      // The form's "For" keeps the requirement chosen last: the next one chosen by type-ahead.
      const forSelect = page.locator('.add-type').getByRole('combobox', { name: 'For' });
      if ((await forSelect.inputValue()) !== requirementId) {
        await tabToward(page, forSelect);
        const letter = p.doc.requirements.find((r) => r.id === requirementId)!.description[0]!;
        for (let presses = 0; presses < 10 && (await forSelect.inputValue()) !== requirementId; presses++) await page.keyboard.press(letter);
        await expect(forSelect).toHaveValue(requirementId);
      }
      await tabToward(page, page.locator('.add-type').getByRole('button', { name: 'Add', exact: true }));
      await page.keyboard.press('Enter');
      const trial = Engine.load(await pageSnapshot(page));
      trial.session.draftDataType = { forRequirementId: requirementId };
      const nameCard = catalogById.get('T8')!.run!({ doc: trial.doc, session: trial.session, target: requirementId, asking: { routed: false } }, []);
      if (!('card' in nameCard)) throw new Error('T8 has no card');
      await expectCard(page, nameCard.card);
      await expectNoAxeFindings(page);
      await answerCard(page, nameCard.card, { name });
      catalogById.get('T8')!.mutate(trial.doc, trial.session, { name } as never, requirementId);
      const field: CardAnswer[] = [{ fieldName: 'name' }, { fieldType: 'text' }, { required: true }];
      const fieldRun = (given: CardAnswer[]) => {
        const step = catalogById.get('T9')!.run!({ doc: trial.doc, session: trial.session, target: typeId, asking: { routed: false } }, given);
        if (!('card' in step)) throw new Error('T9 has no card');
        return step.card;
      };
      for (let f = 0; f < field.length; f++) await answerCard(page, fieldRun(field.slice(0, f)), field[f]!);
      catalogById.get('T9')!.mutate(trial.doc, trial.session, { fieldName: 'name', fieldType: 'text', required: true } as never, typeId);
      await answerCard(page, fieldRun([]), { done: true });
      await expect(typeCard(page, typeId)).toBeFocused();
      // Several of them, on its form.
      await page.keyboard.press('Enter');
      await activate(page, form.getByRole('button', { name: 'Several', exact: true }));
      await activate(page, form.getByRole('button', { name: 'Save', exact: true }));
      await expect(form).toBeHidden();
      await expectNoAxeFindings(page);
    }

    // The dialog finishes the rest.
    await activate(page, generateButton(page));
    await activate(page, list(page).getByRole('button', { name: LIST_WORDS.dialog }));
    await answerAll(page, p.rest);
    await expect(finishedHeading(page, p.doc)).toBeVisible();
    await expect(page.locator('.is-dangling')).toHaveCount(0);
    await expect(generateButton(page)).not.toHaveAttribute('aria-disabled');
    await expectNoAxeFindings(page);
    expect((await pageSnapshot(page)).doc).toEqual(p.doc);
  });

  test('(c) a finished app exported, then opened again from the menu: the finished card, nothing incomplete', async ({ page }) => {
    const start = stateOf('e-grocery-done');
    await openAt(page, 'e-grocery-done');
    await closeFinished(page, start.doc);
    const download = page.waitForEvent('download');
    await menu(page, HEADER_WORDS.export);
    const file = await download;
    expect(file.suggestedFilename()).toBe('grocery-list.appspec.json');
    const exported = readFileSync(await file.path(), 'utf8');
    expect(JSON.parse(exported)).toEqual(start.doc);

    await menu(page, HEADER_WORDS.openFile);
    const notice = page.locator('.file-notice');
    await expect(notice.getByRole('heading', { name: FILE_WORDS.replaceHeading })).toBeFocused();
    await expectNoAxeFindings(page);
    const chooser = page.waitForEvent('filechooser');
    await activate(page, notice.getByRole('button', { name: FILE_WORDS.chooseFile, exact: true }));
    await (await chooser).setFiles({ name: 'grocery-list.appspec.json', mimeType: 'application/json', buffer: Buffer.from(exported) });
    // Waits inside the page first: in Firefox, a locator check that polls while the page draws the
    // card crashes it once axe has scanned it (build-log entry 14).
    await page.waitForFunction(
      (words) => document.querySelector('#card:not([hidden])')?.textContent?.includes(words) === true,
      finishedCard(start.doc).heading,
    );
    await expect(finishedHeading(page, start.doc)).toBeVisible();
    await expect(notice).toBeHidden();
    await expect(page.locator('.is-dangling')).toHaveCount(0);
    await expect(generateButton(page)).not.toHaveAttribute('aria-disabled');
    await expectNoAxeFindings(page);
    const opened = await pageSnapshot(page);
    expect(opened.doc).toEqual(start.doc);
    expect(incomplete(Engine.load(opened))).toEqual([]);
  });

  test('(d) Edit as text renames the data type; Apply, and the map shows the new name', async ({ page }) => {
    const start = stateOf('g-finished').doc;
    await openAt(page, 'g-finished');
    await closeFinished(page, start);
    await menu(page, HEADER_WORDS.editAsText);
    const panel = page.getByRole('dialog', { name: TEXT_WORDS.title });
    await expect(panel).toBeVisible();
    const renamed = copy(start);
    renamed.dataTypes![0]!.name = 'Shopping item';
    const box = panel.getByRole('textbox', { name: TEXT_WORDS.box });
    await expect(box).toBeFocused();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.insertText(JSON.stringify(renamed, null, 2));
    await expectNoAxeFindings(page);
    await activate(page, panel.getByRole('button', { name: TEXT_WORDS.apply }));
    await expect(panel).toBeHidden();

    await openPanel(page, 'App diagram');
    await expect(typeCard(page, 'dt-item')).toContainText('Shopping item');
    await expect(typeCard(page, 'dt-item')).not.toContainText('Grocery item');
    await expect(page.locator('.is-dangling')).toHaveCount(0);
    await expect(generateButton(page)).not.toHaveAttribute('aria-disabled');
    // The requirement's trace names the type by its new name.
    await openPanel(page, 'Requirements');
    await activate(page, requirement(page, 'r1'));
    await expect(requirement(page, 'r1')).toHaveAccessibleDescription(/uses “Shopping item”/);
    await expectNoAxeFindings(page);
    expect((await pageSnapshot(page)).doc).toEqual(renamed);
  });

  test('(e) Back across several answers and a skip, each card with its answer', async ({ page }) => {
    const p = planE();
    await openAt(page, 'c-at-t7');
    await answerAll(page, p.answered);
    await expectCard(page, p.skipped);
    await activate(page, dialog(page).getByRole('button', { name: CARD_WORDS.skip, exact: true }));
    await expectCard(page, p.next);
    await expectNoAxeFindings(page);

    const back = async (): Promise<void> => {
      await activate(page, dialog(page).getByRole('button', { name: CARD_WORDS.back, exact: true }));
    };
    // The skipped card, then each card answered before it, last first, with its answer.
    await back();
    await expectCard(page, p.skipped);
    await expectNoAxeFindings(page);
    const shown = p.answered.flatMap((q) => q.cards.map((card, i) => ({ card, answer: q.answers[i]! }))).reverse();
    for (const { card, answer } of shown) {
      await back();
      await expectCard(page, card);
      const [key, value] = Object.entries(answer)[0]!;
      const control = card.controls.find((c) => 'key' in c && c.key === key);
      if (control?.kind === 'line') await expect(dialog(page).getByRole('textbox', { name: control.label, exact: true })).toHaveValue(value as string);
      if (control?.kind === 'choice') {
        const option = control.sections.flatMap((s) => s.options).find((o) => JSON.stringify(o.value) === JSON.stringify(value))!;
        await expect(dialog(page).getByRole('radio', { name: new RegExp(`^\\s*${option.label}`) })).toBeChecked();
      }
      await expectNoAxeFindings(page);
    }
    // The page began on T7's card: nothing before it.
    await expect(dialog(page).getByRole('button', { name: CARD_WORDS.back, exact: true })).toHaveCount(0);
    // Forward again from T7, the same answers lead back to the skipped question.
    await answerAll(page, p.answered);
    await expectCard(page, p.skipped);
  });
});
