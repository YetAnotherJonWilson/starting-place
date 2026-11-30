/**
 * `POST /api/publish` (`builder/ui-spec.md` § 3 item 6 and § 6 item 20, in appspec-design;
 * experiment-log entry 40, *Publishing*), carried from the old builder's route. One lexicon per
 * request, `{ nsid, doc }`, with a service-auth token naming `place.starting.publishLexicons`.
 * The name must sit under the caller's handle segments. The worker writes it into the
 * @starting.place account as a `com.atproto.lexicon.schema` record keyed by its name, then
 * makes the `_lexicon` TXT record for the name's authority in the starting.place zone. Each
 * is skipped when already there, so a repeat is safe.
 */

import { isUnderHandle } from "../src/net/handle-names";
import { PUBLISH_METHOD, wizardAudience } from "../src/net/scopes";
import { json, refuse, type Env } from "./env";
import { pdsOf, resolveDid } from "./identity";
import { bearerOf, checkCaller } from "./service-auth";

/** The @starting.place account (experiment-log entry 39). */
export const LEXICON_ACCOUNT = { handle: "starting.place", did: "did:plc:fofe6qxqwtvkcxiq5nladeck" };
export const SCHEMA_COLLECTION = "com.atproto.lexicon.schema";
export const ZONE = "starting.place";
export const CLOUDFLARE_API = "https://api.cloudflare.com/client/v4";

interface Session { pds: string; jwt: string; until: number }
/** The account's session, kept a while per isolate: the PDS limits how often an account signs in. */
const sessions = new WeakMap<Env, Session>();
const SESSION_MS = 15 * 60 * 1000;

async function session(env: Env): Promise<Session> {
  const kept = sessions.get(env);
  if (kept && kept.until > Date.now()) return kept;
  const doc = await resolveDid(LEXICON_ACCOUNT.did);
  const pds = doc && pdsOf(doc);
  if (!pds) throw new Error("no PDS for the lexicon account");
  const res = await fetch(`${pds}/xrpc/com.atproto.server.createSession`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ identifier: LEXICON_ACCOUNT.handle, password: env.STARTING_PLACE_APP_PASSWORD }),
  });
  if (!res.ok) throw new Error(`createSession ${res.status}`);
  const body = (await res.json()) as { did?: string; accessJwt?: string };
  if (body.did !== LEXICON_ACCOUNT.did || !body.accessJwt) throw new Error("signed in as another account");
  const made = { pds, jwt: body.accessJwt, until: Date.now() + SESSION_MS };
  sessions.set(env, made);
  return made;
}

/** The same JSON with keys in a fixed order, for comparing with what is there. */
function canonical(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(canonical);
  if (v !== null && typeof v === "object") {
    return Object.fromEntries(Object.keys(v).sort().map((k) => [k, canonical((v as Record<string, unknown>)[k])]));
  }
  return v;
}

/** Writes the schema record unless the same one is there; its address. */
async function writeSchema(env: Env, nsid: string, doc: Record<string, unknown>): Promise<string> {
  const s = await session(env);
  const record = { $type: SCHEMA_COLLECTION, ...doc };
  const q = new URLSearchParams({ repo: LEXICON_ACCOUNT.did, collection: SCHEMA_COLLECTION, rkey: nsid });
  const there = await fetch(`${s.pds}/xrpc/com.atproto.repo.getRecord?${q}`);
  if (there.ok) {
    const found = (await there.json()) as { uri?: string; value?: unknown };
    if (found.uri && JSON.stringify(canonical(found.value)) === JSON.stringify(canonical(record))) return found.uri;
  }
  const res = await fetch(`${s.pds}/xrpc/com.atproto.repo.putRecord`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${s.jwt}` },
    body: JSON.stringify({ repo: LEXICON_ACCOUNT.did, collection: SCHEMA_COLLECTION, rkey: nsid, record }),
  });
  if (!res.ok) {
    sessions.delete(env);
    throw new Error(`putRecord ${res.status}`);
  }
  const body = (await res.json()) as { uri?: string };
  return body.uri ?? `at://${LEXICON_ACCOUNT.did}/${SCHEMA_COLLECTION}/${nsid}`;
}

/** The `_lexicon` record's name for an NSID: its authority reversed into a domain. */
export function lexiconRecordName(nsid: string): string {
  return `_lexicon.${nsid.split(".").slice(0, -1).reverse().join(".")}`;
}

/** Makes the `_lexicon` TXT record pointing at the lexicon account, unless one is there. Quoted, as Cloudflare asks of TXT content. */
async function ensureDnsRecord(env: Env, nsid: string): Promise<void> {
  const name = lexiconRecordName(nsid);
  const headers = { Authorization: `Bearer ${env.CF_DNS_API_TOKEN}`, "Content-Type": "application/json" };
  const base = `${CLOUDFLARE_API}/zones/${env.CF_ZONE_ID}/dns_records`;
  const listed = await fetch(`${base}?${new URLSearchParams({ type: "TXT", name })}`, { headers });
  if (!listed.ok) throw new Error(`DNS list ${listed.status}`);
  const { result } = (await listed.json()) as { result?: unknown[] };
  if (result && result.length > 0) return;
  const made = await fetch(base, {
    method: "POST",
    headers,
    body: JSON.stringify({ type: "TXT", name, content: `"did=${LEXICON_ACCOUNT.did}"`, ttl: 3600 }),
  });
  if (!made.ok) throw new Error(`DNS create ${made.status}`);
}

export async function handlePublish(request: Request, env: Env, url: URL): Promise<Response> {
  const checked = await checkCaller(bearerOf(request), wizardAudience(url.host), PUBLISH_METHOD);
  if (!checked.ok) return refuse(checked.why, 401);
  let body: { nsid?: unknown; doc?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return refuse("bad-request", 400);
  }
  const { nsid, doc } = body;
  if (typeof nsid !== "string" || typeof doc !== "object" || doc === null || Array.isArray(doc)) {
    return refuse("bad-request", 400);
  }
  const lexicon = doc as Record<string, unknown>;
  if (lexicon.lexicon !== 1 || lexicon.id !== nsid) return refuse("bad-request", 400);
  if (!isUnderHandle(nsid, checked.caller.handle)) return refuse("name-not-yours", 403);

  let uri: string;
  try {
    uri = await writeSchema(env, nsid, lexicon);
  } catch (err) {
    console.error("publish: schema write failed", nsid, err);
    return refuse("write-failed", 502);
  }
  try {
    await ensureDnsRecord(env, nsid);
  } catch (err) {
    console.error("publish: DNS record failed", nsid, err);
    return refuse("dns-failed", 502);
  }
  return json({ uri });
}
