/**
 * Helpers for the phone layout (`src/ui/phone.ts`): below 1024px the workspace is an
 * accordion, one panel open at a time.
 */
import { expect, type Page } from '@playwright/test';

/** The accordion's three panels, by the words on their heads. */
export type PanelName = 'Answers' | 'Requirements' | 'App diagram';

/** Whether the page is drawn in the phone layout. */
export function onPhone(page: Page): boolean {
  return (page.viewportSize()?.width ?? 1440) < 1024;
}

/** The button on a panel's head. */
export function panelToggle(page: Page, name: PanelName) {
  return page.locator('#workspace .phone-toggle').filter({ has: page.locator('.phone-toggle-name', { hasText: name }) });
}

/** On a phone, opens a panel by its head's button, by keys; on a large screen, nothing. */
export async function openPanel(page: Page, name: PanelName): Promise<void> {
  if (!onPhone(page)) return;
  const toggle = panelToggle(page, name);
  // The heads are out of reach for a moment after a card closes, while the map comes to rest.
  await expect.poll(() => toggle.evaluate((el) => el.closest('[inert]') === null)).toBe(true);
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.press('Enter');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
}
