/**
 * Task 15: the first path. The page opens on the workspace with a dialog card; the real
 * engine asks its first three questions, each answered through the page by keys alone, and
 * the path ends when the third answer shows as a card in the Answers list
 * (`builder/ui-spec.md` § 5 item 5 points 2 and 3, in appspec-design).
 *
 * Run by Playwright in Chromium, Firefox and WebKit, at 360px and 1440px (`npm run check`).
 * The rest of the Done check, `npm run check` exiting 0 in all three browsers, is the
 * reviewer's to run.
 *
 * Every word a test looks for comes from the engine, read here in Node from a
 * `DriverSession` given the same answers, so no question's words are typed into this file
 * either. The answers: the first choice of the first question; the first choice of the
 * second with the name below; the sentence below for the third.
 *
 * How each control is found, by role and label:
 * - the card: the one element of role `dialog`;
 * - an option: role `radio`, its name starting with the choice's label (a second line may
 *   follow it in the name, or be its description);
 * - the name: role `textbox`, named by the engine's part label for `name` ("Name");
 * - the third question's text box: role `textbox`, named by the third question's prompt
 *   (a visible choice: neither the spec nor the mockup gives this box a label; scenario D
 *   of `ui-09`, the box this one takes its look from, has none but the question above it);
 * - the buttons: role `button`, named "Next", or the label the question gives
 *   ("Open the workspace" on the second card);
 * - the Answers list: role `list`, named by its heading, "Answers" (`ui-04`); the answer
 *   card is one of its list items.
 *
 * Keys. Tab moves focus; in WebKit Option-Tab (Alt+Tab here), which is how Safari reaches
 * buttons and radio buttons by keys, plain Tab reaching only text fields. Space picks an
 * option, typing fills a box, Enter presses a button.
 *
 * The snapshot. The page's entry module, `/src/ui/main.ts`, exports `snapshot()`, which
 * returns the browser session's snapshot (`BrowserSession.snapshot()`, `src/ui/session.ts`).
 * The test imports the module the page already loaded, in the page, and calls it; nothing
 * on the page shows it.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { DriverSession } from '../src/driver/driver';
import type { AskedQuestion, EngineSnapshot } from '../src/engine/engine';
import { atEachWidth, expectNoAxeFindings } from './support/helpers';

const APP_NAME = 'Reading Log';
const SENTENCE = 'I want to record each book I finish, with the date and a line about it';

/** The engine's three questions and the answers given, through the headless driver. */
interface Expected {
  questions: [AskedQuestion, AskedQuestion, AskedQuestion];
  /** The document a `DriverSession` holds after the three answers. */
  doc: EngineSnapshot['doc'];
}

