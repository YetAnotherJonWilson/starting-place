/**
 * The placeholder segment for a person not signed in (`builder/ui-spec.md` § 1 item 11 and
 * § 6 item 15, in appspec-design): when the app has its first new data type, a random first
 * part for its types' names is drawn once and kept in the document (the session's
 * `keepPlaceholder`), and the notice shows once, in the banner (`./notices.ts`), not stopping
 * the work. A signed-in person's types are named from the handle, so nothing is drawn for them.
 */

import { placeholderNotice } from "../templates/placeholder-words";
import { pageAccount } from "./account";
import { pageBanner } from "./notices";
import type { BrowserSession } from "./session";

const LETTERS = "abcdefghijklmnopqrstuvwxyz";
const DIGITS = "0123456789";

/** Sixteen lowercase letters and digits, the first a letter, from the browser's random source. */
export function drawSegment(random: (n: number) => Uint8Array = randomBytes): string {
  const pick = (from: string): string => {
    // Rejection keeps every character equally likely: 256 is not a multiple of 26 or 36.
    const limit = 256 - (256 % from.length);
    for (;;) {
      const [b] = random(1);
      if (b !== undefined && b < limit) return from[b % from.length]!;
    }
  };
  let out = pick(LETTERS);
  while (out.length < 16) out += pick(LETTERS + DIGITS);
  return out;
}

function randomBytes(n: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(n));
}

/** After each change to the app: a person not signed in gets the segment, and the notice the once it is drawn. */
export function wirePlaceholder(session: BrowserSession): void {
  session.onChange(() => {
    if (pageAccount() !== undefined) return;
    if (session.keepPlaceholder(() => drawSegment()) !== "drawn") return;
    const banner = pageBanner();
    const first = (session.snapshot().doc.dataTypes ?? []).find((t) => t.source === "new");
    if (banner === undefined || first === undefined) return;
    const words = placeholderNotice(first.name);
    banner.show(words, () => banner.hide(words));
  });
}
