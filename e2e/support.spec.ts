/**
 * The shared helpers of `e2e/support/helpers.ts`, each used once on the empty page, so a
 * later task that calls them starts from helpers known to work.
 */
import { expect, test } from '@playwright/test';
import { alsoWithReducedMotion, atEachWidth, expectNoAxeFindings } from './support/helpers';

atEachWidth((width) => {
  test('the window is as wide as the helper says', async ({ page }) => {
    await page.goto('/');
    expect(await page.evaluate(() => window.innerWidth)).toBe(width);
  });

  test('the scan helper passes on the empty page', async ({ page }) => {
    await page.goto('/');
    await expectNoAxeFindings(page);
  });

  test('the scan helper fails on a page with a finding', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => document.body.append(document.createElement('button')));
    await expect(expectNoAxeFindings(page)).rejects.toThrow(/button-name/);
  });

  alsoWithReducedMotion('the reduced-motion helper runs the test with the setting off, then on', async ({ page }) => {
    await page.goto('/');
    const reduced = await page.evaluate(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    expect(reduced).toBe(test.info().titlePath.includes('with reduced motion on'));
  });
});
