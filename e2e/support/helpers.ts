/**
 * Shared helpers for the browser tests.
 *
 * - `atEachWidth` runs the tests declared inside it at 360px and at 1440px.
 * - `expectNoAxeFindings` scans the page as it stands and fails on any finding.
 * - `alsoWithReducedMotion` declares a test twice, the second time with reduced motion on.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

/** The two widths every browser test runs at. */
export const WIDTHS = [360, 1440] as const;
export type Width = (typeof WIDTHS)[number];

/** The window's height at both widths. */
const HEIGHT = 800;

/**
 * Declares the tests in `declare` once per width, each group under a title naming its
 * width. `declare` is given the width, for the checks made at one width only.
 */
export function atEachWidth(declare: (width: Width) => void): void {
  for (const width of WIDTHS) {
    test.describe(`at ${width}px`, () => {
      test.use({ viewport: { width, height: HEIGHT } });
      declare(width);
    });
  }
}

/** Scans the page in its present state with axe and fails the test on any finding. */
export async function expectNoAxeFindings(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page }).analyze();
  const findings = results.violations.map(
    (finding) => `${finding.id}: ${finding.help} (${finding.nodes.map((node) => node.target.join(' ')).join('; ')})`,
  );
  expect(findings, 'axe findings').toEqual([]);
}

/** A test's body, as `test` takes it. */
type TestBody = Parameters<typeof test>[2];

/**
 * Declares the test, then declares it again under "with reduced motion on", where the
 * browser reports the person's reduced-motion setting from the first page load. The body
 * is the same both times, so it must check the end state and not the movement.
 */
export function alsoWithReducedMotion(title: string, body: TestBody): void {
  test(title, body);
  test.describe('with reduced motion on', () => {
    test.use({ contextOptions: { reducedMotion: 'reduce' } });
    test(title, body);
  });
}

/**
 * Opens the page on a saved state, `e2e/states/<name>.state.json`, made by `npm run states`
 * through the real engine (`builder/ui-spec.md` § 5 item 8 point 2). The state is handed to
 * the page before its code runs; the page resumes the engine from it.
 */
export async function openAt(page: Page, name: string): Promise<void> {
  const { readFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  const state = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'states', `${name}.state.json`), 'utf8'));
  await page.addInitScript((s) => {
    (window as unknown as { __wizardStartFrom: unknown }).__wizardStartFrom = s;
  }, state);
  await page.goto('/');
}

/**
 * A page's document without the placeholder segment (stage 4 task G3): the page draws one
 * for a person not signed in once the app has a new data type, at random, which the headless
 * driver a test compares with never does. Checked for its shape, then left out.
 */
export function withoutPlaceholder<T>(doc: T): T {
  const app = (doc as { app?: { unpublishedSegment?: unknown } } | undefined)?.app;
  if (app?.unpublishedSegment === undefined) return doc;
  expect(app.unpublishedSegment).toMatch(/^[a-z][a-z0-9]{15}$/);
  const { unpublishedSegment: _drawn, ...rest } = app;
  return { ...doc, app: rest };
}
