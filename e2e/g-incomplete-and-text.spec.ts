/**
 * The incomplete list and "Edit as text" (`builder/ui-spec.md` § 1 items 4, 6 and 8, § 3 item 3,
 * in appspec-design; `mockups/ui-02-incomplete.html`; `notes/experiment-log.md` entry 16), by keys
 * alone, from saved states of a grocery list:
 *
 * - `g-before-views`: two components on no page. Paused, each tile carries the mark, Generate is
 *   dimmed with "2 things still incomplete", and opens the list: Close, "go to it", Continue in
 *   manual workflow, Continue in dialog workflow.
 * - `g-finished`: the finished app. "Edit as text" from the ☰ menu: a text that is not JSON keeps
 *   Apply off with one sentence; a document the check refuses lists its records with their paths;
 *   Cancel changes nothing; an applied text that deletes a component or a data type leaves the
 *   map marked, and the generation gate's card (T19) asks about it: "It’s already covered"
 *   finishes the app, "Fix it by hand" goes to the item in the manual workflow.
 *
 * Every word a test looks for comes from the engine side (`src/templates/incomplete-words.ts`,
 * the incomplete list's records, T19's run). Keys: Tab (Alt+Tab in WebKit) moves focus; Enter
 * presses a button or sends the card; the arrow keys move along a choice list and the menu;
 * Escape closes the list.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { incomplete, remove } from '../src/engine/door';
import { Engine, type EngineSnapshot } from '../src/engine/engine';
import { finishedCard } from '../src/templates';
import { LIST_WORDS, MARK_WORDS, TEXT_WORDS } from '../src/templates/incomplete-words';
import { CARD_WORDS, GENERATE_WORDS, HEADER_WORDS } from '../src/templates/page-words';
import { t19Card } from '../src/templates/t19-generation-gate';
import { atEachWidth, expectNoAxeFindings, openAt } from './support/helpers';

function stateOf(name: string): EngineSnapshot {
  return JSON.parse(readFileSync(join(import.meta.dirname, 'states', `${name}.state.json`), 'utf8')) as EngineSnapshot;
}

const BEFORE_VIEWS = Engine.load(stateOf('g-before-views'));
const RECORDS = incomplete(BEFORE_VIEWS);
const FINISHED_DOC = stateOf('g-finished').doc;
const FINISHED = finishedCard(FINISHED_DOC);

/** The finished document with `change` made to a copy. */
function finishedWith(change: (doc: typeof FINISHED_DOC) => void): typeof FINISHED_DOC {
  const doc = JSON.parse(JSON.stringify(FINISHED_DOC)) as typeof FINISHED_DOC;
  change(doc);
  return doc;
}

/**
 * T19's card for the finished app with one item deleted, generation asked for. A deleted data
 * type's requirements are asked for their data first (experiment-log entry 36): `skipped`
 * counts those cards, skipped before the gate asks.
 */
function gateCardAfter(item: { kind: 'component' | 'dataType'; id: string }) {
  const engine = Engine.load(stateOf('g-finished'));
  remove(engine, item);
  engine.requestGeneration();
  let skipped = 0;
  while (engine.nextQuestion()!.templateId === 'T6') {
    engine.skip();
    skipped++;
  }
  const q = engine.nextQuestion()!;
  return { ...t19Card(engine.doc, engine.session, q.target), skipped };
}

function card(page: Page): Locator {
  return page.locator('#card');
}

function list(page: Page): Locator {
  return page.getByRole('dialog', { name: LIST_WORDS.title });
}

function panel(page: Page): Locator {
  return page.getByRole('dialog', { name: TEXT_WORDS.title });
}

function header(page: Page): Locator {
  return page.locator('#page-header');
}

function generateButton(page: Page): Locator {
  return page.locator('#generate').getByRole('button', { name: GENERATE_WORDS.button });
}

function tile(page: Page, id: string): Locator {
  return page.locator(`#components li.map-tile[data-component-id="${id}"]`);
}

function tabKey(): string {
  return test.info().project.name === 'webkit' ? 'Alt+Tab' : 'Tab';
}

async function tabTo(page: Page, target: Locator): Promise<void> {
  await expect(target).toBeVisible();
  for (let presses = 0; presses < 60; presses++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press(tabKey());
  }
  throw new Error(`Tab never reached ${target.toString()}`);
}

