import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "./index";
import { lexiconRecordName } from "./publish";
import { aContext, aPerson, aToken, anEnv, fakeNetwork, identityRoutes, type Person, type Route } from "./test-support";

const LEX_DID = "did:plc:fofe6qxqwtvkcxiq5nladeck";
const NSID = "place.starting.com.example.alice.temp.recipe";
const doc = { lexicon: 1, id: NSID, defs: { main: { type: "record", key: "tid", record: { type: "object", properties: {} } } } };

afterEach(() => vi.unstubAllGlobals());

/** The network a publish meets: the caller's identity, the lexicon account's PDS, Cloudflare's DNS. */
function network(alice: Person, opts: { recordThere?: unknown; dnsThere?: boolean; putFails?: boolean; dnsFails?: boolean } = {}) {
  const records = new Map<string, unknown>(opts.recordThere ? [[NSID, opts.recordThere]] : []);
  const dns: unknown[] = opts.dnsThere ? [{ id: "r1" }] : [];
  const routes: Record<string, Route> = {
    ...identityRoutes(alice),
    [`https://plc.directory/${LEX_DID}`]: () =>
      Response.json({ id: LEX_DID, service: [{ id: "#atproto_pds", type: "AtprotoPersonalDataServer", serviceEndpoint: "https://lexpds.example/" }] }),
    "https://lexpds.example/xrpc/com.atproto.server.createSession": async (req) => {
      const body = (await req.json()) as { identifier: string; password: string };
      expect(body).toEqual({ identifier: "starting.place", password: "app-password" });
      return Response.json({ did: LEX_DID, accessJwt: "jwt" });
    },
    "https://lexpds.example/xrpc/com.atproto.repo.getRecord": (req) => {
      const value = records.get(new URL(req.url).searchParams.get("rkey") ?? "");
      return value ? Response.json({ uri: `at://${LEX_DID}/com.atproto.lexicon.schema/${NSID}`, value }) : Response.json({ error: "RecordNotFound" }, { status: 400 });
    },
    "https://lexpds.example/xrpc/com.atproto.repo.putRecord": async (req) => {
      if (opts.putFails) return new Response("no", { status: 500 });
      expect(req.headers.get("Authorization")).toBe("Bearer jwt");
      const body = (await req.json()) as { rkey: string; record: unknown; repo: string; collection: string };
      expect(body.repo).toBe(LEX_DID);
      expect(body.collection).toBe("com.atproto.lexicon.schema");
      records.set(body.rkey, body.record);
      return Response.json({ uri: `at://${LEX_DID}/com.atproto.lexicon.schema/${body.rkey}` });
    },
    "https://api.cloudflare.com/client/v4/zones/zone1/dns_records": async (req) => {
      expect(req.headers.get("Authorization")).toBe("Bearer dns-token");
      if (opts.dnsFails) return new Response("no", { status: 403 });
      if (req.method === "GET") return Response.json({ result: dns });
      dns.push(await req.json());
      return Response.json({ success: true });
    },
  };
  const log = fakeNetwork(routes);
  return { log, records, dns };
}

function publish(alice: Person, body: unknown, env = anEnv(), claims: Record<string, unknown> = {}) {
  const token = aToken(alice, { aud: "did:web:starting.place#wizard", lxm: "place.starting.publishLexicons", ...claims });
  return worker.fetch(
    new Request("https://starting.place/api/publish", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    env,
    aContext(),
  );
}

describe("POST /api/publish", () => {
  it("writes the schema record into the lexicon account, then the _lexicon record for the name's authority", async () => {
    const alice = aPerson();
    const { records, dns } = network(alice);
    const res = await publish(alice, { nsid: NSID, doc });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ uri: `at://${LEX_DID}/com.atproto.lexicon.schema/${NSID}` });
    expect(records.get(NSID)).toEqual({ $type: "com.atproto.lexicon.schema", ...doc });
    expect(dns).toEqual([{ type: "TXT", name: "_lexicon.temp.alice.example.com.starting.place", content: `"did=${LEX_DID}"`, ttl: 3600 }]);
  });

  it("skips both when already there, so a repeat is safe", async () => {
    const alice = aPerson();
    const { log } = network(alice, { recordThere: { $type: "com.atproto.lexicon.schema", ...doc }, dnsThere: true });
    const res = await publish(alice, { nsid: NSID, doc });
    expect(res.status).toBe(200);
    expect(log.some((r) => r.url.includes("putRecord"))).toBe(false);
    expect(log.some((r) => r.url.includes("dns_records") && r.method === "POST")).toBe(false);
  });

  it("replaces a schema record that is there with other content", async () => {
    const alice = aPerson();
    const { records } = network(alice, { recordThere: { $type: "com.atproto.lexicon.schema", lexicon: 1, id: NSID, defs: {} }, dnsThere: true });
    expect((await publish(alice, { nsid: NSID, doc })).status).toBe(200);
    expect(records.get(NSID)).toEqual({ $type: "com.atproto.lexicon.schema", ...doc });
  });

  it("accepts only names under the caller's handle segments", async () => {
    const alice = aPerson();
    const { log } = network(alice);
    for (const nsid of [
      "place.starting.com.example.bob.temp.recipe",
      "place.starting.alice.temp.recipe",
      "place.starting.com.example.alice.recipe",
      "place.starting.com.example.alice.temp.a.b",
      "place.starting.com.example.alice.temp.9lives",
      "com.example.alice.temp.recipe",
    ]) {
      const res = await publish(alice, { nsid, doc: { ...doc, id: nsid } });
      expect(res.status, nsid).toBe(403);
      expect(await res.json()).toEqual({ error: "name-not-yours" });
    }
    expect(log.some((r) => r.url.includes("lexpds") || r.url.includes("api.cloudflare.com"))).toBe(false);
  });

  it("refuses a document whose id is not the name, or that is not a lexicon", async () => {
    const alice = aPerson();
    network(alice);
    expect(await (await publish(alice, { nsid: NSID, doc: { ...doc, id: "other" } })).json()).toEqual({ error: "bad-request" });
    expect(await (await publish(alice, { nsid: NSID, doc: { ...doc, lexicon: 2 } })).json()).toEqual({ error: "bad-request" });
  });

  it("refuses a token for the deploy method", async () => {
    const alice = aPerson();
    network(alice);
    const res = await publish(alice, { nsid: NSID, doc }, anEnv(), { lxm: "place.starting.deployApp" });
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "wrong-method" });
  });

  it("refuses a token addressed to another host", async () => {
    const alice = aPerson();
    network(alice);
    const res = await publish(alice, { nsid: NSID, doc }, anEnv(), { aud: "did:web:thelexfiles.com#wizard" });
    expect(await res.json()).toEqual({ error: "wrong-audience" });
  });

  it("says which step failed: the record write, or the DNS record", async () => {
    const alice = aPerson();
    network(alice, { putFails: true });
    expect(await (await publish(alice, { nsid: NSID, doc })).json()).toEqual({ error: "write-failed" });
    vi.unstubAllGlobals();
    network(alice, { dnsFails: true });
    const res = await publish(alice, { nsid: NSID, doc });
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: "dns-failed" });
  });

  it("names the _lexicon record by the name's authority, reversed", () => {
    expect(lexiconRecordName("place.starting.com.example.alice.temp.recipe")).toBe("_lexicon.temp.alice.example.com.starting.place");
  });
});