function expected(): Expected {
  const driver = DriverSession.start();
  const first = driver.question();
  if (first?.choices?.[0] === undefined) throw new Error('the engine gives no first question with choices');
  expect(driver.answer(first.choices[0].value)).toEqual({ accepted: true });
  const second = driver.question();
  if (second?.choices?.[0] === undefined) throw new Error('the engine gives no second question with choices');
  expect(driver.answer({ ...(second.choices[0].value as object), name: APP_NAME })).toEqual({ accepted: true });
  const third = driver.question();
  if (third === undefined) throw new Error('the engine gives no third question');
  expect(driver.answer({ text: SENTENCE })).toEqual({ accepted: true });
  return { questions: [first, second, third], doc: driver.state().snapshot.doc };
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** An option on the card, found by role and by its label at the start of its name. */
function option(card: Locator, label: string): Locator {
  return card.getByRole('radio', { name: new RegExp(`^\\s*${escapeRegExp(label)}`) });
}

function card(page: Page): Locator {
  return page.getByRole('dialog');
}

function answersList(page: Page): Locator {
  return page.getByRole('list', { name: 'Answers' });
}

/** The key that moves focus to the next control, buttons and radio buttons included. */
function tabKey(): string {
  return test.info().project.name === 'webkit' ? 'Alt+Tab' : 'Tab';
}

/** Moves focus by Tab alone until `target` has it; fails when forty presses do not get there. */
async function tabTo(page: Page, target: Locator): Promise<void> {
  await expect(target).toBeVisible();
  for (let presses = 0; presses < 40; presses++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press(tabKey());
  }
  throw new Error(`Tab never reached ${target.toString()}`);
}

async function focusIsInside(container: Locator): Promise<boolean> {
  return container.evaluate((el) => el.contains(document.activeElement));
}

/** The four states the walk passes: the three cards, then the end. */
type State = 'first card' | 'second card' | 'third card' | 'the end';

/**
 * Walks the path from a fresh start by keys alone, calling `at` at each of the four states
 * once the state is on the page.
 */
async function walk(page: Page, exp: Expected, at: (state: State) => Promise<void> = async () => {}): Promise<void> {
  const [first, second, third] = exp.questions;
  await page.goto('/build');

  const dialog = card(page);
  await expect(dialog).toContainText(first.prompt);
  await at('first card');
  await tabTo(page, option(dialog, first.choices![0]!.label));
  await page.keyboard.press('Space');
  await tabTo(page, dialog.getByRole('button', { name: 'Next', exact: true }));
  await page.keyboard.press('Enter');

  await expect(dialog).toContainText(second.prompt);
  await at('second card');
  await tabTo(page, option(dialog, second.choices![0]!.label));
  await page.keyboard.press('Space');
  await tabTo(page, dialog.getByRole('textbox', { name: second.partLabels!.name!, exact: true }));
  await page.keyboard.type(APP_NAME);
  await tabTo(page, dialog.getByRole('button', { name: second.buttonLabel!, exact: true }));
  await page.keyboard.press('Enter');

  await expect(dialog).toContainText(third.prompt);
  await at('third card');
  await tabTo(page, dialog.getByRole('textbox', { name: third.prompt, exact: true }));
  await page.keyboard.type(SENTENCE);
  await tabTo(page, dialog.getByRole('button', { name: 'Next', exact: true }));
  await page.keyboard.press('Enter');

  await expect(answersList(page).getByRole('listitem').filter({ hasText: SENTENCE })).toHaveCount(1);
  await at('the end');
}

/** The browser session's snapshot, read from the page's entry module. */
async function pageSnapshot(page: Page): Promise<EngineSnapshot> {
  return page.evaluate(async () => {
    const entry: string = '/src/ui/main.ts';
    const mod = await import(/* @vite-ignore */ entry);
    return JSON.parse(JSON.stringify(mod.snapshot())) as EngineSnapshot;
  });
}

atEachWidth((width) => {
  test('the page opens with a dialog card showing the prompt of the engine’s first question, and focus is inside the card', async ({
    page,
  }) => {
    const exp = expected();
    await page.goto('/build');
    const dialog = card(page);
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(exp.questions[0].prompt);
    await expect.poll(() => focusIsInside(dialog), { message: 'focus is inside the card' }).toBe(true);
  });

  test('each choice the engine’s first and second questions give is an option on its card', async ({ page }) => {
    const exp = expected();
    const [first, second] = exp.questions;
    expect(first.choices?.length, 'the first question gives choices').toBeGreaterThan(0);
    expect(second.choices?.length, 'the second question gives choices').toBeGreaterThan(0);
    await walk(page, exp, async (state) => {
      const question = state === 'first card' ? first : state === 'second card' ? second : undefined;
      if (question === undefined) return;
      for (const choice of question.choices!) {
        await expect(option(card(page), choice.label), `"${choice.label}" on the ${state}`).toHaveCount(1);
      }
    });
  });

  test('on the second card, the button cannot be used until a kind is chosen and a name is typed', async ({ page }) => {
    const exp = expected();
    const [first, second] = exp.questions;
    await page.goto('/build');
    const dialog = card(page);
    await tabTo(page, option(dialog, first.choices![0]!.label));
    await page.keyboard.press('Space');
    await tabTo(page, dialog.getByRole('button', { name: 'Next', exact: true }));
    await page.keyboard.press('Enter');
    await expect(dialog).toContainText(second.prompt);

    const button = dialog.getByRole('button', { name: second.buttonLabel!, exact: true });
    const name = dialog.getByRole('textbox', { name: second.partLabels!.name!, exact: true });
    await expect(button, 'nothing chosen, nothing typed').toBeDisabled();

    await tabTo(page, name);
    await page.keyboard.type(APP_NAME);
    await expect(button, 'a name typed, no kind chosen').toBeDisabled();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.press('Backspace');
    await expect(name).toHaveValue('');

    await tabTo(page, option(dialog, second.choices![0]!.label));
    await page.keyboard.press('Space');
    await expect(option(dialog, second.choices![0]!.label)).toBeChecked();
    await expect(button, 'a kind chosen, no name typed').toBeDisabled();

    await tabTo(page, name);
    await page.keyboard.type('   ');
    await expect(button, 'a kind chosen, only spaces typed').toBeDisabled();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type(APP_NAME);
    await expect(button, 'a kind chosen and a name typed').toBeEnabled();
    await expect(dialog, 'the second card is still the one shown').toContainText(second.prompt);
  });

  test('after the second card, the third card shows the prompt of the engine’s third question, with a text box found by role and label', async ({
    page,
  }) => {
    const exp = expected();
    const third = exp.questions[2];
    await walk(page, exp, async (state) => {
      if (state !== 'third card') return;
      await expect(card(page)).toContainText(third.prompt);
      await expect(card(page).getByRole('textbox', { name: third.prompt, exact: true })).toHaveCount(1);
    });
  });

  test('after a sentence is typed and Next is pressed, a card in the Answers list shows that sentence, word for word', async ({
    page,
  }) => {
    const exp = expected();
    await walk(page, exp);
    const item = answersList(page).getByRole('listitem').filter({ hasText: SENTENCE });
    await expect(item).toHaveCount(1);
    await expect(item).toContainText(SENTENCE);
  });

  test('the axe scan reports nothing at each of the four states: the three cards and the end', async ({ page }) => {
    const exp = expected();
    const scanned: State[] = [];
    await walk(page, exp, async (state) => {
      await expectNoAxeFindings(page);
      scanned.push(state);
    });
    expect(scanned).toEqual(['first card', 'second card', 'third card', 'the end']);
  });

  test.describe('with reduced motion on', () => {
    test.use({ contextOptions: { reducedMotion: 'reduce' } });

    test('the same walk reaches the same end: the sentence on a card in the Answers list, and the same document', async ({
      page,
    }) => {
      const exp = expected();
      expect(await page.evaluate(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true);
      await walk(page, exp);
      const item = answersList(page).getByRole('listitem').filter({ hasText: SENTENCE });
      await expect(item).toHaveCount(1);
      await expect(item).toBeVisible();
      await expect(item).toContainText(SENTENCE);
      await expect.poll(async () => getComputedOpacity(item), { message: 'the card has faded in fully' }).toBe('1');
      expect((await pageSnapshot(page)).doc).toEqual(exp.doc);
    });
  });

  if (width === 360) {
    test('at 360px the page does not scroll sideways at any of the four states', async ({ page }) => {
      const exp = expected();
      const checked: State[] = [];
      await walk(page, exp, async (state) => {
        const sizes = await page.evaluate(() => ({
          content: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth),
          visible: document.documentElement.clientWidth,
        }));
        expect(sizes.content, `no sideways scroll at the ${state}`).toBeLessThanOrEqual(sizes.visible);
        checked.push(state);
      });
      expect(checked).toEqual(['first card', 'second card', 'third card', 'the end']);
    });
  }

  test('the document in the session’s snapshot at the end equals the document a DriverSession holds after the same three answers', async ({
    page,
  }) => {
    const exp = expected();
    await walk(page, exp);
    expect((await pageSnapshot(page)).doc).toEqual(exp.doc);
  });
});

/** The card's opacity, and that of every element around it up to the page. */
async function getComputedOpacity(item: Locator): Promise<string> {
  return item.evaluate((el) => {
    let product = 1;
    for (let node: Element | null = el; node !== null; node = node.parentElement) {
      product *= Number(getComputedStyle(node).opacity);
    }
    return String(product);
  });
}
