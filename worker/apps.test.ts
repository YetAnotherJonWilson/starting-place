import { afterEach, describe, expect, it, vi } from "vitest";
import { didSuffix } from "../src/net/app-address";
import worker from "./index";
import { aContext, aPerson, aToken, anEnv, fakeNetwork, identityRoutes, type Person } from "./test-support";

afterEach(() => vi.unstubAllGlobals());

const SCOPE = "atproto repo:place.starting.com.example.alice.temp.recipe";
const files = [
  { path: "index.html", text: "<!doctype html><title>Recipes</title>" },
  { path: "main.js", text: "console.log(1)" },
  { path: "lib/atproto.js", text: "export {}" },
  { path: "icon.png", base64: btoa("\x89PNG") },
];
const BOB_DID = "did:plc:bbbbbbbbbbbbbbbbbbbbbbbb";
const APP = "https://recipe-box--alice.starting.place";

type TestEnv = ReturnType<typeof anEnv>;

function deploy(person: Person, env: TestEnv, body: Record<string, unknown>, claims: Record<string, unknown> = {}) {
  const token = aToken(person, { aud: "did:web:starting.place#wizard", lxm: "place.starting.deployApp", ...claims });
  return worker.fetch(
    new Request("https://starting.place/api/deploy", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }),
    env,
    aContext(),
  );
}

/** Deploys as `person`, the network answering only their identity, and gives the answer's body. */
async function deployAs(person: Person, env: TestEnv, appId: string, slug: string, body: Record<string, unknown> = {}) {
  fakeNetwork(identityRoutes(person));
  return (await deploy(person, env, { appId, slug, scope: SCOPE, files, ...body })).json();
}

/** The person's PDS (`aPerson`'s DID document) asked for an app's design. */
const GET_RECORD = "https://pds.example/xrpc/com.atproto.repo.getRecord";
/** A PDS's answer for a record it doesn't have. */
const recordNotFound = () => Response.json({ error: "RecordNotFound", message: "Could not locate record" }, { status: 400 });

function undeploy(person: Person, env: TestEnv, body: unknown, claims: Record<string, unknown> = {}) {
  const token = aToken(person, { aud: "did:web:starting.place#wizard", lxm: "place.starting.deployApp", ...claims });
  return worker.fetch(
    new Request("https://starting.place/api/undeploy", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }),
    env,
    aContext(),
  );
}

const get = (env: TestEnv, url: string, init: RequestInit = {}) => worker.fetch(new Request(url, init), env, aContext());
const bodyOf = (env: TestEnv, key: string) => JSON.parse(new TextDecoder().decode(env.APPS.store.get(key)!.body));
/** The folder the app at `label` is served from, as its claim names it. */
const folderOf = (env: TestEnv, label = "recipe-box--alice") => `files/${label}/@${bodyOf(env, `sites/${label}.json`).version}/`;
/** The keys under `files/`, sorted. */
const fileKeys = (env: TestEnv) => [...env.APPS.store.keys()].filter((k) => k.startsWith("files/")).sort();

