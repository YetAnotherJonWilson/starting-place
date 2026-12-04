/**
 * Changing and deleting items on the map (task E), by keys alone, from a paused dialog:
 *
 * - selecting an item lights what it came from and what came from it, with the trace lines;
 * - the × asks inline before anything goes, naming what is left incomplete; Keep and Esc
 *   take nothing; Remove deletes through the engine's door, and what pointed at the item
 *   carries the mark with its hover text, shown on focus; the first answer has no ×;
 * - an answer's words, a requirement's kind, a component's and a page's name change in place;
 * - a component's look changes on its realization card, opened again;
 * - the data type's form: a field renamed, Esc dropping what was not saved, a removed field a
 *   list is sorted by asked about at Save, the type deleted from the form, the "Working
 *   together" row, and a published type's locked fields.
 *
 * The page starts from `e-grocery-done` (the grocery list walked to the end), or from a
 * fixture opened through the engine's door in Node. Every word looked for comes from the
 * engine or from the same functions the page uses, run in Node.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { handIn, openDocument, previewRemove, remove } from '../src/engine/door';
import { Engine, type EngineSnapshot } from '../src/engine/engine';
import { stripAnnotations } from '../src/engine/replay';
import { catalogById, type CardAnswer, type WorkingAppSpec } from '../src/templates';
import { confirmWords } from '../src/ui/delete';
import { withoutLook } from '../src/ui/forms/look';
import { answerCard, dialog, expectCard, tabKey } from './support/cards';
import { atEachWidth, expectNoAxeFindings } from './support/helpers';
import { openPanel } from './support/phone';

const ROOT = join(import.meta.dirname, '..');
const doneState = (): EngineSnapshot => JSON.parse(readFileSync(join(ROOT, 'e2e', 'states', 'e-grocery-done.state.json'), 'utf8')) as EngineSnapshot;
const fixtureDoc = (name: string): WorkingAppSpec =>
  stripAnnotations(JSON.parse(readFileSync(join(ROOT, 'fixtures', `${name}.appspec.json`), 'utf8'))) as WorkingAppSpec;

/** The page started on a snapshot made in Node through the real engine. */
async function openWith(page: Page, snapshot: EngineSnapshot): Promise<void> {
  await page.addInitScript((s) => {
    (window as unknown as { __wizardStartFrom: unknown }).__wizardStartFrom = s;
  }, snapshot);
  await page.goto('/');
}

/** The grocery list finished, its finished card closed by keys: the dialog paused. */
async function openPaused(page: Page): Promise<void> {
  await openWith(page, doneState());
  await tabUntil(page, dialog(page).getByRole('button', { name: 'Close', exact: true }));
  await page.keyboard.press('Enter');
  await expect(page.locator('#page-header')).toContainText('paused');
}

async function pageSnapshot(page: Page): Promise<EngineSnapshot> {
  return page.evaluate(async () => {
    const entry: string = '/src/ui/main.ts';
    const mod = await import(/* @vite-ignore */ entry);
    return JSON.parse(JSON.stringify(mod.snapshot())) as EngineSnapshot;
  });
}

/** Presses Tab (Shift+Tab with `back`) until `target` has focus. */
async function tabUntil(page: Page, target: Locator, back = false): Promise<void> {
  await expect(target).toBeAttached();
  for (let presses = 0; presses < 150; presses++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press(back ? `Shift+${tabKey()}` : tabKey());
  }
  throw new Error(`Tab never reached ${target.toString()}`);
}

const answer = (page: Page, n: number): Locator => page.locator('#answers-list > li').nth(n);
const requirement = (page: Page, n: number): Locator => page.locator('#requirements-list > li').nth(n);
const tile = (page: Page, id: string): Locator => page.locator(`#components [data-component-id="${id}"]`);
const typeCard = (page: Page, id: string): Locator => page.locator(`#data [data-type-id="${id}"]`);
const typeForm = (page: Page): Locator => page.locator('.type-form');

/** Moves to a page's tab by keys: Tab to the tab shown, the arrows along the tabs, then Enter selects it. */
async function selectTab(page: Page, name: string): Promise<Locator> {
  await tabUntil(page, page.getByRole('tab', { selected: true }));
  const tab = page.getByRole('tab', { name, exact: true });
  for (let presses = 0; presses < 10; presses++) {
    if (await tab.evaluate((el) => el === document.activeElement)) break;
    await page.keyboard.press('ArrowRight');
  }
  await expect(tab).toBeFocused();
  await page.keyboard.press('Enter');
  return tab;
}

