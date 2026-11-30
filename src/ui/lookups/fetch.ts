/**
 * The one network seam the lookups share. Each lookup takes a fetch function, defaulting to
 * the browser's, so a unit test hands it a stand-in and a browser test catches the real
 * request (`builder/ui-spec.md` § 5 item 9 point 1). There is no test mode in the app.
 */

export type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

/** The browser's own fetch, looked up at call time so a test's interception still applies. */
export const browserFetch: FetchFn = (url, init) => fetch(url, init);

/** GET a URL and parse its JSON body; a non-OK status throws with `what` and the status. */
export async function getJson(fetchFn: FetchFn, url: string, what: string): Promise<unknown> {
  const response = await fetchFn(url);
  if (!response.ok) throw new Error(`${what} failed: ${response.status}`);
  return response.json();
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