describe("POST /api/deploy", () => {
  it("stores the files under the app's label, records who owns the label, and gives the app's own address", async () => {
    const alice = aPerson();
    const env = anEnv();
    expect(await deployAs(alice, env, "3kabc", "recipe-box")).toEqual({ address: `${APP}/` });
    const site = bodyOf(env, "sites/recipe-box--alice.json");
    expect(site).toEqual({ did: alice.did, handle: "alice.example.com", slug: "recipe-box", appId: "3kabc", scope: SCOPE, version: expect.stringMatching(/^\d+-[0-9a-f]{8}$/) });
    const folder = folderOf(env);
    expect([...env.APPS.store.keys()].sort()).toEqual([
      `${folder}icon.png`,
      `${folder}index.html`,
      `${folder}lib/atproto.js`,
      `${folder}main.js`,
      `owners/${alice.did}/3kabc.json`,
      "paths/alice.example.com/recipe-box.json",
      "sites/recipe-box--alice.json",
    ]);
    expect([...env.APPS.store.get(`${folder}icon.png`)!.body]).toEqual([0x89, 0x50, 0x4e, 0x47]);
  });

  it("on an Update, writes the new files into a new folder, switches to it, and deletes the old folder (triage B3)", async () => {
    const alice = aPerson();
    const env = anEnv();
    await deployAs(alice, env, "3kabc", "recipe-box");
    const first = folderOf(env);
    await deployAs(alice, env, "3kabc", "recipe-box", { files: [{ path: "index.html", text: "v2" }, { path: "app.js", text: "" }] });
    const second = folderOf(env);
    expect(second).not.toBe(first);
    expect(fileKeys(env)).toEqual([`${second}app.js`, `${second}index.html`]);
    expect(await (await get(env, `${APP}/`)).text()).toBe("v2");
  });

  it("keeps serving the old version whole when a deploy fails partway, then clears the failed folder after an hour (triage B3)", async () => {
    const alice = aPerson();
    const env = anEnv();
    await deployAs(alice, env, "3kabc", "recipe-box");
    const first = folderOf(env);
    const put = env.APPS.put.bind(env.APPS);
    let writes = 0;
    env.APPS.put = (async (key: string, ...rest: unknown[]) => {
      if (key.includes("/@") && ++writes > 1) throw new Error("storage down");
      return (put as (...a: unknown[]) => unknown)(key, ...rest);
    }) as typeof env.APPS.put;
    fakeNetwork(identityRoutes(alice));
    const res = await deploy(alice, env, { appId: "3kabc", slug: "recipe-box", scope: SCOPE, files: [{ path: "index.html", text: "v2" }, { path: "main.js", text: "v2" }] });
    expect(res.status).toBe(502);
    expect(folderOf(env)).toBe(first);
    expect(await (await get(env, `${APP}/`)).text()).toContain("Recipes");
    expect(await (await get(env, `${APP}/main.js`)).text()).toBe("console.log(1)");
    const failed = fileKeys(env).find((k) => !k.startsWith(first))!;
    expect(failed).toMatch(/\/index\.html$/);

    env.APPS.put = put;
    vi.useFakeTimers({ now: Date.now() + 61 * 60 * 1000, toFake: ["Date"] });
    try {
      await deployAs(alice, env, "3kabc", "recipe-box", { files: [{ path: "index.html", text: "v3" }] });
    } finally {
      vi.useRealTimers();
    }
    expect(fileKeys(env)).toEqual([`${folderOf(env)}index.html`]);
  });

  it("serves each of two overlapping deploys whole, and leaves the other's folder while it is being written (triage B3)", async () => {
    const alice = aPerson();
    const env = anEnv();
    await deployAs(alice, env, "3kabc", "recipe-box");
    fakeNetwork(identityRoutes(alice));
    // The first deploy waits after its first file, while the second runs start to finish.
    const put = env.APPS.put.bind(env.APPS);
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    let waited = false;
    env.APPS.put = (async (key: string, ...rest: unknown[]) => {
      const done = await (put as (...a: unknown[]) => Promise<unknown>)(key, ...rest);
      if (key.endsWith("/a.js") && !waited) {
        waited = true;
        await held;
      }
      return done;
    }) as typeof env.APPS.put;
    const one = deploy(alice, env, { appId: "3kabc", slug: "recipe-box", scope: SCOPE, files: [{ path: "a.js", text: "one" }, { path: "index.html", text: "one" }] });
    await vi.waitFor(() => expect(waited).toBe(true));
    await deploy(alice, env, { appId: "3kabc", slug: "recipe-box", scope: SCOPE, files: [{ path: "index.html", text: "two" }] });
    expect(await (await get(env, `${APP}/`)).text()).toBe("two");
    expect(fileKeys(env).some((k) => k.endsWith("/a.js"))).toBe(true);
    release();
    expect((await one).status).toBe(200);
    expect(await (await get(env, `${APP}/`)).text()).toBe("one");
    expect(fileKeys(env)).toEqual([`${folderOf(env)}a.js`, `${folderOf(env)}index.html`]);
  });

  it("serves an app deployed before folders from its old place, and moves it into a folder on its next deploy (triage B3)", async () => {
    const alice = aPerson();
    const env = anEnv();
    await env.APPS.put("sites/recipe-box--alice.json", JSON.stringify({ did: alice.did, handle: "alice.example.com", slug: "recipe-box", appId: "3kabc", scope: SCOPE }));
    await env.APPS.put(`owners/${alice.did}/3kabc.json`, JSON.stringify({ label: "recipe-box--alice" }));
    await env.APPS.put("files/recipe-box--alice/index.html", "old place", { httpMetadata: { contentType: "text/html; charset=utf-8" } });
    await env.APPS.put("files/recipe-box--alice/main.js", "old");
    expect(await (await get(env, `${APP}/`)).text()).toBe("old place");
    await deployAs(alice, env, "3kabc", "recipe-box", { files: [{ path: "index.html", text: "in a folder" }] });
    expect(fileKeys(env)).toEqual([`${folderOf(env)}index.html`]);
    expect(await (await get(env, `${APP}/`)).text()).toBe("in a folder");
  });

  it("keeps an app's label for good: renamed, or its author's handle changed, it deploys to the same address", async () => {
    const env = anEnv();
    await deployAs(aPerson(), env, "3kabc", "recipe-box");
    expect(await deployAs(aPerson(), env, "3kabc", "recipe-binder")).toEqual({ address: `${APP}/` });
    expect(await deployAs(aPerson("alicia.example.org"), env, "3kabc", "recipe-binder")).toEqual({ address: `${APP}/` });
    expect(bodyOf(env, "sites/recipe-box--alice.json")).toMatchObject({ handle: "alicia.example.org", slug: "recipe-binder" });
    expect([...env.APPS.store.keys()].some((k) => k.startsWith("sites/recipe-binder"))).toBe(false);
  });

  it("refuses a name another of the author's apps holds while that app's design is in their repo, and leaves its files", async () => {
    const alice = aPerson();
    const env = anEnv();
    await deployAs(alice, env, "3kabc", "recipe-box");
    const log = fakeNetwork({ ...identityRoutes(alice), [GET_RECORD]: () => Response.json({ uri: "at://x", value: {} }) });
    const res = await deploy(alice, env, { appId: "3kxyz", slug: "recipe-box", scope: SCOPE, files: [{ path: "index.html", text: "other" }] });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "slug-taken" });
    expect(await (await get(env, `${APP}/`)).text()).toContain("Recipes");
    expect(env.APPS.store.has(`owners/${alice.did}/3kxyz.json`)).toBe(false);
    const asked = new URL(log.find((r) => r.url.startsWith(GET_RECORD))!.url).searchParams;
    expect(Object.fromEntries(asked)).toEqual({ repo: alice.did, collection: "place.starting.appDesign", rkey: "3kabc" });
  });

  it("gives the name to the new app when the app holding it has been deleted, taking the old one down (triage B10)", async () => {
    const alice = aPerson();
    const env = anEnv();
    await deployAs(alice, env, "3kabc", "recipe-box");
    fakeNetwork({ ...identityRoutes(alice), [GET_RECORD]: recordNotFound });
    const res = await deploy(alice, env, { appId: "3kxyz", slug: "recipe-box", scope: SCOPE, files: [{ path: "index.html", text: "the new one" }] });
    expect(await res.json()).toEqual({ address: `${APP}/` });
    expect([...env.APPS.store.keys()].sort()).toEqual([
      `${folderOf(env)}index.html`,
      `owners/${alice.did}/3kxyz.json`,
      "paths/alice.example.com/recipe-box.json",
      "sites/recipe-box--alice.json",
    ]);
    expect(bodyOf(env, "sites/recipe-box--alice.json").appId).toBe("3kxyz");
    expect(await (await get(env, `${APP}/`)).text()).toBe("the new one");
  });

  it("keeps the name for the app holding it when its PDS can't be asked or gives any other answer", async () => {
    const alice = aPerson();
    for (const answer of [
      () => new Response("down", { status: 500 }),
      () => Response.json({ error: "InvalidRequest" }, { status: 400 }),
      () => Promise.reject(new TypeError("unreachable")),
    ]) {
      const env = anEnv();
      await deployAs(alice, env, "3kabc", "recipe-box");
      fakeNetwork({ ...identityRoutes(alice), [GET_RECORD]: answer });
      const res = await deploy(alice, env, { appId: "3kxyz", slug: "recipe-box", scope: SCOPE, files });
      expect(await res.json()).toEqual({ error: "slug-taken" });
      expect(bodyOf(env, "sites/recipe-box--alice.json").appId).toBe("3kabc");
    }
  });

  it("first come, first served: a label held by another account gets four characters from the author's DID", async () => {
    const env = anEnv();
    await deployAs(aPerson(), env, "3kabc", "recipe-box");
    // Bob's handle has the same first label as Alice's.
    const bob = aPerson("alice.other.example", "p256", BOB_DID);
    const suffix = await didSuffix(BOB_DID);
    expect(suffix).toMatch(/^[a-z2-7]{4}$/);
    const bobs = `https://recipe-box--alice-${suffix}.starting.place/`;
    expect(await deployAs(bob, env, "3kbob", "recipe-box", { files: [{ path: "index.html", text: "Bob's" }] })).toEqual({ address: bobs });
    // Bob's Update keeps his label; Alice's app is untouched.
    expect(await deployAs(bob, env, "3kbob", "recipe-box", { files: [{ path: "index.html", text: "Bob's" }] })).toEqual({ address: bobs });
    expect(await (await get(env, bobs)).text()).toBe("Bob's");
    expect(await (await get(env, `${APP}/`)).text()).toContain("Recipes");
    // Another of Bob's apps with the same name is refused, as for Alice.
    fakeNetwork(identityRoutes(bob));
    expect(await (await deploy(bob, env, { appId: "3kbob2", slug: "recipe-box", scope: SCOPE, files })).json()).toEqual({ error: "slug-taken" });
  });

  it("takes more characters from the DID while the shorter label is held by yet another account", async () => {
    const env = anEnv();
    const suffix4 = await didSuffix(BOB_DID);
    const other = { did: "did:plc:cccccccccccccccccccccccc", handle: "x.example", slug: "recipe-box", appId: "c", scope: "atproto" };
    await env.APPS.put("sites/recipe-box--alice.json", JSON.stringify(other));
    await env.APPS.put(`sites/recipe-box--alice-${suffix4}.json`, JSON.stringify(other));
    const bob = aPerson("alice.other.example", "p256", BOB_DID);
    expect(await deployAs(bob, env, "3kbob", "recipe-box")).toEqual({ address: `https://recipe-box--alice-${await didSuffix(BOB_DID, 8)}.starting.place/` });
  });

  it("refuses when every label the name could have is another account's", async () => {
    const env = anEnv();
    const other = JSON.stringify({ did: "did:plc:cccccccccccccccccccccccc", handle: "x.example", slug: "recipe-box", appId: "c", scope: "atproto" });
    await env.APPS.put("sites/recipe-box--alice.json", other);
    for (const n of [4, 8, 12, 16]) await env.APPS.put(`sites/recipe-box--alice-${await didSuffix(BOB_DID, n)}.json`, other);
    const bob = aPerson("alice.other.example", "p256", BOB_DID);
    expect(await deployAs(bob, env, "3kbob", "recipe-box")).toEqual({ error: "slug-taken-elsewhere" });
  });

  it("shortens a long name so the label fits in 63 characters, and serves the app there", async () => {
    const env = anEnv();
    const slug = "a-very-long-app-name-that-goes-on-and-on-well-past-what-fits-here";
    const { address } = (await deployAs(aPerson("alice-with-a-long-handle.example.com"), env, "3kabc", slug.slice(0, 63))) as { address: string };
    const label = new URL(address).hostname.split(".")[0]!;
    expect(label.length).toBeLessThanOrEqual(63);
    expect(label).toBe("a-very-long-app-name-that-goes-on-and--alice-with-a-long-handle");
    expect(label).toMatch(/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/);
    expect(await (await get(env, address)).text()).toContain("Recipes");
  });

  it("adds -app to a name shorter than three characters, so the label has no -- in its third and fourth places", async () => {
    const env = anEnv();
    expect(await deployAs(aPerson(), env, "3kgo", "go")).toEqual({ address: "https://go-app--alice.starting.place/" });
    expect(await deployAs(aPerson(), env, "3kx", "x")).toEqual({ address: "https://x-app--alice.starting.place/" });
  });

  it("refuses a request it cannot store safely", async () => {
    const alice = aPerson();
    fakeNetwork(identityRoutes(alice));
    const env = anEnv();
    const base = { appId: "3kabc", slug: "recipe-box", scope: SCOPE, files };
    for (const body of [
      { ...base, slug: "Recipe Box" },
      { ...base, slug: "../x" },
      { ...base, files: [] },
      { ...base, files: [{ path: "main.js", text: "" }] },
      { ...base, files: [...files, { path: "../escape.js", text: "" }] },
      { ...base, files: [...files, { path: "/abs.js", text: "" }] },
      { ...base, files: [...files, { path: "client-metadata.json", text: "{}" }] },
      { ...base, scope: "repo:x" },
    ]) {
      const res = await deploy(alice, env, body);
      expect(res.status, JSON.stringify(body).slice(0, 80)).toBe(400);
    }
    expect(env.APPS.store.size).toBe(0);
  });

  it("refuses a token for the publish method", async () => {
    const alice = aPerson();
    fakeNetwork(identityRoutes(alice));
    const res = await deploy(alice, anEnv(), { appId: "3kabc", slug: "recipe-box", scope: SCOPE, files }, { lxm: "place.starting.publishLexicons" });
    expect(res.status).toBe(401);
  });
});

