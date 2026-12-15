/**
 * Deployed apps (build-log entries 40 points 5 and 6, and 54; `builder/ui-spec.md` § 7
 * item 5 point 1, in appspec-design). Each app is served at the root of a subdomain of its own,
 * `{slug}--{handle's first label}.starting.place` (`src/net/app-address.ts`), so no two apps,
 * and no app and the wizard, share an origin, and with it the sign-in library's stored sessions.
 *
 * The bucket holds, for each address's label:
 * - `sites/{label}.json`, who owns it: the author's DID, handle, the app's slug and id, its
 *   sign-in scope, and the folder its files are served from. First come, first served; an app
 *   keeps its label for good.
 * - `files/{label}/@{version}/…`, the app's files, one folder for each deploy (triage B3). An
 *   app deployed before folders were kept has its files straight under `files/{label}/` and no
 *   folder in its claim, until its next deploy.
 * and two lookups: `owners/{did}/{appId}.json`, the label an app took, and
 * `paths/{handle}/{slug}.json`, the label for an address of the first kind,
 * `/apps/{handle}/{slug}/`, which is sent on to the app's own address.
 *
 * `POST /api/deploy`, with a service-auth token naming `place.starting.deployApp`, finds the
 * app's label (its own if it has one; the natural one if free; else the natural one with
 * characters from the author's DID added) and writes the files into a new folder. Only then does
 * it switch the claim to that folder, in one write, and delete the folder it replaced: a
 * visitor gets the whole old version or the whole new one, whether a deploy fails partway or
 * two deploys of the same app overlap.
 * Another of the author's apps holding the label is refused, unless that app's design is gone
 * from the author's repo: then the old app is taken down and the label is the new app's
 * (triage B10, ruled 2026-12-12).
 *
 * `POST /api/undeploy`, with the same token, takes an app down: its files, its claim and its
 * lookups, so its address stops serving and its name is free (`builder/ui-spec.md` § 7 item 13
 * point 5). The dashboard sends it before deleting the app's design.
 */

import { appHost, appLabel, didSuffix, LABEL, labelOfStage, stageOf } from "../src/net/app-address";
import { APP_COLLECTION, DEPLOY_METHOD, wizardAudience } from "../src/net/scopes";
import { json, refuse, type Env } from "./env";
import { isHandle, pdsOf, resolveDid } from "./identity";
import { bearerOf, checkCaller } from "./service-auth";

/** Who owns an address, the app's sign-in scope, and the folder its files are served from: `sites/{label}.json`. */
export interface Site { did: string; handle: string; slug: string; appId: string; scope: string; version?: string }

/** One file in a deploy request: text as given, or bytes in base64. */
export interface DeployFile { path: string; text?: string; base64?: string }
export interface DeployRequest { appId: string; slug: string; scope: string; files: DeployFile[] }

/** The app's name in lowercase with hyphens. */
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
/** A file path inside the app: segments of safe characters, no `.` or `..`, no leading slash. */
const PATH = /^(?!.*(^|\/)\.{1,2}(\/|$))[A-Za-z0-9._-]+(\/[A-Za-z0-9._-]+)*$/;
/** The name the worker answers itself, which an app's own file may not take. */
const RESERVED = new Set(["client-metadata.json"]);
const MAX_FILES = 1000;
/** How many characters from the DID a clash adds, tried in turn while each is held by another account. */
const SUFFIX_LENGTHS = [4, 8, 12, 16];

const TYPES: Record<string, string> = {
  html: "text/html; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  mjs: "text/javascript; charset=utf-8",
  css: "text/css; charset=utf-8",
  json: "application/json",
  map: "application/json",
  txt: "text/plain; charset=utf-8",
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  ico: "image/x-icon",
  woff2: "font/woff2",
};

export function contentTypeOf(path: string): string {
  const ext = path.slice(path.lastIndexOf(".") + 1).toLowerCase();
  return TYPES[ext] ?? "application/octet-stream";
}

export const siteKey = (label: string): string => `sites/${label}.json`;
export const filesPrefix = (label: string): string => `files/${label}/`;
/** One deploy's folder. `@` begins no app file's path (`PATH`), so a folder never meets an old app's own files. */
export const versionPrefix = (label: string, version: string): string => `files/${label}/@${version}/`;
/** Where a site's files are served from: its folder, or straight under its label if it has none yet. */
const servedPrefix = (label: string, site: Site): string =>
  site.version === undefined ? filesPrefix(label) : versionPrefix(label, site.version);
