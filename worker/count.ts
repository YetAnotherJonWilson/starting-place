/**
 * Counts, for the project dashboard (roadmap H stage 5, in appspec-design): page loads of the
 * site and of built apps, and calls to publish, deploy and undeploy. Each is one row in
 * Cloudflare's count store (Analytics Engine, kept three months), with the time added there.
 *
 * Nothing in a row identifies a person. It holds no IP address, cookie, handle, DID, record key
 * or app name (an app's address has its author's handle in it), and a call's row has no country.
 * The sending site is named only when it is on a short list: a person coming back from signing
 * in can arrive with their own server's address, which may be theirs alone.
 *
 * A page load is a browser opening a page: the browser says so in `Sec-Fetch-Dest`, which most
 * bots do not send. It is not a count of people, and a return from signing in is one more load.
 *
 * Read a count as `SUM(_sample_interval)`, not `COUNT()`: when there are many rows the store
 * keeps a sample of them.
 */

import { appLabelOfHost, stageOf } from "../src/net/app-address";
import type { Env } from "./env";

/** The columns of a row, in the store's order: `blob1` to `blob5`. */
export interface Row {
  kind: "page" | "app-page" | "publish" | "deploy" | "undeploy";
  /** For `page`, which page. */
  page: string;
  /** For the two page kinds, the site the person came from. */
  from: string;
  /** For the two page kinds, a two-letter country code. */
  country: string;
  /** For the three calls, the HTTP status answered. */
  status: string;
}

const CALLS: Record<string, Row["kind"]> = {
  "/api/publish": "publish",
  "/api/deploy": "deploy",
  "/api/undeploy": "undeploy",
};

/** Sites named as the sender, each with its subdomains. */
const SENDERS = [
  "bsky.app", "atproto.com", "github.com", "news.ycombinator.com", "lobste.rs", "reddit.com", "t.co",
  "linkedin.com", "youtube.com", "bing.com", "duckduckgo.com",
];

/** Which of the site's pages an address is (`src/ui/routes.ts`). The root is the landing or the dashboard: the worker is not told who is signed in. */
function pageOf(path: string): string {
  const trimmed = path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;
  if (trimmed === "/" || trimmed === "/build") return trimmed;
  return /^\/build\/[^/]+$/.test(trimmed) ? "/build/<app>" : "other";
}

/** The site a page was opened from: `none`, `starting.place` (the wizard or a built app), a listed sender, or `other`. */
function senderOf(referrer: string | null): string {
  if (!referrer) return "none";
  let host: string;
  try {
    host = new URL(referrer).hostname;
  } catch {
    return "other";
  }
  if (/(^|\.)google\.[a-z]{2,3}(\.[a-z]{2})?$/.test(host)) return "google";
  return ["starting.place", ...SENDERS].find((s) => host === s || host.endsWith(`.${s}`)) ?? "other";
}

/** The row for a request and its answer, or undefined when it is neither a page load nor one of the calls. */
export function rowOf(request: Request, env: Env, url: URL, response: Response): Row | undefined {
  const label = appLabelOfHost(url.hostname, stageOf(env.STAGE));
  const call = label === undefined && request.method === "POST" ? CALLS[url.pathname] : undefined;
  if (call) return { kind: call, page: "", from: "", country: "", status: String(response.status) };

  if (request.method !== "GET" || request.headers.get("Sec-Fetch-Dest") !== "document") return undefined;
  // 304: the browser already has the page, and shows it.
  const html = response.headers.get("Content-Type")?.startsWith("text/html") ?? false;
  if (response.status !== 304 && !(response.status === 200 && html)) return undefined;
  return {
    kind: label === undefined ? "page" : "app-page",
    page: label === undefined ? pageOf(url.pathname) : "",
    from: senderOf(request.headers.get("Referer")),
    country: (request.cf?.country as string | undefined) ?? "",
    status: "",
  };
}

/** Counts a request, if it is one to count. A failure to count never reaches the person. */
export function count(request: Request, env: Env, url: URL, response: Response): void {
  try {
    const row = rowOf(request, env, url, response);
    if (row) env.COUNTS.writeDataPoint({ indexes: [row.kind], blobs: [row.kind, row.page, row.from, row.country, row.status] });
  } catch (err) {
    console.error("count failed", err);
  }
}