describe("POST /api/undeploy (triage B10)", () => {
  it("takes the app down: its files, its address, its old-style address and its claim", async () => {
    const alice = aPerson();
    const env = anEnv();
    await deployAs(alice, env, "3kabc", "recipe-box");
    const res = await undeploy(alice, env, { appId: "3kabc" });
    expect(await res.json()).toEqual({ removed: true });
    expect(env.APPS.store.size).toBe(0);
    expect((await get(env, `${APP}/`)).status).toBe(404);
    expect((await get(env, "https://starting.place/apps/alice.example.com/recipe-box/")).status).toBe(404);
  });

  it("frees the name, so a new app of the same name deploys to the same address", async () => {
    const alice = aPerson();
    const env = anEnv();
    await deployAs(alice, env, "3kabc", "recipe-box");
    await undeploy(alice, env, { appId: "3kabc" });
    expect(await deployAs(alice, env, "3kxyz", "recipe-box")).toEqual({ address: `${APP}/` });
  });

  it("leaves the author's other apps, and answers removed: false for an app never deployed", async () => {
    const alice = aPerson();
    const env = anEnv();
    await deployAs(alice, env, "3kabc", "recipe-box");
    await deployAs(alice, env, "3kdef", "plans");
    const before = [...env.APPS.store.keys()].sort();
    expect(await (await undeploy(alice, env, { appId: "3knever" })).json()).toEqual({ removed: false });
    expect([...env.APPS.store.keys()].sort()).toEqual(before);
    await undeploy(alice, env, { appId: "3kdef" });
    expect([...env.APPS.store.keys()].some((k) => k.includes("plans"))).toBe(false);
    expect(await (await get(env, `${APP}/`)).text()).toContain("Recipes");
  });

  it("never takes down another account's app, even given its id", async () => {
    const alice = aPerson();
    const bob = aPerson("bob.example.com", "secp256k1", BOB_DID);
    const env = anEnv();
    await deployAs(alice, env, "3kabc", "recipe-box");
    fakeNetwork(identityRoutes(bob));
    expect(await (await undeploy(bob, env, { appId: "3kabc" })).json()).toEqual({ removed: false });
    expect(await (await get(env, `${APP}/`)).text()).toContain("Recipes");
  });

  it("refuses a bad request and a token for the publish method", async () => {
    const alice = aPerson();
    fakeNetwork(identityRoutes(alice));
    const env = anEnv();
    for (const body of [{}, { appId: "" }, { appId: "../x" }, { appId: 3 }, null]) {
      expect((await undeploy(alice, env, body)).status, JSON.stringify(body)).toBe(400);
    }
    expect((await undeploy(alice, env, { appId: "3kabc" }, { lxm: "place.starting.publishLexicons" })).status).toBe(401);
  });
});