/** Focuses an item by Tab and selects it with Enter. */
async function selectByKeys(page: Page, item: Locator): Promise<void> {
  await tabUntil(page, item);
  await page.keyboard.press('Enter');
}

/** Replaces what a box holds by keys. */
async function retype(page: Page, box: Locator, text: string): Promise<void> {
  await expect(box).toBeFocused();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type(text);
  await expect(box).toHaveValue(text);
}

atEachWidth((width) => {
  test('selecting an item lights its trace, and Esc clears it', async ({ page }) => {
    await openPaused(page);
    await openPanel(page, 'Requirements');
    await selectByKeys(page, requirement(page, 1));
    await expect(requirement(page, 1)).toHaveAttribute('aria-current', 'true');
    await expect(requirement(page, 1)).toHaveClass(/is-selected/);
    for (const lit of [answer(page, 1), typeCard(page, 'dt1'), tile(page, 'c2'), tile(page, 'c3')]) await expect(lit).toHaveClass(/is-lit/);
    await expect(answer(page, 0)).not.toHaveClass(/is-lit/);
    if (width === 1440) await expect(page.locator('.map-traces path')).not.toHaveCount(0);
    // The item speaks its kind and connections.
    await expect(requirement(page, 1)).toHaveAccessibleDescription(
      'requirement, came from the answer “See what is on my list”, uses “Grocery item”, built by “What is on my list” and “Grocery item details”',
    );
    await expectNoAxeFindings(page);
    await page.keyboard.press('Escape');
    await expect(requirement(page, 1)).not.toHaveAttribute('aria-current', 'true');
    await expect(page.locator('.map-traces path')).toHaveCount(0);
  });

  test('the × asks first; Keep takes nothing, Remove deletes and marks what is left', async ({ page }) => {
    await openPaused(page);
    const engine = Engine.load(doneState());
    const words = confirmWords(engine.doc, { kind: 'requirement', id: 'r2' }, previewRemove(engine, { kind: 'requirement', id: 'r2' }));
    // The first answer has no ×; the second has one.
    await expect(answer(page, 0).locator('.del-x')).toHaveCount(0);
    await expect(answer(page, 1).locator('.del-x')).toHaveCount(1);

    // The × shows on focus, so it is found by its label before it can be seen.
    const x = requirement(page, 1).locator('.del-x[aria-label="Delete this requirement"]');
    await openPanel(page, 'Requirements');
    await tabUntil(page, x);
    await page.keyboard.press('Enter');
    const confirm = page.getByRole('group', { name: words.ask });
    await expect(confirm).toContainText(words.line);
    await expect(confirm.getByRole('button', { name: 'Keep' })).toBeFocused();
    await expectNoAxeFindings(page);
    await page.keyboard.press('Escape');
    await expect(confirm).toHaveCount(0);
    await expect(x).toBeFocused();
    expect((await pageSnapshot(page)).doc.requirements).toHaveLength(2);

    await page.keyboard.press('Enter');
    await expect(confirm.getByRole('button', { name: 'Keep' })).toBeFocused();
    await page.keyboard.press(`Shift+${tabKey()}`);
    await expect(confirm.getByRole('button', { name: 'Remove' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(confirm).toHaveCount(0);

    const after = (await pageSnapshot(page)).doc;
    expect(after.requirements.map((r) => r.id)).toEqual(['r1']);
    // What pointed at it carries the mark, its hover text shown on focus.
    const left = answer(page, 1);
    await expect(left).toHaveClass(/is-dangling/);
    await openPanel(page, 'Answers');
    await tabUntil(page, left, true);
    const tip = left.locator('.mark-tip');
    await expect(tip).toBeVisible();
    await expect(tip).toHaveText('IncompleteNot yet a requirement.Decide whether this is something the app must do, or leave it as a note.');
    await expect(tile(page, 'c2')).toHaveClass(/is-dangling/);
    await expect(tile(page, 'c2').locator('.mark-tip')).toContainText('Its requirement was deleted.');
    await expectNoAxeFindings(page);
  });

  test('after a deletion, Resume shows what the engine asks next, with no Back before the change', async ({ page }) => {
    await openPaused(page);
    const engine = Engine.load(doneState());
    remove(engine, { kind: 'requirement', id: 'r2' });
    const step = engine.nextQuestion()!.run!([]);
    if (!('card' in step)) throw new Error('no card follows the deletion');

    const x = requirement(page, 1).locator('.del-x');
    await openPanel(page, 'Requirements');
    await tabUntil(page, x);
    await page.keyboard.press('Enter');
    await page.keyboard.press(`Shift+${tabKey()}`);
    await page.keyboard.press('Enter');
    await expect(dialog(page)).toHaveCount(0);
    await tabUntil(page, page.getByRole('button', { name: 'Resume' }), true);
    await page.keyboard.press('Enter');
    await expectCard(page, step.card);
    await expect(dialog(page).getByRole('button', { name: 'Back', exact: true })).toHaveCount(0);
    await expectNoAxeFindings(page);
  });

  test('an answer and a requirement change in place', async ({ page }) => {
    await openPaused(page);
    await openPanel(page, 'Answers');
    await selectByKeys(page, answer(page, 0));
    await tabUntil(page, answer(page, 0).getByRole('button', { name: 'Change' }));
    await page.keyboard.press('Enter');
    const box = answer(page, 0).getByRole('textbox', { name: 'Answer' });
    await retype(page, box, 'Add things to my list');
    await expectNoAxeFindings(page);
    await page.keyboard.press('Enter');
    await expect(answer(page, 0)).toBeFocused();
    expect((await pageSnapshot(page)).doc.answers[0]!.text).toBe('Add things to my list');

    await openPanel(page, 'Requirements');
    await selectByKeys(page, requirement(page, 1));
    await tabUntil(page, requirement(page, 1).getByRole('button', { name: 'Change' }));
    await page.keyboard.press('Enter');
    const kind = requirement(page, 1).getByRole('combobox', { name: 'Kind' });
    await tabUntil(page, kind);
    // Type-ahead, as the cards' selects are chosen: the browser keeps what was typed for about a second.
    await page.waitForTimeout(1100);
    for (let presses = 0; presses < 6 && (await kind.inputValue()) !== 'do-data'; presses++) await page.keyboard.press('t');
    await expect(kind).toHaveValue('do-data');
    await tabUntil(page, requirement(page, 1).getByRole('button', { name: 'Save' }));
    await page.keyboard.press('Enter');
    expect((await pageSnapshot(page)).doc.requirements[1]!.type).toBe('do-data');
    await expect(requirement(page, 1)).toContainText('write · from answer 2');
  });

  test('a component and a page are renamed in place; a name in use is refused', async ({ page }) => {
    await openPaused(page);
    await selectByKeys(page, tile(page, 'c1'));
    await tabUntil(page, tile(page, 'c1').getByRole('button', { name: 'Rename' }));
    await page.keyboard.press('Enter');
    const name = tile(page, 'c1').getByRole('textbox', { name: 'Name' });
    await retype(page, name, 'Grocery item details');
    await page.keyboard.press('Enter');
    await expect(tile(page, 'c1')).toContainText('Another component is already called “Grocery item details”. Choose a different name.');
    await expectNoAxeFindings(page);
    await retype(page, name, 'My groceries');
    await page.keyboard.press('Enter');
    await expect(tile(page, 'c1')).toBeFocused();
    expect((await pageSnapshot(page)).doc.components[0]!.name).toBe('My groceries');

    const home = await selectTab(page, 'Home');
    await expect(home).toHaveAttribute('aria-current', 'true');
    await tabUntil(page, page.locator('#views .item-actions').getByRole('button', { name: 'Rename' }));
    await page.keyboard.press('Enter');
    await retype(page, page.locator('#views').getByRole('textbox', { name: 'Name' }), 'My list');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('tab', { name: 'My list' })).toBeVisible();
    expect((await pageSnapshot(page)).doc.views[1]!.name).toBe('My list');
  });

  test('a page is deleted from the × at its tab', async ({ page }) => {
    await openPaused(page);
    await selectTab(page, 'Home');
    await tabUntil(page, page.locator('.del-x[aria-label="Delete this view"]'));
    await page.keyboard.press('Enter');
    const confirm = page.getByRole('group', { name: 'Delete this view, “Home”?' });
    await expect(confirm).toContainText('Marked incomplete: “Add an item to my list” will be in no view; “What is on my list” will be in no view. Nothing else is removed.');
    await page.keyboard.press(`Shift+${tabKey()}`);
    await page.keyboard.press('Enter');
    expect((await pageSnapshot(page)).doc.views.map((v) => v.name)).toEqual(['Grocery item details']);
    await expect(page.getByRole('tab')).toHaveCount(1);
  });

  test('a component’s look changes on its realization card, opened again', async ({ page }) => {
    await openPaused(page);
    const snapshot = doneState();
    const moment = Engine.load(snapshot);
    const run = catalogById.get('T12')!.run!;
    const ctx = { doc: withoutLook(moment.doc, 'c3'), session: moment.session, target: 'c3', asking: { routed: false } };
    const answers: CardAnswer[] = [{ realization: { realization: 'componentType', componentType: 'card' } }, { fit: 'fits' }];

    await selectByKeys(page, tile(page, 'c3'));
    await tabUntil(page, tile(page, 'c3').getByRole('button', { name: 'Change its look' }));
    await page.keyboard.press('Enter');
    for (let i = 0; i < answers.length; i++) {
      const step = run(ctx, answers.slice(0, i));
      if (!('card' in step)) throw new Error('the run finished early');
      await expectCard(page, step.card);
      if (i === 0) await expectNoAxeFindings(page);
      await answerCard(page, step.card, answers[i]!);
    }
    await expect(dialog(page)).toHaveCount(0);
    expect((await pageSnapshot(page)).doc.components[2]).toMatchObject({ componentType: 'card' });
    await expect(tile(page, 'c3')).toHaveAttribute('data-kind', 'card');
  });

  test('a placed component changed from list to table is drawn as a table in its view', async ({ page }) => {
    await openPaused(page);
    const moment = Engine.load(doneState());
    const run = catalogById.get('T12')!.run!;
    const ctx = { doc: withoutLook(moment.doc, 'c2'), session: moment.session, target: 'c2', asking: { routed: false } };
    const answers: CardAnswer[] = [{ realization: { realization: 'componentType', componentType: 'table' } }, { fit: 'fits' }];

    await page.getByRole('tab', { name: 'Home' }).click();
    const home = page.locator('.lane.views .pic');
    await expect(home.and(page.locator('.p-list'))).toHaveCount(1);

    await selectByKeys(page, tile(page, 'c2'));
    await tabUntil(page, tile(page, 'c2').getByRole('button', { name: 'Change its look' }));
    await page.keyboard.press('Enter');
    for (let i = 0; i < answers.length; i++) {
      const step = run(ctx, answers.slice(0, i));
      if (!('card' in step)) throw new Error('the run finished early');
      await answerCard(page, step.card, answers[i]!);
    }
    await expect(dialog(page)).toHaveCount(0);
    await expect(tile(page, 'c2')).toHaveAttribute('data-kind', 'table');
    await expect(home.and(page.locator('.p-table'))).toHaveCount(1);
    await expect(home.and(page.locator('.p-list'))).toHaveCount(0);
  });

  test('the realization card opened again closes with nothing changed', async ({ page }) => {
    await openPaused(page);
    await selectByKeys(page, tile(page, 'c1'));
    await tabUntil(page, tile(page, 'c1').getByRole('button', { name: 'Change its look' }));
    await page.keyboard.press('Enter');
    await expect(dialog(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toHaveCount(0);
    expect((await pageSnapshot(page)).doc.components[0]).toMatchObject({ componentType: 'form' });
  });

  test('the data type’s form: a field renamed and saved; Esc drops what was not saved', async ({ page }) => {
    await openPaused(page);
    await selectByKeys(page, typeCard(page, 'dt1'));
    const form = typeForm(page);
    await expect(form).toBeVisible();
    await expect(form.getByRole('textbox', { name: 'Name', exact: true })).toBeFocused();
    await expectNoAxeFindings(page);
    await retype(page, form.getByRole('textbox', { name: 'Name', exact: true }), 'Thing');
    await page.keyboard.press('Escape');
    await expect(form).toBeHidden();
    await expect(typeCard(page, 'dt1')).toBeFocused();
    expect((await pageSnapshot(page)).doc.dataTypes![0]!.name).toBe('Grocery item');

    await page.keyboard.press('Enter');
    const field = form.getByRole('textbox', { name: 'field name' });
    await tabUntil(page, field);
    await retype(page, field, 'title');
    // A new field with no name keeps Save off, with no sentence.
    await tabUntil(page, form.getByRole('button', { name: '+ Add a field' }));
    await page.keyboard.press('Enter');
    await expect(form.getByRole('button', { name: 'Save' })).toBeDisabled();
    await page.keyboard.type('Title');
    await expect(form).toContainText('This data type already has a field called “Title”.');
    await expectNoAxeFindings(page);
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('bought');
    await tabUntil(page, form.getByRole('button', { name: 'Save' }));
    await page.keyboard.press('Enter');
    await expect(form).toBeHidden();
    expect((await pageSnapshot(page)).doc.dataTypes![0]!.fields.map((f) => f.name)).toEqual(['createdAt', 'title', 'bought']);
  });

  test('the data type’s form asks at Save about a list sorted by a removed field', async ({ page }) => {
    const engine = openDocument(fixtureDoc('01-grocery-list-single-user'));
    const d = JSON.parse(JSON.stringify(engine.doc)) as WorkingAppSpec;
    d.reads = [{ id: 'read-items', returns: { dataTypeId: 'dt-item', list: true }, orderBy: { field: 'name', direction: 'asc' } }];
    d.components.find((c) => c.id === 'c3')!.bindings.readIds = ['read-items'];
    handIn(engine, d);
    expect(engine.nextQuestion()?.templateId).toBe('T11');
    engine.answer({ species: 'drill-down', open: false });
    await openWith(page, engine.save());
    await tabUntil(page, dialog(page).getByRole('button', { name: 'Close', exact: true }));
    await page.keyboard.press('Enter');

    await selectByKeys(page, typeCard(page, 'dt-item'));
    const form = typeForm(page);
    await tabUntil(page, form.locator('.del-x[aria-label="Remove this field, “name”"]'));
    await page.keyboard.press('Enter');
    await tabUntil(page, form.getByRole('button', { name: 'Save' }));
    await page.keyboard.press('Enter');
    await expect(form).toContainText('“items on this list” is sorted by “name”, which you removed. It will be marked incomplete.');
    await expect(form.getByRole('button', { name: 'Go back' })).toBeFocused();
    await expectNoAxeFindings(page);
    await page.keyboard.press(`Shift+${tabKey()}`);
    await expect(form.getByRole('button', { name: 'Save anyway' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(form).toBeHidden();
    const after = await pageSnapshot(page);
    expect(after.doc.dataTypes![0]!.fields.map((f) => f.name)).toEqual(['createdAt', 'list']);
    await expect(tile(page, 'c3')).toHaveClass(/is-dangling/);
    await expect(tile(page, 'c3').locator('.mark-tip')).toContainText('It is sorted by “name”, a field that is gone.');
  });

  test('the data type is deleted from its form', async ({ page }) => {
    await openPaused(page);
    await selectByKeys(page, typeCard(page, 'dt1'));
    const form = typeForm(page);
    await tabUntil(page, form.getByRole('button', { name: 'Delete' }));
    await page.keyboard.press('Enter');
    const confirm = form.getByRole('group', { name: 'Delete this data type, “Grocery item”?' });
    await expect(confirm).toContainText('Marked incomplete:');
    await expect(confirm.getByRole('button', { name: 'Keep' })).toBeFocused();
    await expectNoAxeFindings(page);
    await page.keyboard.press(`Shift+${tabKey()}`);
    await page.keyboard.press('Enter');
    await expect(form).toBeHidden();
    expect((await pageSnapshot(page)).doc.dataTypes ?? []).toEqual([]);
    await expect(tile(page, 'c3').locator('.mark-tip')).toContainText('Its data type was deleted.');
  });

  test('the form’s Working together row, and a published type’s locked fields', async ({ page }) => {
    await openWith(page, openDocument(fixtureDoc('02-grocery-list-shared')).save());
    await tabUntil(page, dialog(page).getByRole('button', { name: 'Close', exact: true }));
    await page.keyboard.press('Enter');
    await selectByKeys(page, typeCard(page, 'dt-item'));
    const form = typeForm(page);
    await expect(form.getByRole('group', { name: 'Working together' }).getByRole('button', { name: 'The same ones' })).toHaveAttribute('aria-pressed', 'true');
    await expect(form).toContainText('id' + 'filled in by the app');
    await expectNoAxeFindings(page);
    await page.keyboard.press('Escape');

    await page.goto('about:blank');
    await openWith(page, openDocument(fixtureDoc('05-bluesky-feed-viewer')).save());
    const close = dialog(page).getByRole('button', { name: 'Close', exact: true });
    if (await close.isVisible()) {
      await tabUntil(page, close);
      await page.keyboard.press('Enter');
    }
    await selectByKeys(page, typeCard(page, 'dt-post'));
    await expect(form).toContainText('Published as app.bsky.feed.post');
    await expect(form).toContainText('Its fields are set by the published definition, so none are changed here.');
    await expect(form.getByRole('textbox')).toHaveCount(1);
    await expectNoAxeFindings(page);
  });
});
