/**
 * A deployed app's address (experiment-log entry 54, ruled by the user): each app on a
 * subdomain of its own, `{slug}--{first label of the author's handle}.starting.place`, so
 * no two apps, and no app and the wizard, share an origin and with it a sign-in. One source
 * for the worker, which hands out and serves the addresses, and the wizard, which shows the
 * one an app will get.
 *
 * A DNS label holds 63 characters at most: the slug part is shortened first, then the handle
 * part. A label with `--` in its third and fourth places is kept for international names, so
 * a slug shorter than 3 characters gets `-app` added ("go" becomes `go-app--alice`). When the
 * label is held by another account, the worker adds `-` and characters derived from the
 * author's DID (`didSuffix`).
 */

/** The parent domains whose subdomains are apps: the wizard's own, and `localhost` for development. */
export const APP_DOMAINS = ["starting.place", "localhost"] as const;

const MAX_LABEL = 63;
/** Shorter slugs get `-app` added, so the label never has `--` in its third and fourth places. */
const MIN_SLUG = 3;
/** A slug is never shortened below this, so a padded slug (`go-app`) stays whole. */
const MIN_CUT = 6;

/** A DNS label: lowercase letters, digits and inner hyphens, 63 characters at most. */
export const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

/** The first label of a handle, lowercase: `aliceexample` for `AliceExample.bsky.social`. */
export function handleLabel(handle: string): string {
  return handle.toLowerCase().split(".")[0] ?? "";
}

const trimHyphens = (s: string): string => s.replace(/-+$/, "");

/**
 * The label for an app with `slug` by the author with `handle`, with `-{suffix}` when one is
 * given: `grocery-test--aliceexample`, or `grocery-test--aliceexample-k3f9`.
 */
export function appLabel(slug: string, handle: string, suffix = ""): string {
  const tail = suffix === "" ? "" : `-${suffix}`;
  const room = MAX_LABEL - "--".length - tail.length;
  let slugPart = slug.length < MIN_SLUG ? `${slug}-app` : slug;
  let handlePart = handleLabel(handle);
  if (slugPart.length + handlePart.length > room) {
    slugPart = trimHyphens(slugPart.slice(0, Math.max(MIN_CUT, room - handlePart.length)));
    if (slugPart.length + handlePart.length > room) handlePart = trimHyphens(handlePart.slice(0, room - slugPart.length));
  }
  return `${slugPart}--${handlePart}${tail}`;
}

/** Characters derived from a DID, the same every time: the first `length` of its SHA-256 in base32. */
export async function didSuffix(did: string, length = 4): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(did)));
  const alphabet = "abcdefghijklmnopqrstuvwxyz234567";
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of hash) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5 && out.length < length) {
      out += alphabet[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
    value &= (1 << bits) - 1;
  }
  return out;
}

/**
 * The app's host beside the wizard at `wizardHost` (host and port): `grocery-test--alice.starting.place`.
 * A wizard on a loopback address (`npm run dev` serves 127.0.0.1:8080) puts its apps under
 * `localhost`, whose subdomains browsers send to this computer.
 */
export function appHost(label: string, wizardHost: string): string {
  const parent = wizardHost.replace(/^(?:127\.0\.0\.1|\[::1\])(?=:|$)/, "localhost");
  return `${label}.${parent}`;
}

/** The app label a hostname names, when it is one subdomain of an app domain; otherwise undefined. */
export function appLabelOfHost(hostname: string): string | undefined {
  const host = hostname.toLowerCase();
  for (const domain of APP_DOMAINS) {
    if (!host.endsWith(`.${domain}`)) continue;
    const label = host.slice(0, -domain.length - 1);
    return LABEL.test(label) ? label : "";
  }
  return undefined;
}

/**
 * The address as the wizard shows it (host alone), or undefined for an address of the first
 * kind, `starting.place/apps/{handle}/{slug}`, which no longer serves an app.
 */
export function currentAddress(address: string | undefined): string | undefined {
  return address === undefined || address.includes("/") ? undefined : address;
}