describe("an app's own host", () => {
  async function deployed() {
    const env = anEnv();
    await deployAs(aPerson(), env, "3kabc", "recipe-box");
    return env;
  }

  it("serves each file with its type, at the root", async () => {
    const env = await deployed();
    const js = await get(env, `${APP}/lib/atproto.js`);
    expect(js.headers.get("Content-Type")).toBe("text/javascript; charset=utf-8");
    expect(await js.text()).toBe("export {}");
    expect((await get(env, `${APP}/icon.png`)).headers.get("Content-Type")).toBe("image/png");
  });

  it("serves index.html for the root and for a path that names no file, whatever the host's case", async () => {
    const env = await deployed();
    for (const url of [`${APP}/`, `${APP}`, "https://Recipe-Box--Alice.starting.place/", `${APP}/recipes/12`]) {
      const res = await get(env, url);
      expect(res.headers.get("Content-Type"), url).toBe("text/html; charset=utf-8");
      expect(await res.text()).toContain("Recipes");
    }
  });

  it("answers a missing file, an unknown label and a host two levels down with a plain not found", async () => {
    const env = await deployed();
    for (const url of [`${APP}/missing.js`, "https://other--alice.starting.place/", "https://a.recipe-box--alice.starting.place/", `${APP}/%E0%A4%A`]) {
      const res = await get(env, url);
      expect(res.status, url).toBe(404);
      expect(res.headers.get("Content-Type"), url).toBe("text/plain; charset=utf-8");
    }
  });

  it("answers a repeat with the same tag as not modified", async () => {
    const env = await deployed();
    const first = await get(env, `${APP}/main.js`);
    const again = await get(env, `${APP}/main.js`, { headers: { "If-None-Match": first.headers.get("ETag")! } });
    expect(again.status).toBe(304);
  });

  it("serves the app's own client metadata, its id and return at the root of its origin", async () => {
    const env = await deployed();
    expect(await (await get(env, `${APP}/client-metadata.json`)).json()).toEqual({
      client_id: `${APP}/client-metadata.json`,
      client_name: "recipe-box",
      client_uri: `${APP}/`,
      redirect_uris: [`${APP}/`],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      scope: SCOPE,
      token_endpoint_auth_method: "none",
      application_type: "web",
      dpop_bound_access_tokens: true,
    });
    expect((await get(env, "https://other--alice.starting.place/client-metadata.json")).status).toBe(404);
  });

  it("serves nothing of the wizard: no /api, no did.json, no wizard pages or libraries", async () => {
    const env = await deployed();
    const before = vi.mocked(env.ASSETS.fetch).mock.calls.length;
    for (const path of ["/.well-known/did.json", "/client-metadata-compat.json", "/gen-libs/@atproto/api.js", "/apps/alice.example.com/recipe-box/", "/build/x.js"]) {
      expect((await get(env, `${APP}${path}`)).status, path).toBe(404);
    }
    for (const path of ["/api/deploy", "/api/publish"]) {
      expect((await get(env, `${APP}${path}`, { method: "POST", body: "{}" })).status, path).toBe(405);
    }
    // A path naming no file is the app's page, never the wizard's.
    for (const path of ["/build/x", "/lexicon-garden/xrpc/x", "/api/deploy"]) expect(await (await get(env, `${APP}${path}`)).text(), path).toContain("Recipes");
    expect(await (await get(env, "https://unknown--alice.starting.place/build/x")).text()).toBe("Not found");
    expect(vi.mocked(env.ASSETS.fetch).mock.calls.length).toBe(before);
  });

  it("answers an app host under localhost, for development", async () => {
    const env = await deployed();
    expect(await (await get(env, "http://recipe-box--alice.localhost:8787/")).text()).toContain("Recipes");
  });
});

