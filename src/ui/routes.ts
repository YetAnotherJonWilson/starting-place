/**
 * The page's addresses (`builder/ui-spec.md` § 3 item 9, *The builder's address*, in
 * appspec-design): the root is the landing for a person not signed in and the dashboard for one
 * signed in; `/build` is the one app a person not signed in keeps in the browser; `/build/<key>`
 * is one app in a signed-in person's repo, the key being its record key, and for a person not
 * signed in the sign-in card that opens it; `/privacy` is the privacy page for everyone. Any other
 * path is the not-found page.
 *
 * Signed in at `/build`, which names no app of theirs, a person is sent to the dashboard.
 */

export type Route =
  | { page: "landing" }
  | { page: "dashboard" }
  | { page: "browser-app" }
  | { page: "app"; key: string }
  | { page: "sign-in-to-open"; key: string }
  | { page: "privacy" }
  | { page: "not-found" };

/** A record key as atproto allows one: 1 to 512 of these characters, and not "." or "..". */
const KEY = /^[A-Za-z0-9._:~-]{1,512}$/;

export function isRecordKey(key: string): boolean {
  return KEY.test(key) && key !== "." && key !== "..";
}

/** The privacy page's address. */
export const PRIVACY = "/privacy";

/** The page an address shows. One slash at the end is read as none. */
export function routeOf(path: string, signedIn: boolean): Route {
  const trimmed = path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;
  if (trimmed === "/" || trimmed === "") return signedIn ? { page: "dashboard" } : { page: "landing" };
  if (trimmed === "/build") return signedIn ? { page: "dashboard" } : { page: "browser-app" };
  if (trimmed === PRIVACY) return { page: "privacy" };
  const match = /^\/build\/([^/]+)$/.exec(trimmed);
  if (match !== null && isRecordKey(match[1]!)) {
    const key = match[1]!;
    return signedIn ? { page: "app", key } : { page: "sign-in-to-open", key };
  }
  return { page: "not-found" };
}

/** The builder's address: one app's in the repo, or the browser's one app. */
export function buildPath(key?: string): string {
  return key === undefined ? "/build" : `/build/${key}`;
}

/** The root: the landing, or the dashboard for a person signed in. */
export const ROOT = "/";
