/**
 * What a sign-in hands on to the repo (§ 1 items 2 and 10, § 3 item 9). A signed-in person's
 * new app is created in the repo the moment the builder opens, through the Saver's first save,
 * and the address then names its key, `/build/<key>`. An app kept in the browser, or opened
 * from a file before signing in, is saved to the repo at once as a new record; the browser's
 * copy is cleared once the repo holds it.
 */

import type { Engine } from "../engine/engine";
import type { SavedRecord } from "../engine/record";
import type { Account } from "../net/auth";
import { browserStore } from "../net/browser-store";
import { openBuilder } from "./builder";

/** A signed-in person's new app, the text card's answer its first answer. */
export function openNewApp(_account: Account, firstAnswer?: string): void {
  openBuilder({ ...(firstAnswer !== undefined ? { firstAnswer } : {}), save: { to: "repo" } });
}

/**
 * A file's app opened by a signed-in person (the shelf's Open a file): a new record, created at
 * once through the Saver; the address then names its key, `/build/<key>`, one history entry.
 */
export function openFileInRepo(engine: Engine): void {
  openBuilder({ engine, save: { to: "repo" } });
}

/**
 * An app kept in the browser, or opened from a file, moved into the repo at sign-in: the new
 * record's key, or undefined when the repo would not take it; the browser's copy is then kept,
 * to be moved at the next load.
 */
export async function moveToRepo(account: Account, record: SavedRecord, from: "browser" | "file"): Promise<string | undefined> {
  let key: string;
  try {
    key = (await account.repo.create(record)).key;
  } catch {
    return undefined;
  }
  if (from === "browser") browserStore.clear();
  return key;
}
