/**
 * The Cloudflare worker (`builder/ui-spec.md` § 3 item 9, *Hosting*, and § 3 item 6, in
 * appspec-design), carried from the old builder's `worker/index.ts`.
 *
 * It routes by the request's host. A deployed app's own host, `{label}.starting.place`
 * (`src/net/app-address.ts`, build-log entry 54), gets that app's files and client
 * metadata and nothing of the wizard (`apps.ts`). The wizard's host serves the two
 * client-metadata documents, built from the request's origin so any deployment is
 * self-consistent; the did:web document naming the worker's `#wizard` service, the audience
 * of the tokens its two routes take; publishing a lexicon (`publish.ts`), deploying an app and
 * taking one down (`apps.ts`); sends an app's address of the first kind, `/apps/{handle}/{slug}/`, on to its
 * own host; proxies Lexicon Garden, which sends no cross-origin headers; serves the packed
 * libraries the apps load (`/gen-libs/`) to any origin; and hands everything else to the
 * page's files, whose single-page fallback (`wrangler.jsonc`) answers a path no file has with
 * the page. Page loads and the three `/api/` calls are added to daily totals on the way out
 * (`count.ts`).
 */

import { appLabelOfHost, stageOf } from "../src/net/app-address";
import { BROAD_SCOPE, narrowScope, wizardDid } from "../src/net/scopes";
import { handleDeploy, handleUndeploy, notFound, redirectOldAddress, serveApp } from "./apps";
import { count } from "./count";
import type { Env } from "./env";
import { handlePublish } from "./publish";

const LEXICON_GARDEN_BASE = "https://lexicon.garden";

/** The OAuth client-metadata document served at `origin` + `path`. */
export function clientMetadata(origin: string, path: string, scope: string): Record<string, unknown> {
  return {
    client_id: `${origin}${path}`,
    client_name: "AppSpec wizard",
    client_uri: origin,
    redirect_uris: [origin],
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    scope,
    token_endpoint_auth_method: "none",
    application_type: "web",
    dpop_bound_access_tokens: true,
  };
}

function metadataResponse(url: URL, scope: string): Response {
  const origin = `${url.protocol}//${url.host}`;
  return new Response(JSON.stringify(clientMetadata(origin, url.pathname, scope)), {
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "public, max-age=3600",
    },
  });
}

/** The did:web document for the worker's host, naming its `#wizard` service. */
export function didDocument(url: URL): Record<string, unknown> {
  return {
    "@context": ["https://www.w3.org/ns/did/v1"],
    id: wizardDid(url.host),
    service: [{ id: "#wizard", type: "AppSpecWizard", serviceEndpoint: url.origin }],
  };
}

function corsHeaders(): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  };
}

async function lexiconGardenProxy(request: Request, url: URL): Promise<Response> {
  const upstreamUrl = `${LEXICON_GARDEN_BASE}${url.pathname.replace(/^\/lexicon-garden/, "")}${url.search}`;
  let response: Response;
  try {
    response = await fetch(upstreamUrl, { method: request.method, headers: { Accept: "application/json" } });
  } catch {
    return Response.json({ error: "Lexicon Garden is unreachable" }, { status: 502, headers: corsHeaders() });
  }
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(corsHeaders())) headers.set(name, value);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

/** A packed library file, which every app loads from its own origin: readable from any origin. */
async function packedLibrary(request: Request, env: Env): Promise<Response> {
  const response = await env.ASSETS.fetch(request);
  const headers = new Headers(response.headers);
  headers.set("Access-Control-Allow-Origin", "*");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

async function answer(request: Request, env: Env, url: URL): Promise<Response> {
  // www goes on to the bare address, the one sign-in is set up for (build-log entry 39).
  if (url.hostname.startsWith("www.")) {
    url.hostname = url.hostname.slice("www.".length);
    return Response.redirect(url.toString(), 301);
  }
  // An app's own host: its files alone (build-log entry 54).
  const label = appLabelOfHost(url.hostname, stageOf(env.STAGE));
  if (label === "") return notFound();
  if (label !== undefined) return serveApp(request, env, url, label);
  if (url.pathname === "/client-metadata.json") return metadataResponse(url, narrowScope(url.host));
  if (url.pathname === "/client-metadata-compat.json") return metadataResponse(url, BROAD_SCOPE);
  if (url.pathname.startsWith("/lexicon-garden/")) {
    if (request.method === "OPTIONS") return new Response(null, { headers: corsHeaders() });
    return lexiconGardenProxy(request, url);
  }
  if (url.pathname === "/.well-known/did.json") return Response.json(didDocument(url));
  if (url.pathname === "/api/publish" && request.method === "POST") return handlePublish(request, env, url);
  if (url.pathname === "/api/deploy" && request.method === "POST") return handleDeploy(request, env, url);
  if (url.pathname === "/api/undeploy" && request.method === "POST") return handleUndeploy(request, env, url);
  if (url.pathname.startsWith("/apps/")) return redirectOldAddress(env, url);
  if (url.pathname.startsWith("/gen-libs/")) return packedLibrary(request, env);
  return env.ASSETS.fetch(request);
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const response = await answer(request, env, url);
    // Counted after the answer is sent, so nobody waits for it.
    ctx.waitUntil(count(request, env, url, response));
    return response;
  },
} satisfies ExportedHandler<Env>;