async function press(page: Page, target: Locator): Promise<void> {
  await tabTo(page, target);
  await page.keyboard.press('Enter');
}

/** Picks a choice on the card by keys: Tab to the list, then the arrow keys to the choice. */
async function pick(page: Page, label: string): Promise<void> {
  const target = card(page).getByRole('radio', { name: new RegExp(`^\\s*${label}`) });
  const radios = card(page).locator('input[type="radio"]:not([disabled])');
  const stop = await radios.evaluateAll((els) => Math.max(0, (els as HTMLInputElement[]).findIndex((el) => el.checked)));
  await tabTo(page, radios.nth(stop));
  for (let presses = 0; presses < 12; presses++) {
    if (await target.evaluate((el) => el === document.activeElement)) break;
    await page.keyboard.press('ArrowDown');
  }
  if (!(await target.isChecked())) await page.keyboard.press('Space');
  await expect(target).toBeChecked();
}

/** Pauses the open card by its Pause link. */
async function pause(page: Page): Promise<void> {
  await press(page, card(page).getByRole('button', { name: CARD_WORDS.pause, exact: true }));
  await expect(card(page)).toBeHidden();
}

/** Opens "Edit as text" from the ☰ menu. */
async function openPanel(page: Page): Promise<void> {
  await press(page, header(page).getByRole('button', { name: HEADER_WORDS.menu }));
  const entry = header(page).getByRole('menuitem', { name: HEADER_WORDS.editAsText });
  for (let presses = 0; presses < 6; presses++) {
    if (await entry.evaluate((el) => el === document.activeElement)) break;
    await page.keyboard.press('ArrowDown');
  }
  await expect(entry).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(panel(page)).toBeVisible();
}

/** Replaces the panel's text by keys. */
async function retype(page: Page, text: string): Promise<void> {
  const box = panel(page).getByRole('textbox', { name: TEXT_WORDS.box });
  await expect(box).toBeFocused();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.insertText(text);
}

/** From the finished app, paused: Apply `doc` in the text panel. */
async function applyFromFinished(page: Page, doc: unknown): Promise<void> {
  await openAt(page, 'g-finished');
  await press(page, card(page).getByRole('button', { name: FINISHED.close, exact: true }));
  await openPanel(page);
  await retype(page, JSON.stringify(doc, null, 2));
  await press(page, panel(page).getByRole('button', { name: TEXT_WORDS.apply }));
  await expect(panel(page)).toBeHidden();
}

