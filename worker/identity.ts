/**
 * Who a DID is: its document (the PLC directory for `did:plc`, the host's `/.well-known/did.json`
 * for `did:web`), the atproto signing key in it, the handle it claims, and whether that handle
 * resolves back to it (a `_atproto` TXT record through DNS over HTTPS, or the handle's
 * `/.well-known/atproto-did`). Every lookup goes through the global `fetch`.
 */

import { p256 } from "@noble/curves/nist.js";
import { secp256k1 } from "@noble/curves/secp256k1.js";

export const PLC_DIRECTORY = "https://plc.directory";
export const DNS_OVER_HTTPS = "https://cloudflare-dns.com/dns-query";

export interface DidDocument {
  id: string;
  alsoKnownAs?: string[];
  verificationMethod?: { id: string; type: string; controller?: string; publicKeyMultibase?: string }[];
  service?: { id: string; type: string; serviceEndpoint: string }[];
}

export type Curve = "secp256k1" | "p256";
export interface SigningKey { curve: Curve; publicKey: Uint8Array }

const BASE58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

/** Base58 (bitcoin alphabet) to bytes; throws on a character outside it. */
export function base58Decode(text: string): Uint8Array {
  let n = 0n;
  for (const ch of text) {
    const i = BASE58.indexOf(ch);
    if (i < 0) throw new Error("not base58");
    n = n * 58n + BigInt(i);
  }
  const bytes: number[] = [];
  while (n > 0n) {
    bytes.unshift(Number(n % 256n));
    n /= 256n;
  }
  for (const ch of text) {
    if (ch !== "1") break;
    bytes.unshift(0);
  }
  return Uint8Array.from(bytes);
}

/** Bytes to base58 (bitcoin alphabet). */
export function base58Encode(bytes: Uint8Array): string {
  let n = 0n;
  for (const b of bytes) n = n * 256n + BigInt(b);
  let out = "";
  while (n > 0n) {
    out = BASE58[Number(n % 58n)] + out;
    n /= 58n;
  }
  for (const b of bytes) {
    if (b !== 0) break;
    out = "1" + out;
  }
  return out;
}

/** The two multicodec prefixes atproto keys carry: secp256k1-pub (0xe7) and p256-pub (0x1200), as varints. */
const MULTICODEC: { curve: Curve; prefix: number[] }[] = [
  { curve: "secp256k1", prefix: [0xe7, 0x01] },
  { curve: "p256", prefix: [0x80, 0x24] },
];

/** A `Multikey` key's `publicKeyMultibase` (`z` + base58 of the multicodec prefix and the compressed point). */
export function parseMultikey(multibase: string): SigningKey | undefined {
  if (!multibase.startsWith("z")) return undefined;
  let bytes: Uint8Array;
  try {
    bytes = base58Decode(multibase.slice(1));
  } catch {
    return undefined;
  }
  for (const { curve, prefix } of MULTICODEC) {
    if (prefix.every((b, i) => bytes[i] === b)) return { curve, publicKey: bytes.slice(prefix.length) };
  }
  return undefined;
}

/** The atproto signing key (`#atproto`) in a DID document. */
export function signingKeyOf(doc: DidDocument): SigningKey | undefined {
  const method = doc.verificationMethod?.find((m) => m.id === "#atproto" || m.id === `${doc.id}#atproto`);
  if (!method?.publicKeyMultibase) return undefined;
  if (method.type === "Multikey") return parseMultikey(method.publicKeyMultibase);
  // The older key types carry the bare point, uncompressed, the curve named by the type.
  const legacy: Record<string, Curve> = {
    EcdsaSecp256k1VerificationKey2019: "secp256k1",
    EcdsaSecp256r1VerificationKey2019: "p256",
  };
  const curve = legacy[method.type];
  if (!curve || !method.publicKeyMultibase.startsWith("z")) return undefined;
  try {
    return { curve, publicKey: base58Decode(method.publicKeyMultibase.slice(1)) };
  } catch {
    return undefined;
  }
}

/** The handle a DID document claims, from its first `at://` name. */
export function handleOf(doc: DidDocument): string | undefined {
  const aka = doc.alsoKnownAs?.find((name) => name.startsWith("at://"));
  return aka ? aka.slice("at://".length).toLowerCase() : undefined;
}

/** The PDS a DID document names. */
export function pdsOf(doc: DidDocument): string | undefined {
  const service = doc.service?.find((s) => s.id === "#atproto_pds" || s.id.endsWith("#atproto_pds"));
  return service?.serviceEndpoint.replace(/\/$/, "");
}

const DID = /^did:(plc:[a-z2-7]{24}|web:[a-zA-Z0-9.%-]+)$/;

/** A DID's document, or undefined when it cannot be had or is not this DID's. */
export async function resolveDid(did: string): Promise<DidDocument | undefined> {
  if (!DID.test(did)) return undefined;
  const url = did.startsWith("did:plc:")
    ? `${PLC_DIRECTORY}/${did}`
    : `https://${decodeURIComponent(did.slice("did:web:".length))}/.well-known/did.json`;
  try {
    const res = await fetch(url, { headers: { Accept: "application/json" } });
    if (!res.ok) return undefined;
    const doc = (await res.json()) as DidDocument;
    return doc && doc.id === did ? doc : undefined;
  } catch {
    return undefined;
  }
}

const HANDLE = /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])?$/;

/** True when the text has a handle's shape. */
export function isHandle(handle: string): boolean {
  return handle.length <= 253 && HANDLE.test(handle);
}

/** The DID a handle names: its `_atproto` TXT record, else its `/.well-known/atproto-did`. */
export async function resolveHandle(handle: string): Promise<string | undefined> {
  if (!isHandle(handle)) return undefined;
  try {
    const q = new URLSearchParams({ name: `_atproto.${handle}`, type: "TXT" });
    const res = await fetch(`${DNS_OVER_HTTPS}?${q}`, { headers: { Accept: "application/dns-json" } });
    if (res.ok) {
      const body = (await res.json()) as { Answer?: { data?: string }[] };
      const dids = (body.Answer ?? [])
        .map((a) => (a.data ?? "").replace(/^"|"$/g, ""))
        .filter((d) => d.startsWith("did="))
        .map((d) => d.slice("did=".length));
      if (dids.length === 1) return dids[0];
    }
  } catch {
    // No DNS answer: try the handle's own address.
  }
  try {
    const res = await fetch(`https://${handle}/.well-known/atproto-did`);
    if (!res.ok) return undefined;
    const did = (await res.text()).trim();
    return did.startsWith("did:") ? did : undefined;
  } catch {
    return undefined;
  }
}

/** Whether `signature` (64 bytes, r then s, low S) over `message` is the key's. */
export function verifySignature(key: SigningKey, message: Uint8Array, signature: Uint8Array): boolean {
  const curve = key.curve === "secp256k1" ? secp256k1 : p256;
  try {
    return curve.verify(signature, message, key.publicKey, { prehash: true, lowS: true, format: "compact" });
  } catch {
    return false;
  }
}
