# Starting Place

An app wizard for atproto, running at **https://starting.place**.

Describe the app you want in plain words and answer a few questions. The wizard builds up a
description of the app (an **AppSpec**: its data, components and views) and draws it as you
go. Generate then turns that description into a small working app: it publishes the app's
record types (lexicons), builds the app, and deploys it to its own address,
`{app}--{you}.starting.place`, with atproto sign-in built in. The app's data lives in each
user's own repo.

Where it's headed: each person gets a page of small apps, their own and ones collected from
others. Design previews of the landing tour and the builder tour are at
https://starting.place/preview/.

**Status:** early and moving fast. Sign-in, saving, Generate and deploy work. Some kinds of
component are still placeholders in generated apps ("Not built in this version"), and the
personal page isn't built yet.

## How it's built

- A question engine (`src/engine/`, `src/templates/`) asks the next question from what the
  AppSpec still lacks. It is tested by replaying worked example apps (`fixtures/`,
  `src/engine/replay-*.test.ts`).
- The browser UI (`src/ui/`) is plain TypeScript, no framework, built with Vite.
- The generator (`src/generator/`) turns an AppSpec into a static app, in the browser.
- A Cloudflare worker (`worker/`) serves the site, checks the caller's atproto service-auth
  token, publishes lexicons, stores deployed apps in R2, and serves each app on its own
  subdomain.

The design notes the code comments cite (`builder/ui-spec.md`, `notes/wizard-flow.md`,
`schema/v0.md` and so on) live in a separate repository,
https://github.com/YetAnotherJonWilson/appspec-design.

## Commands

- `npm run dev` — starts the browser UI on this machine with Vite and prints an address to
  open
- `npm run check` — every check, failing if any fails: the type check, the unit tests, the
  browser tests in Chromium, Firefox and WebKit, and the import check. The browsers are
  downloaded once per machine with `npx playwright install`
- `npm run typecheck` — `tsc --noEmit` over `src/`, `e2e/` and the config files
- `npm test` — vitest, every `*.test.ts` under `src/` (catalog + worklist + engine + driver
  suites, and the UI's)
- `npm run test:browser` — Playwright, every `*.spec.ts` under `e2e/`, in the three browsers
- `npm run check:imports` — fails when a file under `src/engine/`, `src/templates/`,
  `src/types/` or `src/driver/` imports from `src/ui/`
- `npm run wizard -- <command> session.json` — the headless-driver CLI (`docs/driving.md`)

## Structure

- `src/types/` — the AppSpec document types (step 1)
- `src/templates/` — the template catalog, pure data (step 2). `cards.ts` holds a question's
  run of cards: the card, its place and the closed set of control kinds; each template's
  `run` (the steps, words and conditions of its cards) lives in the template's own file
- `src/engine/` — the worklist + dispatcher, the engine shell, and the replay harness (step 3)
- `src/driver/` — the headless driver + session CLI (step 4)
- `src/ui/` — the browser UI (step 5): the entry file `main.ts`, loaded by `index.html` at
  the repo root; `card.ts`, which draws whatever card a run returns; `controls/`, one
  module per control kind and the one table of them (`controls/index.ts`); `map/`, one
  module per region of the app diagram (`data.ts`, the Data part) and one for the arrows
  between them; and `styles/`,
  where `theme.css` is the one file that sets every token
- `e2e/` — the browser tests, with their shared helpers in `e2e/support/`
- `scripts/` — the import check
- `fixtures/` — the worked example AppSpecs the replay tests use
- `src/generator/` — AppSpec to app files
- `worker/` — the Cloudflare worker

## The worker's storage and secrets

The worker (`worker/`) publishes new record types and deploys built apps. Before a real
deploy, set these up once in the Cloudflare account; local runs (`npm run dev`, `wrangler
dev`) use Wrangler's local storage and need none of them; there a deployed app is served at
`http://{label}.localhost:{port}/`.

- **The R2 bucket `appspec-apps`**, bound as `APPS` in `wrangler.jsonc`, holds the deployed
  apps' files under `files/{label}/` and who owns each address under `sites/{label}.json`:
  `npx wrangler r2 bucket create appspec-apps`.
- **A proxied wildcard DNS record**, `*` in the `starting.place` zone (an `AAAA` record to
  `100::` will do; the worker answers), so each app's own host,
  `{slug}--{handle's first label}.starting.place`, reaches the worker through the
  `*.starting.place/*` route in `wrangler.jsonc`.
- **`STARTING_PLACE_APP_PASSWORD`**: an app password for the `@starting.place` account,
  where published lexicons are written: `npx wrangler secret put STARTING_PLACE_APP_PASSWORD`.
- **`CF_DNS_API_TOKEN`**: a Cloudflare API token with *Zone · DNS · Edit* on the
  `starting.place` zone, for the `_lexicon` TXT records: `npx wrangler secret put CF_DNS_API_TOKEN`.
- **`CF_ZONE_ID`**: the `starting.place` zone's id (its Overview page in the dashboard):
  `npx wrangler secret put CF_ZONE_ID`.

The worker serves `/.well-known/did.json` itself, the `did:web` document the publish and
deploy tokens are addressed to (`did:web:starting.place#wizard`); a person signed in before
these routes existed signs in again to be given the two token permissions.

## Deploying

Every push to `main` deploys to https://starting.place through Cloudflare's Workers Builds:
the type check and the unit tests run first (`npm run typecheck && npm test && npm run
build`), then `npx wrangler deploy`. Run the browser tests (`npm run test:browser`) before
pushing; they don't run there.

## License

MIT. See `LICENSE`.