/** A new deploy's folder name: when it began, then random characters, so two deploys never share one. */
const newVersion = (): string => `${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
/** A folder neither served nor replaced is a deploy's that never switched, once it is this old. */
const ABANDONED_MS = 60 * 60 * 1000;
const ownerKey = (did: string, appId: string): string => `owners/${did}/${appId}.json`;
const pathKey = (handle: string, slug: string): string => `paths/${handle.toLowerCase()}/${slug}.json`;

async function readJson<T>(env: Env, key: string): Promise<T | undefined> {
  const object = await env.APPS.get(key);
  if (!object) return undefined;
  try {
    return (await object.json()) as T;
  } catch {
    return undefined;
  }
}

const putJson = (env: Env, key: string, value: unknown): Promise<unknown> =>
  env.APPS.put(key, JSON.stringify(value), { httpMetadata: { contentType: "application/json" } });

export const readSite = (env: Env, label: string): Promise<Site | undefined> => readJson<Site>(env, siteKey(label));

function bytesOf(file: DeployFile): Uint8Array | string | undefined {
  if (typeof file.text === "string") return file.text;
  if (typeof file.base64 !== "string") return undefined;
  try {
    return Uint8Array.from(atob(file.base64), (c) => c.charCodeAt(0));
  } catch {
    return undefined;
  }
}

function validRequest(body: unknown): DeployRequest | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const { appId, slug, scope, files } = body as Record<string, unknown>;
  if (typeof appId !== "string" || !/^[A-Za-z0-9._:~-]{1,512}$/.test(appId)) return undefined;
  if (typeof slug !== "string" || slug.length > 63 || !SLUG.test(slug)) return undefined;
  if (typeof scope !== "string" || !scope.split(" ").includes("atproto")) return undefined;
  if (!Array.isArray(files) || files.length === 0 || files.length > MAX_FILES) return undefined;
  const paths = new Set<string>();
  for (const f of files as unknown[]) {
    const file = f as DeployFile;
    if (typeof file?.path !== "string" || !PATH.test(file.path) || RESERVED.has(file.path)) return undefined;
    if (paths.has(file.path) || bytesOf(file) === undefined) return undefined;
    paths.add(file.path);
  }
  if (!paths.has("index.html")) return undefined;
  return { appId, slug, scope, files: files as DeployFile[] };
}

/**
 * Whether the app's design is known to be gone from the author's repo: their PDS answers that
 * it has no such record. Any other answer, or none, counts as still there.
 */
export async function designGone(did: string, appId: string): Promise<boolean> {
  try {
    const doc = await resolveDid(did);
    const pds = doc && pdsOf(doc);
    if (!pds) return false;
    const q = new URLSearchParams({ repo: did, collection: APP_COLLECTION, rkey: appId });
    const res = await fetch(`${pds}/xrpc/com.atproto.repo.getRecord?${q}`, { headers: { Accept: "application/json" } });
    if (res.ok) return false;
    const answer = (await res.json().catch(() => ({}))) as { error?: unknown };
    return res.status === 400 && answer.error === "RecordNotFound";
  } catch {
    return false;
  }
}

/** Deletes every key under `prefix`: the whole list first, since deleting while paging can skip keys; then at most 1000 a call, R2's limit. */
async function deletePrefix(env: Env, prefix: string): Promise<void> {
  const keys: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await env.APPS.list(cursor === undefined ? { prefix } : { prefix, cursor });
    for (const object of page.objects) keys.push(object.key);
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor !== undefined);
  for (let i = 0; i < keys.length; i += 1000) await env.APPS.delete(keys.slice(i, i + 1000));
}

/** Takes the app at `label` down: its files, its old-style address, its claim and its owner lookup. */
export async function takeDown(env: Env, label: string, site: Site): Promise<void> {
  await deletePrefix(env, filesPrefix(label));
  const path = pathKey(site.handle, site.slug);
  if ((await readJson<{ label: string }>(env, path))?.label === label) await env.APPS.delete(path);
  await env.APPS.delete(ownerKey(site.did, site.appId));
  await env.APPS.delete(siteKey(label));
}

/**
 * The label an app deploys to: the one it already took; else its natural label if free; else,
 * the natural label being another account's, the label with characters from the author's DID
 * added. A label held by another of the author's apps is refused, unless that app's design is
 * gone, when the old app is taken down and the label given to this one. The live site counts a
 * label ending in `--stg`, the staging copy's, as held (build-log entry 69).
 */
export async function labelFor(
  env: Env,
  caller: { did: string; handle: string },
  appId: string,
  slug: string,
): Promise<{ label: string } | { refused: "slug-taken" | "slug-taken-elsewhere" }> {
  const owned = await readJson<{ label: string }>(env, ownerKey(caller.did, appId));
  if (owned && (await readSite(env, owned.label))?.did === caller.did) return { label: owned.label };
  const stage = stageOf(env.STAGE);
  const candidates = [appLabel(slug, caller.handle, "", stage)];
  for (const length of SUFFIX_LENGTHS) candidates.push(appLabel(slug, caller.handle, await didSuffix(caller.did, length), stage));
  for (const label of candidates) {
    if (!labelOfStage(label, stage)) continue;
    const held = await readSite(env, label);
    if (!held) return { label };
    if (held.did !== caller.did) continue;
    if (held.appId === appId) return { label };
    if (!(await designGone(caller.did, held.appId))) return { refused: "slug-taken" };
    await takeDown(env, label, held);
    return { label };
  }
  return { refused: "slug-taken-elsewhere" };
}

/** Writes files under `prefix`. */
export async function writeFiles(env: Env, prefix: string, files: { path: string; bytes: Uint8Array | string }[]): Promise<void> {
  for (const file of files) {
    await env.APPS.put(prefix + file.path, file.bytes, { httpMetadata: { contentType: contentTypeOf(file.path) } });
  }
}

/**
 * After a switch to `served`: deletes the folder it replaced, files kept from before folders, and
 * any folder older than an hour, a deploy's that failed or stopped before its switch. A newer
 * folder is left alone: another deploy may still be writing it.
 */
async function clearOld(env: Env, label: string, served: string, replaced: string | undefined): Promise<void> {
  const prefix = filesPrefix(label);
  const stale: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await env.APPS.list(cursor === undefined ? { prefix } : { prefix, cursor });
    for (const { key } of page.objects) {
      const rest = key.slice(prefix.length);
      if (!rest.startsWith("@")) {
        stale.push(key);
        continue;
      }
      const folder = rest.slice(1, rest.indexOf("/"));
      if (folder === served) continue;
      const began = Number(folder.split("-")[0]);
      if (folder === replaced || !(Date.now() - began < ABANDONED_MS)) stale.push(key);
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor !== undefined);
  for (let i = 0; i < stale.length; i += 1000) await env.APPS.delete(stale.slice(i, i + 1000));
}

export async function handleDeploy(request: Request, env: Env, url: URL): Promise<Response> {
  const checked = await checkCaller(bearerOf(request), wizardAudience(url.host), DEPLOY_METHOD);
  if (!checked.ok) return refuse(checked.why, 401);
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return refuse("bad-request", 400);
  }
  const deploy = validRequest(body);
  if (!deploy) return refuse("bad-request", 400);
  const { did, handle } = checked.caller;

  let label: string | undefined;
  try {
    const found = await labelFor(env, checked.caller, deploy.appId, deploy.slug);
    if ("refused" in found) return refuse(found.refused, 409);
    label = found.label;
    const site: Site = { did, handle, slug: deploy.slug, appId: deploy.appId, scope: deploy.scope };
    // The claim first, so the address is the app's even if storing its files fails. An address
    // already the app's keeps its claim, and with it the folder it serves, until the switch.
    const held = await readSite(env, label);
    if (held?.did !== did || held.appId !== deploy.appId) await putJson(env, siteKey(label), site);
    await putJson(env, ownerKey(did, deploy.appId), { label });
    await putJson(env, pathKey(handle, deploy.slug), { label });
    const version = newVersion();
    await writeFiles(env, versionPrefix(label, version), deploy.files.map((f) => ({ path: f.path, bytes: bytesOf(f)! })));
    // The switch: one write, so the app is served whole from the old folder or the new one.
    const replaced = (await readSite(env, label))?.version;
    await putJson(env, siteKey(label), { ...site, version });
    await clearOld(env, label, version, replaced);
  } catch (err) {
    console.error("deploy: storage failed", label, err);
    return refuse("storage-failed", 502);
  }
  return json({ address: `${url.protocol}//${appHost(label, url.host)}/` });
}

