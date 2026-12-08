import { defineConfig } from 'vite';
import { cloudflare } from '@cloudflare/vite-plugin';

// The browser UI's dev server and build. The page is `index.html` at the repo root; its
// code is under `src/ui/`. The Cloudflare plugin runs the worker (`worker/index.ts`) inside
// the dev server, so `/lexicon-garden/...`, the client-metadata routes and the single-page
// fallback behave as deployed.
//
// The worker is left out under Vitest, and under the browser tests (`WIZARD_NO_WORKER`, set by
// `playwright.config.ts`): with it, Playwright's Firefox crashed on long walks, and the tests
// need none of its routes (they answer the lookups themselves; the worker has unit tests).
// Without it, Vite's own proxy stands in for the Lexicon Garden route.
//
// `npm run dev` serves at http://127.0.0.1:8080, the loopback sign-in's redirect address
// (`src/net/environment.ts`): open the page there, not at localhost, or the session stored at
// sign-in is not found on return. The browser tests pass their own host and port.
const withWorker = !process.env.VITEST && !process.env.WIZARD_NO_WORKER;

// `CLOUDFLARE_ENV=staging npm run build` builds the staging copy (build-log entry 69): the
// Cloudflare plugin takes `wrangler.jsonc`'s `env.staging`, whose `STAGE` setting the worker
// reads, and the page learns the same stage here (`src/net/environment.ts`).
const stage = process.env.CLOUDFLARE_ENV === 'staging' ? 'staging' : '';

export default defineConfig({
  plugins: withWorker ? [cloudflare()] : [],
  define: { 'import.meta.env.VITE_STAGE': JSON.stringify(stage) },
  // Generate's libraries load only at Generate; listed here so the dev server prepares them at
  // start, not with a page reload the first time a page imports one.
  optimizeDeps: { include: ['jszip', 'sucrase'] },
  server: {
    host: '127.0.0.1',
    port: 8080,
    proxy: withWorker
      ? {}
      : {
          '/lexicon-garden': {
            target: 'https://lexicon.garden',
            changeOrigin: true,
            rewrite: (path) => path.replace(/^\/lexicon-garden/, ''),
          },
        },
  },
});
