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

`docs/architecture.md` describes the whole site, with diagrams. In short:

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
  browser tests in Chromium, Firefox and WebKit, the import check, and the check of
  `docs/architecture.md`. The browsers are downloaded once per machine with
  `npx playwright install`
- `npm run typecheck` — `tsc --noEmit` over `src/`, `e2e/` and the config files
- `npm test` — vitest, every `*.test.ts` under `src/` (catalog + worklist + engine + driver
  suites, and the UI's)
- `npm run test:browser` — Playwright, every `*.spec.ts` under `e2e/`, in the three browsers.
  GitHub runs this full set on each push to `staging`; here, run only the tests a change
  affects: `npm run test:browser -- e2e/b5-views.spec.ts --workers=2`
- `npm run shots` — takes pictures of the site's screens into `shots/`, which git ignores, for the
  project dashboard in the design repo; `npm run shots -- -g dashboard` takes the ones whose
  name has "dashboard" in it
- `npm run check:imports` — fails when a file under `src/engine/`, `src/templates/`,
  `src/types/` or `src/driver/` imports from `src/ui/`
- `npm run check:docs` — fails when `docs/architecture.md` names a file that doesn't exist, or its
  table of addresses differs from `src/ui/routes.ts`
- `npm run basecoat` — compiles the stylesheet built apps carry, from Basecoat; run it when
  Basecoat is updated or a built-in starts using another of its pieces, and commit the result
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
- `e2e/` — the browser tests, with their shared helpers in `e2e/support/` and the list of
  pictures in `e2e/shots/`
- `scripts/` — jobs run by hand or at build time, and the checks of the imports and of
  `docs/architecture.md`
- `fixtures/` — the worked example AppSpecs the replay tests use
- `src/generator/` — AppSpec to app files
- `src/net/` — sign-in, saving and the requests to the worker
- `worker/` — the Cloudflare worker

## License

MIT. See `LICENSE`.
