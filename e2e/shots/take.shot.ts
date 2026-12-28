/**
 * Takes the pictures listed in `shots.ts`, each at both sizes, into `shots/`:
 *
 *   npm run shots                      every picture
 *   npm run shots -- -g dashboard      the ones whose name has "dashboard" in it
 *
 * A picture that cannot be taken fails here, and `record.ts` writes down why.
 */
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { SAVE_WORDS } from '../../src/templates/page-words';
import { FOLDER, SIZES, fileOf, type Size } from './folder';
import { SHOTS } from './shots';

for (const size of Object.keys(SIZES) as Size[]) {
  test.describe(size, () => {
    test.use({ viewport: SIZES[size] });
    for (const shot of SHOTS) {
      test(shot.name, async ({ page }) => {
        const path = join(FOLDER, fileOf(shot.name, size));
        // The last one goes first, so a failure never leaves an old picture standing.
        rmSync(path, { force: true });
        await shot.open(page);
        // At rest: the pointer over nothing, and no save under way.
        await page.mouse.move(0, 0);
        await expect(page.locator('.save-mark', { hasText: SAVE_WORDS.mark.saving })).toHaveCount(0);
        await page.screenshot({ path, animations: 'disabled' });
      });
    }
  });
}
