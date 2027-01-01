/**
 * Counts, for the project dashboard (roadmap H stage 5, in appspec-design): page loads of the
 * site and of built apps, and calls to publish, deploy and undeploy.
 *
 * Only daily totals are kept, in a small database (Cloudflare D1): how many loads of a page on a
 * day, how many of a call ended in a status on a day. There is no row for a visit, so nothing says
 * when in the day one happened, what country it came from or what site sent it. Those were kept at
 * first, and on a quiet site they could be matched to a person: a publish leaves public records
 * with the same time beside its author's handle (build-log entry 82).
 *
 * Nothing here reads the IP address, the country, the referring address or a cookie, and no total
 * names a handle, DID, record key or app (an app's address has its author's handle in it).
 *
 * A page load is a browser opening a page: the browser says so in `Sec-Fetch-Dest`, which most
 * bots do not send. It is not a count of people, and a return from signing in is one more load.
 */

import { appLabelOfHost, stageOf } from "../src/net/app-address";
import type { Env } from "./env";

/** What a request adds one to. */
export interface Counted {
  kind: "page" | "app-page" | "publish" | "deploy" | "undeploy";
  /** For `page`, which page; for the three calls, the HTTP status answered; for `app-page`, nothing. */
  detail: string;
}

const CALLS: Record<string, Counted["kind"]> = {
  "/api/publish": "publish",
  "/api/deploy": "deploy",
  "/api/undeploy": "undeploy",
};

/** Which of the site's pages an address is (`src/ui/routes.ts`). The root is the landing or the dashboard: the worker is not told who is signed in. */
function pageOf(path: string): string {
  const trimmed = path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;
  if (trimmed === "/" || trimmed === "/build" || trimmed === "/privacy") return trimmed;
  return /^\/build\/[^/]+$/.test(trimmed) ? "/build/<app>" : "other";
}

/** What a request and its answer count as, or undefined when it is neither a page load nor one of the calls. */
export function countedAs(request: Request, env: Env, url: URL, response: Response): Counted | undefined {
  const label = appLabelOfHost(url.hostname, stageOf(env.STAGE));
  const call = label === undefined && request.method === "POST" ? CALLS[url.pathname] : undefined;
  if (call) return { kind: call, detail: String(response.status) };

  if (request.method !== "GET" || request.headers.get("Sec-Fetch-Dest") !== "document") return undefined;
  // 304: the browser already has the page, and shows it.
  const html = response.headers.get("Content-Type")?.startsWith("text/html") ?? false;
  if (response.status !== 304 && !(response.status === 200 && html)) return undefined;
  return label === undefined ? { kind: "page", detail: pageOf(url.pathname) } : { kind: "app-page", detail: "" };
}

/** Made here on first use, so a new database needs no setting up. */
const TABLE = `CREATE TABLE IF NOT EXISTS totals (
  day TEXT NOT NULL, kind TEXT NOT NULL, detail TEXT NOT NULL, n INTEGER NOT NULL,
  PRIMARY KEY (day, kind, detail)
) WITHOUT ROWID`;
const ADD_ONE = "INSERT INTO totals (day, kind, detail, n) VALUES (?, ?, ?, 1) ON CONFLICT (day, kind, detail) DO UPDATE SET n = n + 1";

/** Adds a request to the day's totals (UTC), if it is one to count. A failure to count never reaches the person. */
export async function count(request: Request, env: Env, url: URL, response: Response): Promise<void> {
  try {
    const counted = countedAs(request, env, url, response);
    if (!counted) return;
    const day = new Date().toISOString().slice(0, 10);
    await env.COUNTS.batch([env.COUNTS.prepare(TABLE), env.COUNTS.prepare(ADD_ONE).bind(day, counted.kind, counted.detail)]);
  } catch {
    // Not logged: a log entry holds the time and the address asked for, and with them the app's key
    // or its author's handle (build-log entry 82). Counts that stop will show on the project dashboard.
  }
}
