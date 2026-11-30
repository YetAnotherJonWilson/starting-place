/**
 * The names a signed-in author's new record types are published under (`builder/ui-spec.md`
 * § 3 item 6, *Publishing and the caller check*, in appspec-design): the handle whole, its
 * labels reversed, between the wizard's domain and the temporary marker, so `alice.example.com`
 * publishes `place.starting.com.example.alice.temp.<name>`. The worker's publish route checks
 * names with this, and the generator's `recordTypeName` builds them with it.
 */

/** The wizard's domain, reversed, that every published name starts with. */
export const WIZARD_AUTHORITY = "place.starting";

/** The marker between the handle's segments and the type's own name. */
export const TEMP_MARKER = "temp";

/** Everything before the type's own name, ending in a dot: `place.starting.com.example.alice.temp.` */
export function handlePrefix(handle: string): string {
  const labels = handle.replace(/^@/, "").trim().toLowerCase().split(".").reverse();
  return `${WIZARD_AUTHORITY}.${labels.join(".")}.${TEMP_MARKER}.`;
}

/** A type's own name: letters and digits, the first a letter (the last segment of an NSID). */
const NAME = /^[a-zA-Z][a-zA-Z0-9]{0,62}$/;

/** True when `nsid` is one name under `handle`'s segments, nothing more. */
export function isUnderHandle(nsid: string, handle: string): boolean {
  const prefix = handlePrefix(handle);
  if (!nsid.startsWith(prefix) || nsid.length > 317) return false;
  return NAME.test(nsid.slice(prefix.length));
}