/** Takes the caller's app down, if it has a deployed copy; answers `{ removed }` either way. */
export async function handleUndeploy(request: Request, env: Env, url: URL): Promise<Response> {
  const checked = await checkCaller(bearerOf(request), wizardAudience(url.host), DEPLOY_METHOD);
  if (!checked.ok) return refuse(checked.why, 401);
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return refuse("bad-request", 400);
  }
  const appId = (body as { appId?: unknown } | null)?.appId;
  if (typeof appId !== "string" || !/^[A-Za-z0-9._:~-]{1,512}$/.test(appId)) return refuse("bad-request", 400);
  const { did } = checked.caller;
  try {
    const owned = await readJson<{ label: string }>(env, ownerKey(did, appId));
    if (!owned) return json({ removed: false });
    const site = await readSite(env, owned.label);
    if (site?.did === did && site.appId === appId) {
      await takeDown(env, owned.label, site);
      return json({ removed: true });
    }
    await env.APPS.delete(ownerKey(did, appId));
    return json({ removed: false });
  } catch (err) {
    console.error("undeploy: storage failed", appId, err);
    return refuse("storage-failed", 502);
  }
}

/** The deployed app's OAuth client metadata: a public browser client at the root of its own origin. */
export function appClientMetadata(origin: string, site: Site): Record<string, unknown> {
  return {
    client_id: `${origin}/client-metadata.json`,
    client_name: site.slug,
    client_uri: `${origin}/`,
    redirect_uris: [`${origin}/`],
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    scope: site.scope,
    token_endpoint_auth_method: "none",
    application_type: "web",
    dpop_bound_access_tokens: true,
  };
}