describe("the staging copy (build-log entry 69)", () => {
  const STG_APP = "https://recipe-box--alice--stg.starting.place";
  const stagingEnv = (): TestEnv => ({ ...anEnv(), STAGE: "staging" });

  async function deployOnStaging(person: Person, env: TestEnv, appId: string, slug: string) {
    fakeNetwork(identityRoutes(person));
    const token = aToken(person, { aud: "did:web:staging.starting.place#wizard", lxm: "place.starting.deployApp" });
    const body = JSON.stringify({ appId, slug, scope: SCOPE, files });
    return (await worker.fetch(new Request("https://staging.starting.place/api/deploy", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body }), env, aContext())).json();
  }

  it("gives an app a label ending in --stg under starting.place, and serves it there", async () => {
    const env = stagingEnv();
    expect(await deployOnStaging(aPerson(), env, "3kabc", "recipe-box")).toEqual({ address: `${STG_APP}/` });
    expect(env.APPS.store.has("sites/recipe-box--alice--stg.json")).toBe(true);
    expect(await (await get(env, `${STG_APP}/`)).text()).toContain("Recipes");
  });

  it("is the wizard on staging.starting.place, and serves no live app's host", async () => {
    const env = stagingEnv();
    expect(await (await get(env, "https://staging.starting.place/build/x")).text()).toBe("the page");
    expect((await get(env, `${APP}/`)).status).toBe(404);
  });

  it("is never served by the live site, which gives a handle starting stg a suffix instead", async () => {
    const env = anEnv();
    expect((await get(env, `${STG_APP}/`)).status).toBe(404);
    const stg = aPerson("stg.example.com", "p256", BOB_DID);
    expect(await deployAs(stg, env, "3kstg", "recipe-box")).toEqual({ address: `https://recipe-box--stg-${await didSuffix(BOB_DID)}.starting.place/` });
  });
});

