/**
 * For the worker's unit tests: keys and tokens made in the test, a fake network that answers
 * only the addresses a test gives it (any other address fails the test), and an in-memory R2
 * bucket and count database with the calls the worker makes (`./memory-bucket.ts`,
 * `./memory-counts.ts`).
 */

import { p256 } from "@noble/curves/nist.js";
import { secp256k1 } from "@noble/curves/secp256k1.js";
import { vi } from "vitest";
import type { Env } from "./env";
import { base58Encode, type Curve, type DidDocument } from "./identity";
import { fakeBucket } from "./memory-bucket";
import { fakeCounts } from "./memory-counts";

export { fakeBucket };

export interface Person { did: string; handle: string; curve: Curve; privateKey: Uint8Array; doc: DidDocument }

const PREFIX: Record<Curve, number[]> = { secp256k1: [0xe7, 0x01], p256: [0x80, 0x24] };

export function aPerson(handle = "alice.example.com", curve: Curve = "secp256k1", did = "did:plc:aaaaaaaaaaaaaaaaaaaaaaaa"): Person {
  const c = curve === "secp256k1" ? secp256k1 : p256;
  const privateKey = c.utils.randomPrivateKey();
  const publicKey = c.getPublicKey(privateKey, true);
  const doc: DidDocument = {
    id: did,
    alsoKnownAs: [`at://${handle}`],
    verificationMethod: [{ id: `${did}#atproto`, type: "Multikey", controller: did, publicKeyMultibase: "z" + base58Encode(Uint8Array.from([...PREFIX[curve], ...publicKey])) }],
    service: [{ id: "#atproto_pds", type: "AtprotoPersonalDataServer", serviceEndpoint: "https://pds.example" }],
  };
  return { did, handle, curve, privateKey, doc };
}

const b64url = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const part = (v: unknown): string => b64url(new TextEncoder().encode(JSON.stringify(v)));

/** A service-auth token as a PDS signs it, with any claim overridden. */
export function aToken(person: Person, claims: Record<string, unknown>, signer: Person = person): string {
  const header = part({ typ: "JWT", alg: person.curve === "secp256k1" ? "ES256K" : "ES256" });
  const body = part({ iss: person.did, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 60, jti: "x", ...claims });
  const c = signer.curve === "secp256k1" ? secp256k1 : p256;
  const sig = c.sign(new TextEncoder().encode(`${header}.${body}`), signer.privateKey, { prehash: true, lowS: true }).toCompactRawBytes();
  return `${header}.${body}.${b64url(sig)}`;
}

export type Route = (req: Request) => Response | Promise<Response>;

/** Installs a fake `fetch` answering by address prefix; returns the log of requests. */
export function fakeNetwork(routes: Record<string, Route>): Request[] {
  const log: Request[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(input, init);
    log.push(req.clone());
    const key = Object.keys(routes).filter((k) => req.url.startsWith(k)).sort((a, b) => b.length - a.length)[0];
    if (!key) throw new Error(`unexpected network call: ${req.method} ${req.url}`);
    return routes[key]!(req);
  });
  return log;
}

/** The routes a person's identity needs: their DID document and their handle's DNS record. */
export function identityRoutes(person: Person, handleDid = person.did): Record<string, Route> {
  return {
    [`https://plc.directory/${person.did}`]: () => Response.json(person.doc),
    [`https://cloudflare-dns.com/dns-query?name=_atproto.${person.handle}`]: () =>
      Response.json({ Answer: [{ data: `"did=${handleDid}"` }] }),
  };
}

/** What the worker is handed beside a request, holding the work left for after the answer: `settled` waits for it. */
export function aContext(): ExecutionContext & { settled: () => Promise<void> } {
  const left: Promise<unknown>[] = [];
  return {
    waitUntil: (work: Promise<unknown>) => void left.push(work),
    passThroughOnException: () => {},
    settled: async () => void (await Promise.all(left)),
  } as never;
}

/** An env with a fake bucket, a fake count database and made-up secrets. */
export function anEnv(): Env & { APPS: ReturnType<typeof fakeBucket>; COUNTS: ReturnType<typeof fakeCounts> } {
  return {
    ASSETS: { fetch: vi.fn(async () => new Response("the page")) } as unknown as Fetcher,
    APPS: fakeBucket(),
    COUNTS: fakeCounts(),
    STARTING_PLACE_APP_PASSWORD: "app-password",
    CF_DNS_API_TOKEN: "dns-token",
    CF_ZONE_ID: "zone1",
  };
}
