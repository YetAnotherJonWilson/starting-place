/**
 * The browser UI's entry file, loaded by `index.html`.
 *
 * Shows what the address names (`./page.ts`): the landing, the dashboard, the builder or the
 * not-found page. Code in this folder may import from the engine's folders; the engine's
 * folders never import from this one (`npm run check:imports`).
 */

import type { EngineSnapshot } from "../engine/engine";
import { builderSession, openBuilder } from "./builder";
import { Banner, watchPage } from "./notices";
import { startPage } from "./page";

/**
 * A saved state handed to the page before it loads: the builder opens on it at once, whatever
 * the address. The browser tests use this to start partway through an app (`e2e/states/`, made
 * by `npm run states` through the real engine).
 */
declare global {
  interface Window {
    __wizardStartFrom?: EngineSnapshot;
  }
}
// The page-wide watch comes first, so a failure while the page starts shows the banner.
watchPage(new Banner(document.getElementById("banner")!));
// A saved state handed in by a test is saved nowhere.
if (window.__wizardStartFrom !== undefined) openBuilder({ snapshot: window.__wizardStartFrom, save: { to: "nowhere" } });
else void startPage();

/** The builder's snapshot, a fresh copy, for the browser tests; nothing on the page shows it. */
export function snapshot(): EngineSnapshot {
  const session = builderSession();
  if (session === undefined) throw new Error("the builder is not open");
  return session.snapshot();
}
