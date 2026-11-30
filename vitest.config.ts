import { defineConfig } from 'vitest/config';

// The unit tests: every `*.test.ts` under `src/`, the engine's and the UI's. The browser
// tests are the `*.spec.ts` files under `e2e/`, run by Playwright and never by Vitest.
// A UI test that needs a DOM asks for one in its first line: `// @vitest-environment jsdom`.
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts', 'worker/**/*.test.ts'],
  },
});
