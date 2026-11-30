/**
 * The one app a person not signed in keeps in the browser (§ 3 item 5), read through the
 * browser store (`../net/browser-store.ts`). A kept app that will not open is read as none; the
 * next save in the browser writes over it.
 */

import type { SavedRecord } from "../engine/record";
import { browserStore } from "../net/browser-store";

export function browserApp(): SavedRecord | undefined {
  const kept = browserStore.read();
  return kept !== undefined && "record" in kept ? kept.record : undefined;
}