export const notFound = (): Response =>
  new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });

/**
 * A request to an app's own host, `{label}.starting.place`: its files, `index.html` where the
 * path names no file, and its client metadata. Nothing of the wizard.
 */
export async function serveApp(request: Request, env: Env, url: URL, label: string): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD") return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
  if (!LABEL.test(label)) return notFound();
  let path: string;
  try {
    path = decodeURIComponent(url.pathname.slice(1));
  } catch {
    return notFound();
  }
  if (path.split("/").some((s) => s === ".." || s === ".")) return notFound();
  const site = await readSite(env, label);
  if (!site) return notFound();

  if (path === "client-metadata.json") {
    return new Response(JSON.stringify(appClientMetadata(url.origin, site)), {
      headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=600" },
    });
  }

  const prefix = servedPrefix(label, site);
  if (path === "" || path.endsWith("/")) path += "index.html";
  let object = await env.APPS.get(prefix + path, { onlyIf: request.headers });
  // A path whose last part has no extension is one of the app's own pages: its index.html.
  if (!object && !/\.[A-Za-z0-9]+$/.test(path)) object = await env.APPS.get(`${prefix}index.html`, { onlyIf: request.headers });
  if (!object) return notFound();

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("ETag", object.httpEtag);
  headers.set("Cache-Control", "no-cache");
  if (!("body" in object)) return new Response(null, { status: 304, headers });
  return new Response(request.method === "HEAD" ? null : object.body, { headers });
}

/**
 * An address of the first kind on the wizard's host, `/apps/{handle}/{slug}/…`: app code is
 * never served from the wizard's origin again. Sent on to the app's own address when the
 * registry knows it, path and query kept; otherwise not found.
 */
export async function redirectOldAddress(env: Env, url: URL): Promise<Response> {
  const match = /^\/apps\/([^/]+)\/([^/]+)(\/.*)?$/.exec(url.pathname);
  if (!match) return notFound();
  let handle: string, slug: string;
  try {
    handle = decodeURIComponent(match[1]!).toLowerCase();
    slug = decodeURIComponent(match[2]!);
  } catch {
    return notFound();
  }
  if (!isHandle(handle) || !SLUG.test(slug)) return notFound();
  const found = await readJson<{ label: string }>(env, pathKey(handle, slug));
  if (!found || !LABEL.test(found.label)) return notFound();
  const rest = match[3] ?? "/";
  return Response.redirect(`${url.protocol}//${appHost(found.label, url.host)}${rest}${url.search}`, 301);
}
