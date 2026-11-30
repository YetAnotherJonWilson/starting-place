/**
 * The manual workflow and layout editing (task F), by keys alone:
 *
 * - a small app built entirely by hand from its name, until nothing is incomplete: a
 *   requirement (its sentence and kind), a data type (T8's name card, T9's field cards), its
 *   cardinality on the data type's form, a component (its name, T12's realization card), a
 *   page, and the component placed on it;
 * - a component moved by keys (ui-29): picked up with Enter, the solid strip moved with the
 *   arrows, on into the next page, dropped with Enter, each step read out; Esc puts it back;
 * - the layout's own controls: "+ col" and its ghost stretched over two rows by keys, "+ row",
 *   the slot's × asking before it takes a component off the page;
 * - the lock band: an edit at one size copies to the sizes in the band, an edge narrowed by keys;
 * - the out-of-loop events: a new line of thought goes back to the dialog's first question.
 *
 * Every word looked for comes from the templates' runs, or from the words modules the page
 * uses, read in Node.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { incomplete } from '../src/engine/door';
import { Engine, type EngineSnapshot } from '../src/engine/engine';
import { catalogById, type Card, type CardAnswer } from '../src/templates';
import { EVENTS } from '../src/ui/adding-words';
import { withoutLook } from '../src/ui/forms/look';
import { LAYOUT, LOCK, MOVE } from '../src/ui/layout/words';
import { answerCard, dialog, tabKey } from './support/cards';
import { atEachWidth, expectNoAxeFindings, openAt } from './support/helpers';
import { onPhone, openPanel } from './support/phone';

const asking = { routed: false };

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
const said = (page: Page): Locator => page.locator('.layout-said');
const tile = (page: Page, id: string): Locator => page.locator(`#components .map-tile[data-component-id="${id}"]`);
const inst = (page: Page, id: string): Locator => page.locator(`#views .inst[data-c="${id}"]`);

/** A step of a run: its card, from the template in Node. */
function card(id: string, doc: EngineSnapshot['doc'], session: Engine['session'], target: string, given: CardAnswer[]): Card {
  const step = catalogById.get(id as never)!.run!({ doc, session, target, asking }, given);
  if (!('card' in step)) throw new Error(`${id} has no card here`);
  return step.card;
}

/** On a phone, where the toggle starts at mobile (§ 1 item 12), shows the tablet layout these checks edit. */
async function showTablet(page: Page): Promise<void> {
  if (!onPhone(page)) return;
  await page.locator('#views .devtoggle button[data-device="tablet"]').press('Enter');
  await expect(page.locator('#views .devtoggle button[data-device="tablet"]')).toHaveClass(/\bon\b/);
}

/** The grocery list finished, then "Change something": the manual workflow. */
async function openManual(page: Page): Promise<void> {
  await openAt(page, 'f-grocery-done');
  await activate(page, dialog(page).getByRole('button', { name: 'Change something', exact: true }));
  await expect(header(page)).toContainText('manual');
}

