import { afterEach, describe, expect, it, vi } from "vitest";
import { checkCaller } from "./service-auth";
import { aPerson, aToken, fakeNetwork, identityRoutes } from "./test-support";

const AUD = "did:web:starting.place#wizard";
const METHOD = "place.starting.publishLexicons";
const claims = { aud: AUD, lxm: METHOD };

afterEach(() => vi.unstubAllGlobals());

describe("the caller check", () => {
  it("accepts a secp256k1 token and gives the handle from the DID document", async () => {
    const alice = aPerson();
    fakeNetwork(identityRoutes(alice));
    expect(await checkCaller(aToken(alice, claims), AUD, METHOD)).toEqual({ ok: true, caller: { did: alice.did, handle: "alice.example.com" } });
  });

  it("accepts a P-256 token", async () => {
    const bob = aPerson("bob.example.org", "p256", "did:plc:bbbbbbbbbbbbbbbbbbbbbbbb");
    fakeNetwork(identityRoutes(bob));
    expect(await checkCaller(aToken(bob, claims), AUD, METHOD)).toMatchObject({ ok: true, caller: { handle: "bob.example.org" } });
  });

  it("refuses no token and a token that is not one", async () => {
    fakeNetwork({});
    expect(await checkCaller(undefined, AUD, METHOD)).toEqual({ ok: false, why: "no-token" });
    expect(await checkCaller("abc.def", AUD, METHOD)).toEqual({ ok: false, why: "bad-token" });
  });

  it("refuses a token past its expiry, or one that lives longer than an hour", async () => {
    const alice = aPerson();
    fakeNetwork(identityRoutes(alice));
    const now = Date.now() / 1000;
    expect(await checkCaller(aToken(alice, { ...claims, exp: now - 120 }), AUD, METHOD)).toEqual({ ok: false, why: "expired" });
    expect(await checkCaller(aToken(alice, { ...claims, exp: now + 7200 }), AUD, METHOD)).toEqual({ ok: false, why: "expired" });
  });

  it("refuses another audience, the bare DID without the service name, and another method", async () => {
    const alice = aPerson();
    fakeNetwork(identityRoutes(alice));
    expect(await checkCaller(aToken(alice, { ...claims, aud: "did:web:elsewhere.example#wizard" }), AUD, METHOD)).toEqual({ ok: false, why: "wrong-audience" });
    expect(await checkCaller(aToken(alice, { ...claims, aud: "did:web:starting.place" }), AUD, METHOD)).toEqual({ ok: false, why: "wrong-audience" });
    expect(await checkCaller(aToken(alice, { ...claims, lxm: "place.starting.deployApp" }), AUD, METHOD)).toEqual({ ok: false, why: "wrong-method" });
  });

  it("refuses a token signed by a key other than the one in the DID document", async () => {
    const alice = aPerson();
    const mallory = aPerson("mallory.example");
    fakeNetwork(identityRoutes(alice));
    expect(await checkCaller(aToken(alice, claims, mallory), AUD, METHOD)).toEqual({ ok: false, why: "bad-signature" });
  });

  it("refuses a token whose claims were changed after signing", async () => {
    const alice = aPerson();
    fakeNetwork(identityRoutes(alice));
    const [h, , s] = aToken(alice, claims).split(".");
    const other = aToken(alice, { ...claims, jti: "changed" }).split(".")[1];
    expect(await checkCaller(`${h}.${other}.${s}`, AUD, METHOD)).toEqual({ ok: false, why: "bad-signature" });
  });

  it("refuses when the DID document cannot be had", async () => {
    const alice = aPerson();
    fakeNetwork({ "https://plc.directory/": () => new Response("not found", { status: 404 }) });
    expect(await checkCaller(aToken(alice, claims), AUD, METHOD)).toEqual({ ok: false, why: "no-identity" });
  });

  it("refuses when the handle resolves to another DID", async () => {
    const alice = aPerson();
    fakeNetwork({
      ...identityRoutes(alice, "did:plc:zzzzzzzzzzzzzzzzzzzzzzzz"),
      "https://alice.example.com/.well-known/atproto-did": () => new Response("did:plc:zzzzzzzzzzzzzzzzzzzzzzzz"),
    });
    expect(await checkCaller(aToken(alice, claims), AUD, METHOD)).toEqual({ ok: false, why: "handle-mismatch" });
  });

  it("confirms the handle at its own address when DNS has no record", async () => {
    const alice = aPerson();
    fakeNetwork({
      [`https://plc.directory/${alice.did}`]: () => Response.json(alice.doc),
      "https://cloudflare-dns.com/": () => Response.json({ Answer: [] }),
      "https://alice.example.com/.well-known/atproto-did": () => new Response(`${alice.did}\n`),
    });
    expect(await checkCaller(aToken(alice, claims), AUD, METHOD)).toMatchObject({ ok: true });
  });

  it("resolves a did:web caller from its host", async () => {
    const carol = aPerson("carol.example", "secp256k1", "did:web:carol.example");
    fakeNetwork({
      "https://carol.example/.well-known/did.json": () => Response.json(carol.doc),
      "https://cloudflare-dns.com/": () => Response.json({ Answer: [{ data: '"did=did:web:carol.example"' }] }),
    });
    expect(await checkCaller(aToken(carol, claims), AUD, METHOD)).toMatchObject({ ok: true, caller: { did: "did:web:carol.example" } });
  });
});
