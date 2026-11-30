/** A browser test can start partway through an app, from a saved state (`openAt`). */
import { expect, test } from '@playwright/test';
import { openAt } from './support/helpers';

test('the page resumes a saved state: the answer is there and the next question is asked', async ({ page }) => {
  await openAt(page, 'grocery-sorted');
  await expect(page.getByText('Add items to my grocery list').first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Is this one requirement, or several?' })).toBeVisible();
});