atEachWidth(() => {
  test('a component on no page carries the mark; Generate is dimmed with the count, and opens the list', async ({ page }) => {
    await openAt(page, 'g-before-views');
    await pause(page);
    for (const id of ['c-list', 'c-add']) {
      await expect(tile(page, id)).toHaveClass(/is-dangling/);
      await expect(tile(page, id).locator('.mark-tip')).toHaveText(
        `${MARK_WORDS.heading}${RECORDS.find((r) => r.item.id === id)!.sentence}${RECORDS.find((r) => r.item.id === id)!.fix}`,
      );
    }
    await expect(page.locator('.is-dangling')).toHaveCount(2);
    await expect(page.locator('#generate')).toContainText(`${RECORDS.length} ${MARK_WORDS.count(RECORDS.length)}`);
    await expect(generateButton(page)).toHaveAttribute('aria-disabled', 'true');
    await expectNoAxeFindings(page);

    await press(page, generateButton(page));
    await expect(list(page)).toBeVisible();
    await expect(list(page).getByRole('heading', { name: LIST_WORDS.title })).toBeVisible();
    await expect(list(page)).toContainText(LIST_WORDS.sub(RECORDS.length));
    await expect(list(page).getByRole('heading', { level: 3 })).toHaveText([LIST_WORDS.groups.components]);
    const items = list(page).getByRole('listitem');
    await expect(items).toHaveCount(RECORDS.length);
    for (const [i, r] of RECORDS.entries()) {
      await expect(items.nth(i)).toContainText(r.name);
      await expect(items.nth(i)).toContainText(`${r.sentence} ${LIST_WORDS.fixInList(r.fix)}`);
    }
    await expect(list(page)).toContainText(LIST_WORDS.hint);
    await expectNoAxeFindings(page);

    // Escape closes it, and focus is back on Generate.
    await page.keyboard.press('Escape');
    await expect(list(page)).toBeHidden();
    await expect(generateButton(page)).toBeFocused();

    // Close does the same.
    await page.keyboard.press('Enter');
    await press(page, list(page).getByRole('button', { name: LIST_WORDS.close }));
    await expect(list(page)).toBeHidden();
    await expect(generateButton(page)).toBeFocused();
  });

  test('"go to it" in the manual workflow brings the item into view with focus on it', async ({ page }) => {
    // In the dialog workflow its "go to it" opens the placing question the dialog will ask
    // (experiment-log entry 36; `q-retype.spec.ts`); in the manual workflow it selects the item.
    await openAt(page, 'g-before-views');
    await pause(page);
    await press(page, generateButton(page));
    await press(page, list(page).getByRole('button', { name: LIST_WORDS.manual }));
    await expect(header(page)).toContainText(`${HEADER_WORDS.workflow} ${HEADER_WORDS.manual}`);
    await press(page, generateButton(page));
    const second = list(page).getByRole('listitem').nth(1);
    await press(page, second.getByRole('button', { name: LIST_WORDS.goTo }));
    await expect(list(page)).toBeHidden();
    const id = RECORDS[1]!.item.id!;
    await expect(tile(page, id)).toBeFocused();
    await expect(tile(page, id)).toBeInViewport();
    await expect(tile(page, id).locator('.mark-tip')).toBeVisible();
    await expectNoAxeFindings(page);
  });

  test('Continue in manual workflow, then Continue in dialog workflow, which picks the dialog up', async ({ page }) => {
    await openAt(page, 'g-before-views');
    await pause(page);
    await press(page, generateButton(page));
    await press(page, list(page).getByRole('button', { name: LIST_WORDS.manual }));
    await expect(list(page)).toBeHidden();
    await expect(header(page)).toContainText(`${HEADER_WORDS.workflow} ${HEADER_WORDS.manual}`);
    await expectNoAxeFindings(page);

    await press(page, generateButton(page));
    await press(page, list(page).getByRole('button', { name: LIST_WORDS.dialog }));
    await expect(list(page)).toBeHidden();
    await expect(header(page)).toContainText(`${HEADER_WORDS.workflow} ${HEADER_WORDS.dialog}`);
    // The question still open, the views card, comes first.
    await expect(card(page)).toBeVisible();
    await expect(card(page)).toHaveAttribute('data-step', /.+/);
    // Skipped in Firefox: the test tools crash there, not the page. Playwright's Firefox
    // (159) kills the page's process (signal 11) when page code reads a dialog's
    // `ariaLabelledByElements` after Playwright's own script has worked out that dialog's
    // name, as `list(page)` above does for the open card. axe reads it for its
    // aria-dialog-name rule. Reproduced with no wizard code: a bare page holding one
    // `role="dialog"` named by two `aria-labelledby` ids, one `getByRole('dialog', { name })`
    // count, then `page.evaluate` reading the property. The wizard's page itself is quiet in
    // this state (no loop, 283 elements). The same card is scanned in Firefox by the gate tests below.
    if (test.info().project.name !== 'firefox') await expectNoAxeFindings(page);
  });

  test('Edit as text: the document, a text that is not JSON, a refused document, Cancel', async ({ page }) => {
    await openAt(page, 'g-finished');
    await press(page, card(page).getByRole('button', { name: FINISHED.close, exact: true }));
    await openPanel(page);
    const box = panel(page).getByRole('textbox', { name: TEXT_WORDS.box });
    expect(JSON.parse(await box.inputValue())).toEqual(FINISHED_DOC);
    await expect(panel(page)).toContainText(TEXT_WORDS.warning);
    const apply = panel(page).getByRole('button', { name: TEXT_WORDS.apply });
    await expect(apply).not.toHaveAttribute('aria-disabled');
    await expectNoAxeFindings(page);

    await retype(page, '{ "app": ');
    await expect(panel(page).getByText(TEXT_WORDS.notJson)).toBeVisible();
    await expect(apply).toHaveAttribute('aria-disabled', 'true');
    await press(page, apply);
    await expect(panel(page)).toBeVisible();
    await expectNoAxeFindings(page);

    // A document the check refuses: each record with its path, and nothing applied.
    const wrong = finishedWith((doc) => {
      (doc.dataTypes![0] as { cardinality: string }).cardinality = 'many';
    });
    await tabTo(page, box);
    await retype(page, JSON.stringify(wrong, null, 2));
    await expect(panel(page).getByText(TEXT_WORDS.notJson)).toBeHidden();
    await press(page, apply);
    const errors = panel(page).getByRole('alert');
    await expect(errors).toContainText(TEXT_WORDS.errorsHeading);
    await expect(errors.getByRole('listitem').first()).toContainText('dataTypes[0].cardinality');
    await expect(panel(page)).toBeVisible();
    await expectNoAxeFindings(page);

    await press(page, panel(page).getByRole('button', { name: TEXT_WORDS.cancel }));
    await expect(panel(page)).toBeHidden();
    await expect(header(page).getByRole('button', { name: HEADER_WORDS.menu })).toBeFocused();
    await expect(page.locator('.is-dangling')).toHaveCount(0);
    await expect(generateButton(page)).not.toHaveAttribute('aria-disabled');
  });

  test('an applied text deletes a component: its requirement is marked, and the gate’s card finishes the app', async ({ page }) => {
    const expected = gateCardAfter({ kind: 'component', id: 'c-add' });
    await applyFromFinished(
      page,
      finishedWith((doc) => {
        doc.components = doc.components.filter((c) => c.id !== 'c-add');
        doc.views[0]!.componentIds = doc.views[0]!.componentIds.filter((id) => id !== 'c-add');
      }),
    );
    await expect(tile(page, 'c-add')).toHaveCount(0);
    const requirement = page.locator('#requirements-list > li[data-id="r1"]');
    await expect(requirement).toHaveClass(/is-dangling/);
    await expect(page.locator('#generate')).toContainText(`1 ${MARK_WORDS.count(1)}`);
    await expectNoAxeFindings(page);

    await press(page, generateButton(page));
    await press(page, list(page).getByRole('button', { name: LIST_WORDS.dialog }));
    await expect(card(page).getByRole('heading', { name: expected.prompt })).toBeVisible();
    await expect(card(page)).toContainText(expected.quote!.text);
    await expect(card(page)).toContainText(expected.title);
    await expectNoAxeFindings(page);

    await pick(page, 'It’s already covered');
    await press(page, card(page).getByRole('button', { name: expected.button, exact: true }));
    await expect(card(page).getByRole('heading', { name: FINISHED.heading })).toBeVisible();
    await expect(page.locator('.is-dangling')).toHaveCount(0);
  });

  test('an applied text deletes a data type: “Fix it by hand” goes to the component in the manual workflow', async ({ page }) => {
    const expected = gateCardAfter({ kind: 'dataType', id: 'dt-item' });
    await applyFromFinished(
      page,
      finishedWith((doc) => {
        doc.dataTypes = [];
      }),
    );
    await expect(tile(page, 'c-list')).toHaveClass(/is-dangling/);
    await press(page, generateButton(page));
    await expect(list(page).getByRole('heading', { level: 3 })).toHaveText([LIST_WORDS.groups.requirements, LIST_WORDS.groups.components]);
    await press(page, list(page).getByRole('button', { name: LIST_WORDS.dialog }));
    // Its requirements' data questions come first; skipped, the gate asks.
    for (let i = 0; i < expected.skipped; i++) {
      await expect(card(page).getByRole('heading', { name: /^What saved information does/ })).toBeVisible();
      await press(page, card(page).getByRole('button', { name: CARD_WORDS.skip, exact: true }));
    }
    await expect(card(page).getByRole('heading', { name: expected.prompt })).toBeVisible();
    await pick(page, 'Fix it by hand');
    await press(page, card(page).getByRole('button', { name: expected.button, exact: true }));
    await expect(card(page)).toBeHidden();
    await expect(header(page)).toContainText(`${HEADER_WORDS.workflow} ${HEADER_WORDS.manual}`);
    const target = expected.place as { item: string };
    await expect(tile(page, target.item)).toBeFocused();
    await expectNoAxeFindings(page);
  });
});
