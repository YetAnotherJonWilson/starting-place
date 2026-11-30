/**
 * The caller check (`builder/ui-spec.md` § 3 item 6, *Publishing and the caller check*, in
 * appspec-design). The browser asks the person's own PDS for a short-lived service-auth token
 * addressed to the worker and naming one method, and sends it as the bearer token. The worker
 * checks its signature against the signing key in the person's DID document, with the audience,
 * the method and the expiry, takes the handle from that document and confirms it resolves back
 * to the DID. No shared secret, no session on the worker; the PDS vouches.
 */

import { handleOf, resolveDid, resolveHandle, signingKeyOf, verifySignature, type Curve } from "./identity";

export interface Caller { did: string; handle: string }

/** Why a token was refused; the browser words each one (`src/net/generate.ts`). */
export type CallerRefusal = "no-token" | "bad-token" | "expired" | "wrong-audience" | "wrong-method" | "no-identity" | "bad-signature" | "handle-mismatch";

/** The longest a token may live, from now: an hour, the most a PDS issues for a named method. */
const MOST_SECONDS = 60 * 60;
/** Leeway for the two clocks. */
const SKEW_SECONDS = 30;

const ALG: Record<string, Curve> = { ES256K: "secp256k1", ES256: "p256" };

function base64url(text: string): Uint8Array {
  const b64 = text.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

function jsonPart(text: string): Record<string, unknown> | undefined {
  try {
    const value: unknown = JSON.parse(new TextDecoder().decode(base64url(text)));
    return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}

/** The bearer token in a request's Authorization header. */
export function bearerOf(request: Request): string | undefined {
  const header = request.headers.get("Authorization") ?? "";
  const match = /^Bearer\s+(\S+)$/i.exec(header);
  return match?.[1];
}

/** Checks a service-auth token for `audience` and `method`; the caller, or why not. */
export async function checkCaller(
  token: string | undefined,
  audience: string,
  method: string,
  now: number = Date.now() / 1000,
): Promise<{ ok: true; caller: Caller } | { ok: false; why: CallerRefusal }> {
  if (!token) return { ok: false, why: "no-token" };
  const parts = token.split(".");
  if (parts.length !== 3) return { ok: false, why: "bad-token" };
  const [h, p, s] = parts as [string, string, string];
  const header = jsonPart(h);
  const claims = jsonPart(p);
  if (!header || !claims) return { ok: false, why: "bad-token" };
  const curve = ALG[String(header.alg)];
  const { iss, aud, exp, lxm } = claims;
  if (!curve || typeof iss !== "string" || typeof exp !== "number") return { ok: false, why: "bad-token" };
  if (exp <= now - SKEW_SECONDS || exp > now + MOST_SECONDS + SKEW_SECONDS) return { ok: false, why: "expired" };
  if (aud !== audience) return { ok: false, why: "wrong-audience" };
  if (lxm !== method) return { ok: false, why: "wrong-method" };
  // A person's token is issued by their DID alone; a service name after it is some other service's.
  if (iss.includes("#")) return { ok: false, why: "bad-token" };

  const doc = await resolveDid(iss);
  const key = doc && signingKeyOf(doc);
  const handle = doc && handleOf(doc);
  if (!doc || !key || !handle) return { ok: false, why: "no-identity" };
  if (key.curve !== curve) return { ok: false, why: "bad-signature" };
  let signature: Uint8Array;
  try {
    signature = base64url(s);
  } catch {
    return { ok: false, why: "bad-token" };
  }
  if (!verifySignature(key, new TextEncoder().encode(`${h}.${p}`), signature)) return { ok: false, why: "bad-signature" };
  if ((await resolveHandle(handle)) !== iss) return { ok: false, why: "handle-mismatch" };
  return { ok: true, caller: { did: iss, handle } };
}