describe("an address of the first kind, /apps/{handle}/{slug}/", () => {
  it("is sent on to the app's own host when the owner list knows it, path and query kept", async () => {
    const env = anEnv();
    await deployAs(aPerson(), env, "3kabc", "recipe-box");
    for (const [path, to] of [
      ["/apps/alice.example.com/recipe-box/", `${APP}/`],
      ["/apps/alice.example.com/recipe-box", `${APP}/`],
      ["/apps/Alice.Example.com/recipe-box/recipes/12?x=1", `${APP}/recipes/12?x=1`],
    ] as const) {
      const res = await get(env, `https://starting.place${path}`);
      expect(res.status, path).toBe(301);
      expect(res.headers.get("Location"), path).toBe(to);
    }
  });

  it("is not found otherwise, and never serves an app's code from the wizard's origin", async () => {
    const env = anEnv();
    // Files left under the first layout by an earlier deploy.
    await env.APPS.put("apps/alice.example.com/recipe-box/index.html", "<title>Old</title>");
    await env.APPS.put("apps/alice.example.com/recipe-box/app.json", JSON.stringify({ id: "3kabc", did: "did:plc:x", scope: "atproto" }));
    for (const path of ["/apps/alice.example.com/recipe-box/", "/apps/alice.example.com/recipe-box/index.html", "/apps/alice.example.com/recipe-box/client-metadata.json", "/apps/x/y/", "/apps/"]) {
      const res = await get(env, `https://starting.place${path}`);
      expect(res.status, path).toBe(404);
      expect(await res.text(), path).toBe("Not found");
    }
    expect(env.ASSETS.fetch).not.toHaveBeenCalled();
  });
});
