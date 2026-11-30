/**
 * Saving the open app (`builder/ui-spec.md` § 1 items 10 and 13, § 3 items 5 and 9, in
 * appspec-design), over the Saver of `../net/saver.ts`: one Saver per app the builder opens,
 * the repo's for a person signed in and the browser's for one not signed in. Every change the
 * session makes (`BrowserSession.onChange`) is handed to it. A new repo app is created the
 * moment the builder opens, and the address then names its key; an app from a file is saved at
 * once. While a save is in flight, refused or changed elsewhere, leaving asks with the
 * browser's own prompt; a save that cannot reach the server shows the network banner until a
 * save goes through.
 */

import { recordOf, type SavedRecord } from "../engine/record";
import { browserStore } from "../net/browser-store";
import { Saver, type SaveState } from "../net/saver";
import { BANNER_WORDS } from "../templates/page-words";
import { pageAccount } from "./account";
import { pageBanner } from "./notices";
import { buildPath } from "./routes";
import type { BrowserSession } from "./session";

/** Where an app the builder opens is saved: a repo record (no key yet for a new one), the browser, or nowhere. */
export type SaveAt = { to: "repo"; key?: string; cid?: string } | { to: "browser" } | { to: "nowhere" };

export interface SaveStart {
  at: SaveAt;
  /** Save at once (an app from a file, a moved app), not on the next change. */
  now?: boolean;
  /** How the address takes a new record's key: one history entry, or in place. */
  address?: "push" | "replace";
}

let saver: Saver | undefined;
let browserTarget = false;
/** The session changed since the last browser save, or since the app was opened. */
let dirty = false;
const listeners = new Set<(saver: Saver | undefined) => void>();

/** The open app's Saver, or `undefined` while none saves (no builder, or a test's saved state). */
export function currentSaver(): Saver | undefined {
  return saver;
}

/** True while the open app saves to the repo. */
export function savingToRepo(): boolean {
  return saver !== undefined && !browserTarget;
}

/** Calls `fn` with each new Saver (and at once with the present one). */
export function onSaver(fn: (saver: Saver | undefined) => void): () => void {
  listeners.add(fn);
  fn(saver);
  return () => listeners.delete(fn);
}

/** The session changed: an answer, a skip, Back, an edit or a deletion. */
export function sessionChanged(): void {
  dirty = true;
  saver?.changed();
}

/** The app open now stops saving: another is about to replace it. */
export function stopSaving(): void {
  saver?.dispose();
  saver = undefined;
  browserTarget = false;
  dirty = false;
  for (const fn of listeners) fn(undefined);
}

/** The app open in `session` starts saving where `start` says. */
export function beginSaving(session: BrowserSession, start: SaveStart): void {
  saver?.dispose();
  saver = undefined;
  const { at } = start;
  const account = pageAccount();
  if (at.to === "nowhere" || (at.to === "repo" && account === undefined)) {
    browserTarget = false;
    for (const fn of listeners) fn(undefined);
    return;
  }
  browserTarget = at.to === "browser";
  const s = new Saver({
    target:
      at.to === "repo"
        ? { kind: "repo", repo: account!.repo, ...(at.key !== undefined ? { key: at.key } : {}), ...(at.cid !== undefined ? { cid: at.cid } : {}) }
        : { kind: "browser", store: browserStore },
    current: () => recordOf(session.snapshot(), session.lastGenerated()),
  });
  saver = s;
  s.subscribe((state) => afterState(s, state));
  if (at.to === "repo" && at.key === undefined) {
    // The address names the new record once the repo gives it a key.
    const stop = s.subscribe(() => {
      const key = s.recordKey;
      if (key === undefined) return;
      stop();
      const path = buildPath(key);
      if (location.pathname === path) return;
      if (start.address === "replace") history.replaceState(null, "", path);
      else history.pushState(null, "", path);
    });
  }
  for (const fn of listeners) fn(s);
  if (at.to === "repo" && at.key === undefined) void s.firstSave();
  else if (start.now === true) void s.saveNow();
  else if (dirty) s.changed();
}


/** The browser's copy is brought up to date now, before the page leaves or a sign-in starts. */
export function flushBrowser(): void {
  if (saver !== undefined && browserTarget && dirty) void saver.saveNow();
}

function afterState(s: Saver, state: SaveState): void {
  if (s !== saver) return;
  if (state.mark === "saved-in-browser") dirty = false;
  const banner = pageBanner();
  if (banner === undefined) return;
  if (state.mark === "unable" && state.why === "network") banner.show(BANNER_WORDS.offline, () => void s.retry());
  else if (state.mark === "saved") banner.hide(BANNER_WORDS.offline);
}

// The browser's own leave-page prompt, only while a repo save is in flight, refused or changed
// elsewhere; the browser's copy is written as the page goes.
window.addEventListener("beforeunload", (event) => {
  if (saver?.needsLeavePrompt() !== true) return;
  event.preventDefault();
  event.returnValue = "";
});
window.addEventListener("pagehide", flushBrowser);