atEachWidth(() => {
  test('a small app built entirely by hand, until nothing is incomplete', async ({ page }) => {
    await openAt(page, 'f-named');
    await activate(page, dialog(page).getByRole('button', { name: 'Exit to manual', exact: true }));
    await expect(header(page)).toContainText('manual');
    await expectNoAxeFindings(page);

    // A requirement: its sentence and kind; the hand-made answer comes with it.
    const sentence = 'Keep a list of books I have read';
    await openPanel(page, 'Requirements');
    await tabUntil(page, page.locator('.add-requirement').getByRole('textbox', { name: 'Requirement', exact: true }));
    await page.keyboard.type(sentence);
    await page.keyboard.press('Enter');
    await expect(page.locator('#requirements-list > li')).toContainText([sentence]);
    await expect(page.locator('#answers-list > li')).toContainText([sentence]);

    // A data type kept for it: T8's name card, then T9's field cards.
    await openPanel(page, 'App diagram');
    await activate(page, page.locator('.add-type').getByRole('button', { name: 'Add', exact: true }));
    const trial = Engine.load(await pageSnapshot(page));
    trial.session.draftDataType = { forRequirementId: 'r1' };
    await answerCard(page, card('T8', trial.doc, trial.session, 'r1', []), { name: 'Book' });
    catalogById.get('T8')!.mutate(trial.doc, trial.session, { name: 'Book' }, 'r1');
    const field: CardAnswer[] = [{ fieldName: 'title' }, { fieldType: 'text' }, { required: true }];
    for (let i = 0; i < field.length; i++) {
      if (i === 1) await expectNoAxeFindings(page);
      await answerCard(page, card('T9', trial.doc, trial.session, 'dt1', field.slice(0, i)), field[i]!);
    }
    catalogById.get('T9')!.mutate(trial.doc, trial.session, { fieldName: 'title', fieldType: 'text', required: true }, 'dt1');
    await answerCard(page, card('T9', trial.doc, trial.session, 'dt1', []), { done: true });
    await expect(page.locator('#data [data-type-id="dt1"]')).toBeFocused();

    // Whether a person keeps several, on the data type's form.
    await page.keyboard.press('Enter');
    const form = page.locator('.type-form');
    await activate(page, form.getByRole('button', { name: 'Several', exact: true }));
    await activate(page, form.getByRole('button', { name: 'Save', exact: true }));
    await expect(form).toBeHidden();

    // A component that builds it: its name, then its realization card.
    await tabUntil(page, page.locator('.add-component').getByRole('textbox', { name: 'Name', exact: true }));
    await page.keyboard.type('Book list');
    await page.keyboard.press('Enter');
    const withC = Engine.load(await pageSnapshot(page));
    const look: CardAnswer[] = [{ realization: { realization: 'componentType', componentType: 'list' } }, { fit: 'fits' }];
    const bare = withoutLook(withC.doc, 'c1');
    await answerCard(page, card('T12', bare, withC.session, 'c1', []), look[0]!);
    await expectNoAxeFindings(page);
    await answerCard(page, card('T12', bare, withC.session, 'c1', look.slice(0, 1)), look[1]!);
    await expect(tile(page, 'c1')).toHaveAttribute('data-kind', 'list');

    // A page, from the "+" after the tabs.
    await activate(page, page.getByRole('button', { name: 'Add a view', exact: true }));
    await page.keyboard.type('Home');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('tab', { name: 'Home', exact: true })).toBeFocused();

    // The component placed on it, by keys.
    await tabUntil(page, tile(page, 'c1'), true);
    await page.keyboard.press('Enter');
    await expect(page.locator('.land.cur')).toHaveText(MOVE.landsHere);
    await expectNoAxeFindings(page);
    await page.keyboard.press('Enter');
    await expect(inst(page, 'c1')).toBeFocused();

    const snap = await pageSnapshot(page);
    expect(incomplete(Engine.load(snap))).toEqual([]);
    await expect(page.locator('#generate').getByRole('button', { name: 'Generate', exact: true })).not.toHaveAttribute('aria-disabled', 'true');
    await expectNoAxeFindings(page);
  });

  test('a component moved by keys: within a page, past its end into the next, and put back', async ({ page }) => {
    await openManual(page);
    // Home (v2) holds c1 then c2; the details page (v1) holds c3.
    await page.getByRole('tab', { name: 'Home', exact: true }).click();
    await showTablet(page);
    await activate(page, inst(page, 'c1'));
    await expect(inst(page, 'c1')).toHaveAttribute('data-held', MOVE.pickedUp);
    await expect(page.locator('.movebar')).toContainText(MOVE.lineKeys);
    await expect(said(page)).toHaveText(/Add an item to my list picked up\. 1 place in Home\. Below What is on my list in Home\./);
    await expectNoAxeFindings(page);
    await page.keyboard.press('Enter');
    await expect(said(page)).toHaveText(MOVE.saidPut('Add an item to my list', 'below What is on my list in Home'));
    let snap = await pageSnapshot(page);
    expect(snap.doc.views[1]!.layout!.tablet).toEqual([[{ componentId: 'c2' }], [{ componentId: 'c1' }]]);
    expect(snap.doc.views[1]!.layout!.desktop).toEqual([[{ componentId: 'c1' }], [{ componentId: 'c2' }]]);
    await expect(inst(page, 'c1')).toBeFocused();

    // Picked up again, the arrow moves past Home's last place into the next page, whose tab opens.
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('tab', { name: 'Grocery item details', exact: true })).toHaveAttribute('aria-selected', 'true');
    await expect(said(page)).toHaveText('Above Grocery item details in Grocery item details.');
    // Esc puts it back where it was, with nothing changed.
    await page.keyboard.press('Escape');
    await expect(said(page)).toHaveText(MOVE.saidPutBack('Add an item to my list'));
    await expect(page.getByRole('tab', { name: 'Home', exact: true })).toHaveAttribute('aria-selected', 'true');
    await expect(inst(page, 'c1')).toBeFocused();
    expect((await pageSnapshot(page)).doc.views).toEqual(snap.doc.views);

    // Into the other page: it leaves Home at every size.
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    snap = await pageSnapshot(page);
    expect(snap.doc.views[0]!.componentIds).toEqual(['c3', 'c1']);
    expect(snap.doc.views[1]!.componentIds).toEqual(['c2']);
    expect(snap.doc.views[1]!.layout!.desktop).toEqual([[{ componentId: 'c2' }]]);
  });

  test('"+ col" with its ghost, "+ row", and the slot × asking first', async ({ page }) => {
    await openManual(page);
    await page.getByRole('tab', { name: 'Home', exact: true }).click();
    await showTablet(page);
    // A new column at the first row's right, stretched over two rows by keys.
    await activate(page, page.getByRole('button', { name: LAYOUT.addColumnLabel }).first());
    const handle = page.locator('#views .spanh');
    await expect(handle).toBeFocused();
    await expect(page.locator('#views .ghost')).toContainText(LAYOUT.ghostHelp);
    await expectNoAxeFindings(page);
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('#views .spanh')).toHaveAccessibleName(LAYOUT.ghostKeys(2));
    await page.keyboard.press('Enter');
    let snap = await pageSnapshot(page);
    expect(snap.doc.views[1]!.layout!.tablet).toEqual([[{ rows: [[{ componentId: 'c1' }], [{ componentId: 'c2' }]] }, {}]]);
    expect(snap.doc.views[1]!.layout!.mobile).toEqual([[{ componentId: 'c1' }], [{ componentId: 'c2' }]]);

    // "+ row" at the bottom.
    await activate(page, page.getByRole('button', { name: LAYOUT.addRowLabel, exact: true }));
    snap = await pageSnapshot(page);
    expect(snap.doc.views[1]!.layout!.tablet).toHaveLength(2);

    // The × on a slot holding components asks first; Keep takes nothing; Remove takes them off the page.
    const firstX = page.locator('#views .slot[data-path=\'[[0,0]]\'] > .slot-x');
    await activate(page, firstX);
    // Scanned before any query by role: in Firefox (Playwright 1.65) a role query on the
    // confirm makes the next axe scan crash the page (as `b5-views.spec.ts` notes for the lane).
    await page.waitForFunction(() => document.querySelector('#views .del-confirm') !== null);
    await expectNoAxeFindings(page);
    // After the scan, found by CSS alone, its name checked inside the page.
    const confirm = page.locator('#views .del-confirm');
    expect(
      await confirm.evaluate((el) => [document.getElementById(el.getAttribute('aria-labelledby') ?? '')?.textContent, el.getAttribute('role'), el.textContent]),
    ).toEqual([LAYOUT.askRemove(2, true), 'group', `${LAYOUT.askRemove(2, true)}${LAYOUT.removeNote}${LAYOUT.remove}${LAYOUT.keep}`]);
    expect(await page.evaluate(() => document.activeElement?.textContent)).toBe(LAYOUT.keep);
    await page.keyboard.press('Escape');
    await expect(confirm).toHaveCount(0);
    await expect(firstX).toBeFocused();
    await page.keyboard.press('Enter');
    await activate(page, page.locator('#views .del-confirm .button.warn'));
    snap = await pageSnapshot(page);
    expect(snap.doc.views[1]!.componentIds).toEqual([]);
    expect(snap.doc.views[1]!.layout!.desktop).toEqual([]);
    expect(incomplete(Engine.load(snap)).filter((r) => r.case === 'not-placed').map((r) => r.item.id)).toEqual(['c1', 'c2']);
  });

  test('the lock band: an edit copies to the sizes in the band; an edge narrows it by keys', async ({ page }) => {
    await openManual(page);
    await page.getByRole('tab', { name: 'Home', exact: true }).click();
    await showTablet(page);
    const lock = page.getByRole('button', { name: LOCK.label });
    await activate(page, lock);
    await expect(lock).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#views .vh .dev')).toContainText(LOCK.lockedWith(['desktop', 'mobile']));
    // The right edge pulled in by one: tablet and desktop stay locked, mobile has its own.
    await activate(page, page.getByRole('button', { name: LOCK.rightEdge }));
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Enter');
    await expect(said(page)).toHaveText(LOCK.saidBand(['desktop', 'tablet']));
    await expect(page.locator('#views .vh .dev')).toContainText(LOCK.lockedWith(['desktop']));
    await expectNoAxeFindings(page);
    await activate(page, page.getByRole('button', { name: LAYOUT.addRowLabel, exact: true }));
    const snap = await pageSnapshot(page);
    const layout = snap.doc.views[1]!.layout!;
    expect(layout.desktop).toEqual(layout.tablet);
    expect(layout.tablet).toHaveLength(3);
    expect(layout.mobile).toHaveLength(2);
  });

  test('a new line of thought goes back to the dialog, which asks for it', async ({ page }) => {
    await openManual(page);
    await openPanel(page, 'Answers');
    await activate(page, page.getByRole('button', { name: EVENTS.newThought }));
    await expect(header(page)).toContainText('dialog');
    const snap = await pageSnapshot(page);
    const asked = Engine.load(snap).nextQuestion()!;
    expect(asked.templateId).toBe('T2');
    await expect(dialog(page).getByRole('heading', { name: card('T2', snap.doc, Engine.load(snap).session, '', []).prompt })).toBeVisible();
  });
});
