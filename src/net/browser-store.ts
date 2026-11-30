/**
 * The browser's one app (`builder/ui-spec.md` § 3 item 5, appspec-design): a person not signed
 * in keeps one app in localStorage, the saved record under one key, with no expiry. Sign-in
 * moves it to the repo and clears it. Every access is in try/catch: storage can be missing,
 * blocked or full, and the page works without it.
 */

import type { SavedRecord } from "../engine/record";
import { openStored } from "./repo";

/** The one key the browser's app is kept under. */
export const BROWSER_APP_KEY = "appspec-wizard:app";

export interface BrowserStore {
  /** The kept app, the sentence saying why it will not open, or undefined when none is kept. */
  read(): { record: SavedRecord } | { unreadable: string } | undefined;
  /** Keeps the app; false when the browser would not keep it. */
  write(record: SavedRecord): boolean;
  clear(): void;
}

/** A store over the given storage (localStorage unless a test hands its own). */
export function createBrowserStore(storage: () => Storage | undefined = () => globalThis.localStorage): BrowserStore {
  return {
    read() {
      let text: string | null;
      try {
        text = storage()?.getItem(BROWSER_APP_KEY) ?? null;
      } catch {
        return undefined;
      }
      if (text === null) return undefined;
      let value: unknown;
      try {
        value = JSON.parse(text);
      } catch {
        return openStored(undefined);
      }
      return openStored(value);
    },
    write(record) {
      try {
        const s = storage();
        if (!s) return false;
        s.setItem(BROWSER_APP_KEY, JSON.stringify(record));
        return true;
      } catch {
        return false;
      }
    },
    clear() {
      try {
        storage()?.removeItem(BROWSER_APP_KEY);
      } catch {
        // Nothing to clear where storage is out of reach.
      }
    },
  };
}

/** The page's store, over localStorage. */
export const browserStore: BrowserStore = createBrowserStore();
