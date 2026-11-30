/**
 * Answers whatever card the page shows by keys alone, given the card (read in Node from the
 * engine's run) and the card answer to give it: Tab (Alt+Tab in WebKit) between controls,
 * the arrow keys and Space in a list of choices, typing in a box or a line, type-ahead in a
 * select, Enter on a button. A card answer that is a way out's value presses that way out.
 *
 * Covers the control kinds the whole-app walks meet: choice, tiles, line, box, way-out and a
 * form of many entries. A search is the caller's (it waits on stored responses).
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import type { Card, CardAnswer, ChoiceOption, Control, FormItem } from '../../src/templates';

export function dialog(page: Page): Locator {
  return page.getByRole('dialog');
}

export function tabKey(): string {
  return test.info().project.name === 'webkit' ? 'Alt+Tab' : 'Tab';
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Presses Tab until `target` has focus. */
export async function tabTo(page: Page, target: Locator): Promise<void> {
  await expect(target).toBeVisible();
  for (let presses = 0; presses < 60; presses++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press(tabKey());
  }
  throw new Error(`Tab never reached ${target.toString()}`);
}

/** The card is the one drawn: its question as the heading, its title and counter. */
export async function expectCard(page: Page, card: Card): Promise<void> {
  await expect(dialog(page).getByRole('heading', { name: card.prompt, exact: true })).toBeVisible();
  await expect(dialog(page)).toContainText(card.title);
  if (card.counter !== undefined) await expect(dialog(page)).toContainText(card.counter);
}

export async function press(page: Page, name: string): Promise<void> {
  await tabTo(page, dialog(page).getByRole('button', { name, exact: true }));
  await page.keyboard.press('Enter');
}

/** Picks the radio named `label` by keys: Tab into its group, then the arrows. */
async function pick(page: Page, label: string): Promise<void> {
  const card = dialog(page);
  const target = card.getByRole('radio', { name: new RegExp(`^\\s*${escapeRegExp(label)}\\s*$`) });
  await expect(target).toHaveCount(1);
  if (await target.isChecked()) return;
  const name = await target.getAttribute('name');
  const group = card.locator(`input[type="radio"][name="${name}"]:not([disabled])`);
  await tabTo(page, group.first());
  for (let presses = 0; presses < 20; presses++) {
    if (await target.evaluate((el) => el === document.activeElement)) break;
    await page.keyboard.press('ArrowDown');
  }
  if (!(await target.isChecked())) await page.keyboard.press('Space');
  await expect(target).toBeChecked();
}

/** Replaces what a line or box holds by keys, when it does not hold `text` already. */
async function retype(page: Page, box: Locator, text: string): Promise<void> {
  if ((await box.inputValue()) === text) return;
  await tabTo(page, box);
  await page.keyboard.press('ControlOrMeta+a');
  if (text === '') await page.keyboard.press('Backspace');
  else await page.keyboard.type(text);
  await expect(box).toHaveValue(text);
}

/**
 * Chooses a select's option by type-ahead: its label's first letter, pressed until the option
 * is chosen (a letter pressed again steps to the next option it starts). A space would open
 * the list. The browser's type-ahead keeps what was typed for about a second, so the walk
 * waits that long first, or the letters would join the last select's.
 */
async function choose(page: Page, select: Locator, value: string, label: string): Promise<void> {
  if ((await select.inputValue()) === value) return;
  await tabTo(page, select);
  await page.waitForTimeout(1100);
  const letter = label[0]!;
  for (let presses = 0; presses < 20 && (await select.inputValue()) !== value; presses++) await page.keyboard.press(letter);
  await expect(select).toHaveValue(value);
}

function options(control: Control): ChoiceOption[] {
  if (control.kind === 'choice') return control.sections.flatMap((s) => s.options);
  if (control.kind === 'tiles') return [...control.tiles, ...control.after.flatMap((s) => s.options)];
  return [];
}

async function fillForm(page: Page, control: Extract<Control, { kind: 'form' }>, items: FormItem[]): Promise<void> {
  const card = dialog(page);
  const many = control.many;
  if (many === undefined) throw new Error('a form of one entry is not walked yet');
  const entry = card.getByRole('group', { name: many.header });
  for (const item of items) {
    for (const field of control.fields) {
      const value = item[field.key];
      if (value === undefined) continue;
      if (field.kind === 'select') {
        const option = field.options.find((o) => o.value === value)!;
        await choose(page, entry.getByRole('combobox', { name: field.label, exact: true }), value, option.label);
      } else {
        await retype(page, entry.getByRole('textbox', { name: field.label, exact: true }), value);
      }
    }
    await press(page, many.addLabel);
  }
  const done = card.getByRole('button', { name: new RegExp(`^${escapeRegExp(many.done.label)}`) });
  await tabTo(page, done);
  await page.keyboard.press('Enter');
  await expect(done).toHaveAttribute('aria-pressed', 'true');
}

/** Gives the open card `answer` by keys, then presses its button. */
export async function answerCard(page: Page, card: Card, answer: CardAnswer): Promise<void> {
  const box = dialog(page);
  const way = card.controls.find((c) => c.kind === 'way-out' && same(c.value, answer));
  if (way?.kind === 'way-out') {
    const button = box.getByRole('button', { name: new RegExp(`^${escapeRegExp(way.label)}`) });
    await tabTo(page, button);
    await page.keyboard.press('Enter');
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    await press(page, card.button);
    return;
  }
  for (const control of card.controls) {
    switch (control.kind) {
      case 'choice':
      case 'tiles': {
        if (!(control.key in answer)) break;
        const option = options(control).find((o) => same(o.value, answer[control.key]));
        if (option === undefined) throw new Error(`no choice ${JSON.stringify(answer[control.key])} on ${card.step}`);
        await pick(page, option.label);
        break;
      }
      case 'line': {
        const text = answer[control.key];
        if (typeof text === 'string') await retype(page, box.getByRole('textbox', { name: control.label, exact: true }), text);
        break;
      }
      case 'box': {
        const text = answer[control.key];
        if (typeof text === 'string') await retype(page, box.getByRole('textbox', { name: control.label, exact: true }), text);
        break;
      }
      case 'form': {
        const items = answer[control.key];
        if (Array.isArray(items)) await fillForm(page, control, items as unknown as FormItem[]);
        break;
      }
      case 'way-out':
      case 'table':
        break;
      case 'items':
        // Kept as it is (the order card, the menu); moving items is walked by its own tests.
        if (control.key in answer) throw new Error(`the walk does not move items yet (${card.step})`);
        break;
      default:
        throw new Error(`the walk does not answer a ${control.kind} control yet (${card.step})`);
    }
  }
  await press(page, card.button);
}
