import { defineConfig, devices } from '@playwright/test';
import base from './playwright.config';

// The pictures of the site (`npm run shots`), for the project dashboard in appspec-design.
// The site runs as it does for the browser tests, with the fake account, in Chromium alone.
// They are not tests: the browser tests' own config never picks up a `*.shot.ts`.
export default defineConfig({
  ...base,
  testMatch: '**/*.shot.ts',
  workers: 2,
  retries: 0,
  reporter: [['list'], ['./e2e/shots/record.ts']],
  use: {
    ...base.use,
    ...devices['Desktop Chrome'],
    // Sharp on a high-density screen, and at rest: nothing caught half way through moving.
    deviceScaleFactor: 2,
    contextOptions: { reducedMotion: 'reduce' },
    screenshot: 'off',
    video: 'off',
    trace: 'off',
  },
  projects: [{ name: 'shots' }],
});
