import { defineConfig, devices } from '@playwright/test';
import { loadRawImportsAsText } from './e2e/support/raw-imports';

// `?raw` imports load as text, as in Vite (triage B12).
loadRawImportsAsText();

// A port of this config's own, so a dev server already open on Vite's usual port is not in
// the way. Two checkouts checked at once each need their own: set UI_TEST_PORT for one.
const PORT = Number(process.env.UI_TEST_PORT ?? 5183);
const BASE_URL = `http://localhost:${PORT}`;

// The browser tests: every `*.spec.ts` under `e2e/`, in three browsers. Each test runs at
// 360px and 1440px by declaring itself inside `atEachWidth` (`e2e/support/helpers.ts`).
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  // On GitHub, `github` also marks each failure on the run's page.
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: {
    baseURL: BASE_URL,
    // Recording every test costs about 30% more processor time, so only a retry is recorded.
    // Only GitHub retries (`.github/workflows/browser-tests.yml`); to record here, add
    // `--trace=on`.
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'on-first-retry',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
  webServer: {
    // The packed library files a deployed copy loads (`scripts/pack-libs.ts`), made once.
    command: `npm run pack-libs -- --if-missing && WIZARD_NO_WORKER=1 npm run dev -- --host localhost --port ${PORT} --strictPort`,
    url: BASE_URL,
    // Always this checkout's own server, never one left running from another checkout.
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
