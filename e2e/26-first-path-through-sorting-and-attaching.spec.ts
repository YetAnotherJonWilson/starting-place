/**
 * The first path through sorting, wording and attaching (`builder/ui-spec.md` § 1 item 15,
 * scenarios D, H, I, J and K of `mockups/ui-09-question-cards.html`, in appspec-design):
 * from the opening question to T7 ("Is this a thing you keep several of?"), the first
 * question of the new data type, whose card shows. Two walks, by keys alone:
 *
 * - kept whole: an answer sorted with the "Both" way out, kept as the two requirements,
 *   each worded (T5 then T4), then saved information attached to the read (T6);
 * - broken down: an answer sorted in two cards, with Back from the second to the first,
 *   broken into two pieces on the pieces card, then saved information attached (T6).
 *
 * Every word a test looks for comes from the engine: each card is read in Node from a
 * `DriverSession` given the same card answers, through each question's run.
 *
 * Keys: Tab (Alt+Tab in WebKit) moves focus; in a list of choices the arrow keys move the
 * pick, Space picks the first; typing fills a box; Enter presses a button.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { DriverSession } from '../src/driver/driver';
import type { EngineSnapshot } from '../src/engine/engine';
import type { Card, CardAnswer, ChoiceControl } from '../src/templates';
import { atEachWidth, expectNoAxeFindings } from './support/helpers';

const KEPT = 'Pick a saved recipe and start its timer';
const BROKEN = 'Add things to my list, and clear the ticked ones at the end';

/** The card answers of each walk, question by question. */
const OPENING: CardAnswer[][] = [[{ fit: 'core' }], [{ name: 'Grocery list', description: '', archetype: 'do-led' }]];
const KEPT_ANSWERS: CardAnswer[][] = [
  ...OPENING,
  [{ text: KEPT }],
  [{ saved: 'both' }],
  [{ mode: 'one' }],
  [{ description: 'a saved recipe' }],
  [{ description: 'start its timer' }],
  [{ pick: { choice: 'new' } }],
];
const BROKEN_ANSWERS: CardAnswer[][] = [
  ...OPENING,
  [{ text: BROKEN }],
  [{ saved: 'yes' }, { who: 'user' }],
  [
    { mode: 'several' },
    {
      pieces: [
        { entry: 'new', description: 'add things to my list', type: 'do-data' },
        { entry: 'new', description: 'clear the ticked items', type: 'do-data' },
      ],
    },
  ],
  [{ pick: { choice: 'new' } }],
];

interface Planned {
  /** Each question's cards, in order. */
  cards: Card[][];
  doc: EngineSnapshot['doc'];
  /** The question the walk ends on. */
  last: string;
  /** Its question as its first card asks it. */
  lastPrompt: string;
}

/** Each card the walk meets, and the document at its end, from the headless driver. */
function plan(answers: CardAnswer[][]): Planned {
  const driver = DriverSession.start();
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
  const last = driver.question();
  const first = last?.run?.([]);
  const lastPrompt = first !== undefined && 'card' in first ? first.card.prompt : '';
  return { cards, doc: driver.state().snapshot.doc, last: last?.templateId ?? 'none', lastPrompt };
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function dialog(page: Page): Locator {
  return page.getByRole('dialog');
}

function option(card: Locator, label: string): Locator {
  return card.getByRole('radio', { name: new RegExp(`^\\s*${escapeRegExp(label)}`) });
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
  const target = option(card, label);
  await expect(target).toHaveCount(1);
  const radios = card.getByRole('radio');
  const stop = (await radios.evaluateAll((els) => {
    const enabled = els.filter((el) => !(el as HTMLInputElement).disabled) as HTMLInputElement[];
    return enabled.findIndex((el) => el.checked) === -1 ? 0 : enabled.findIndex((el) => el.checked);
  })) as number;
  await tabTo(page, card.locator('input[type="radio"]:not([disabled])').nth(stop));
  for (let presses = 0; presses < 12; presses++) {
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

/** Replaces the words of a box by keys. */
async function retype(page: Page, box: Locator, words: string): Promise<void> {
  await tabTo(page, box);
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type(words);
  await expect(box).toHaveValue(words);
}

function choiceOf(card: Card): ChoiceControl {
  const control = card.controls.find((c) => c.kind === 'choice');
  if (control?.kind !== 'choice') throw new Error(`card ${card.step} has no choice list`);
  return control;
}

/** The label of the row whose value is `value` on a card's choice list. */
function labelOf(card: Card, value: unknown): string {
  for (const section of choiceOf(card).sections) {
    for (const o of section.options) if (JSON.stringify(o.value) === JSON.stringify(value)) return o.label;
  }
  throw new Error(`no row with ${JSON.stringify(value)} on ${card.step}`);
}

/** The card on the page shows this card's question and its counter. */
async function expectCard(page: Page, card: Card): Promise<void> {
  await expect(dialog(page).getByRole('heading', { name: card.prompt, exact: true })).toBeVisible();
  if (card.counter !== undefined) await expect(dialog(page)).toContainText(card.counter);
  if (card.quote !== undefined) await expect(dialog(page)).toContainText(card.quote.text);
}

type At = (state: string) => Promise<void>;

/** The two opening cards and the first answer's box. */
async function opening(page: Page, p: Planned, sentence: string, at: At): Promise<void> {
  // A new app each walk: the app a walk before kept in the browser is cleared, from a page
  // with no builder, so none is written back as the page goes.
  await page.goto('/nowhere');
  await page.evaluate(() => localStorage.clear());
  await page.goto('/build');
  const [[fit], [nameAndKind], [intent]] = p.cards as [[Card], [Card], [Card]];
  await expectCard(page, fit);
  await at('the opening question');
  await pick(page, labelOf(fit, 'core'));
  await press(page, fit.button);

  await expectCard(page, nameAndKind);
  await at('name and kind');
  await tabTo(page, dialog(page).getByRole('textbox', { name: 'Name', exact: true }));
  await page.keyboard.type('Grocery list');
  await pick(page, labelOf(nameAndKind, 'do-led'));
  await press(page, nameAndKind.button);

  await expectCard(page, intent);
  await at('the first answer');
  await tabTo(page, dialog(page).getByRole('textbox', { name: intent.prompt, exact: true }));
  await page.keyboard.type(sentence);
  await press(page, intent.button);
}

/** Ends at the walk's last question, its first card shown. */
async function theEnd(page: Page, p: Planned, at: At): Promise<void> {
  await expect(dialog(page).getByRole('heading', { name: p.lastPrompt, exact: true })).toBeVisible();
  await at('the end');
}

async function walkKept(page: Page, p: Planned, at: At = async () => {}): Promise<void> {
  await opening(page, p, KEPT, at);
  const [, , , [sort], [granularity], [showWords], [doWords], [attach]] = p.cards as Card[][] as [
    unknown, unknown, unknown, [Card], [Card], [Card], [Card], [Card],
  ];
  await expectCard(page, sort);
  await at('sorting the answer');
  await pick(page, labelOf(sort, 'both'));
  await press(page, sort.button);

  await expectCard(page, granularity);
  await at('keeping it as the two');
  await pick(page, labelOf(granularity, 'one'));
  await press(page, granularity.button);

  await expectCard(page, showWords);
  await at('wording what the app shows');
  await retype(page, dialog(page).getByRole('textbox', { name: showWords.prompt, exact: true }), 'a saved recipe');
  await press(page, showWords.button);

  await expectCard(page, doWords);
  await at('wording the action');
  await retype(page, dialog(page).getByRole('textbox', { name: doWords.prompt, exact: true }), 'start its timer');
  await press(page, doWords.button);

  await expectCard(page, attach);
  await at('attaching saved information');
  await pick(page, labelOf(attach, { choice: 'new' }));
  await press(page, attach.button);
  await theEnd(page, p, at);
}

async function walkBroken(page: Page, p: Planned, at: At = async () => {}): Promise<void> {
  await opening(page, p, BROKEN, at);
  const [, , , [saved, who], [granularity, pieces], [attach]] = p.cards as Card[][] as [
    unknown, unknown, unknown, [Card, Card], [Card, Card], [Card],
  ];
  await expectCard(page, saved);
  await at('sorting, card 1');
  await pick(page, labelOf(saved, 'yes'));
  await press(page, saved.button);

  await expectCard(page, who);
  await at('sorting, card 2');
  // Back returns to the first card with its answer shown.
  await press(page, 'Back');
  await expectCard(page, saved);
  await expect(option(dialog(page), labelOf(saved, 'yes'))).toBeChecked();
  await press(page, saved.button);
  await expectCard(page, who);
  await pick(page, labelOf(who, 'user'));
  await press(page, who.button);

  await expectCard(page, granularity);
  await at('one requirement or several');
  await pick(page, labelOf(granularity, 'several'));
  await press(page, granularity.button);

  await expectCard(page, pieces);
  await at('the pieces card, empty');
  const card = dialog(page);
  const done = card.getByRole('button', { name: /^No more pieces/ });
  await expect(done).toBeDisabled();
  const addRow = card.getByRole('group', { name: 'Add a piece' });
  const box = addRow.getByRole('textbox');
  await expect(box).toHaveValue(BROKEN);
  await retype(page, box, 'add things to my list');
  await tabTo(page, addRow.getByRole('button', { name: 'Add', exact: true }));
  await page.keyboard.press('Enter');
  await expect(box).toHaveValue(BROKEN);
  await retype(page, box, 'clear the ticked items');
  await tabTo(page, addRow.getByRole('button', { name: 'Add', exact: true }));
  await page.keyboard.press('Enter');
  const added = card.getByRole('list', { name: 'Pieces so far' }).getByRole('listitem');
  await expect(added).toHaveCount(2);
  await expect(added.first()).toContainText('add things to my list');
  await at('the pieces card, two pieces');
  await tabTo(page, done);
  await page.keyboard.press('Enter');
  await expect(done).toHaveAttribute('aria-pressed', 'true');
  await press(page, pieces.button);

  await expectCard(page, attach);
  await at('attaching saved information');
  await pick(page, labelOf(attach, { choice: 'new' }));
  await press(page, attach.button);
  await theEnd(page, p, at);
}

async function pageSnapshot(page: Page): Promise<EngineSnapshot> {
  return page.evaluate(async () => {
    const entry: string = '/src/ui/main.ts';
    const mod = await import(/* @vite-ignore */ entry);
    return JSON.parse(JSON.stringify(mod.snapshot())) as EngineSnapshot;
  });
}

/** The Requirements list, found also while its panel is closed on a phone (`src/ui/phone.ts`). */
function requirementsList(page: Page): Locator {
  return page.getByRole('list', { name: 'Requirements', includeHidden: true });
}

atEachWidth((width) => {
  test('kept whole: the walk ends at T7, and the document is the one the driver holds', async ({ page }) => {
    const p = plan(KEPT_ANSWERS);
    expect(p.last).toBe('T7');
    await walkKept(page, p);
    expect((await pageSnapshot(page)).doc).toEqual(p.doc);
  });

  test('kept whole: Requirements shows each requirement with its kind and answer, and the answer counts them', async ({ page }) => {
    const p = plan(KEPT_ANSWERS);
    await walkKept(page, p);
    const items = requirementsList(page).getByRole('listitem', { includeHidden: true });
    await expect(items).toHaveCount(2);
    await expect(items.nth(0)).toContainText('a saved recipe');
    await expect(items.nth(0)).toContainText('read · from answer 1');
    await expect(items.nth(1)).toContainText('start its timer');
    await expect(items.nth(1)).toContainText('use · from answer 1');
    await expect(page.getByRole('list', { name: 'Answers', includeHidden: true }).getByRole('listitem', { includeHidden: true })).toContainText('answer · 2 requirements');
  });

  test('broken down: Back within a run, the pieces card by keys, and the document is the one the driver holds', async ({ page }) => {
    const p = plan(BROKEN_ANSWERS);
    expect(p.last).toBe('T7');
    await walkBroken(page, p);
    expect((await pageSnapshot(page)).doc).toEqual(p.doc);
    const items = requirementsList(page).getByRole('listitem', { includeHidden: true });
    await expect(items).toHaveCount(2);
    await expect(items.nth(1)).toContainText('write · from answer 1');
  });

  test('the axe scan reports nothing at each state of both walks', async ({ page }) => {
    test.setTimeout(90_000);
    const scanned: string[] = [];
    const at: At = async (state) => {
      await expectNoAxeFindings(page);
      scanned.push(state);
    };
    await walkKept(page, plan(KEPT_ANSWERS), at);
    await walkBroken(page, plan(BROKEN_ANSWERS), at);
    expect(scanned).toHaveLength(19);
  });

  test.describe('with reduced motion on', () => {
    test.use({ contextOptions: { reducedMotion: 'reduce' } });

    test('both walks reach the same documents', async ({ page }) => {
      const kept = plan(KEPT_ANSWERS);
      await walkKept(page, kept);
      expect((await pageSnapshot(page)).doc).toEqual(kept.doc);
      const broken = plan(BROKEN_ANSWERS);
      await walkBroken(page, broken);
      expect((await pageSnapshot(page)).doc).toEqual(broken.doc);
    });
  });

  if (width === 1440) {
    test('a card about an answer sits beside that answer, and one about a requirement beside it', async ({ page }) => {
      const p = plan(KEPT_ANSWERS);
      const beside = async (item: Locator): Promise<void> => {
        // Measured once the card and the item have come to rest, not while either slides.
        await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
        const cardBox = (await dialog(page).boundingBox())!;
        const itemBox = (await item.boundingBox())!;
        expect(cardBox.x).toBeGreaterThanOrEqual(itemBox.x + itemBox.width);
      };
      await walkKept(page, p, async (state) => {
        if (state === 'sorting the answer') {
          await beside(page.getByRole('list', { name: 'Answers' }).getByRole('listitem').first());
        }
        if (state === 'wording what the app shows') await beside(requirementsList(page).getByRole('listitem').first());
      });
    });
  }

  if (width === 360) {
    test('at 360px the page does not scroll sideways at any state of either walk', async ({ page }) => {
      const at: At = async (state) => {
        const sizes = await page.evaluate(() => ({
          content: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth),
          visible: document.documentElement.clientWidth,
        }));
        expect(sizes.content, `no sideways scroll at ${state}`).toBeLessThanOrEqual(sizes.visible);
      };
      await walkKept(page, plan(KEPT_ANSWERS), at);
      await walkBroken(page, plan(BROKEN_ANSWERS), at);
    });
  }
});
