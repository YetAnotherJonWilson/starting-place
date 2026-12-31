import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "./index";
import { aPerson, aToken, anEnv, fakeNetwork, identityRoutes } from "./test-support";

afterEach(() => vi.unstubAllGlobals());

const html = (status = 200) => new Response(status === 304 ? null : "<!doctype html>", { status, headers: { "Content-Type": "text/html; charset=utf-8" } });

/** An env whose page's files answer with `response`. */
function envAnswering(response: () => Response = html) {
  const env = anEnv();
  env.ASSETS = { fetch: vi.fn(async () => response()) } as never;
  return env;
}

/** Opens `url` as a browser opens a page, from `referrer` if given, in Germany. */
function open(env: ReturnType<typeof anEnv>, url: string, referrer?: string, headers: Record<string, string> = {}) {
  const request = new Request(url, { headers: { "Sec-Fetch-Dest": "document", ...(referrer ? { Referer: referrer } : {}), ...headers } });
  return worker.fetch(Object.assign(request, { cf: { country: "DE" } }) as never, env);
}

const rows = (env: ReturnType<typeof anEnv>) => env.COUNTS.writeDataPoint.mock.calls.map(([point]) => point!);

describe("counting page loads", () => {
  it("counts a page of the site with the page, the sending site and the country", async () => {
    const env = envAnswering();
    await open(env, "https://starting.place/", "https://bsky.app/profile/alice.example.com/post/3k");
    expect(rows(env)).toEqual([{ indexes: ["page"], blobs: ["page", "/", "bsky.app", "DE", ""] }]);
  });

  it("names a builder page without its app's key, and any other address 'other'", async () => {
    const env = envAnswering();
    for (const path of ["/build", "/build/", "/build/3kabc", "/build/3kabc/", "/build/a/b", "/wp-login.php"]) await open(env, `https://starting.place${path}`);
    expect(rows(env).map((r) => r.blobs![1])).toEqual(["/build", "/build", "/build/<app>", "/build/<app>", "other", "other"]);
  });

  it("names only listed sending sites", async () => {
    const env = envAnswering();
    const from = [undefined, "https://go.bsky.app/", "https://www.google.co.uk/", "https://recipe-box--alice.starting.place/", "https://pds.alice.example/oauth", "https://notbsky.app/", "nonsense"];
    for (const referrer of from) await open(env, "https://starting.place/", referrer);
    expect(rows(env).map((r) => r.blobs![2])).toEqual(["none", "bsky.app", "google", "starting.place", "other", "other", "other"]);
  });

  it("counts a page the browser already had", async () => {
    const env = envAnswering(() => html(304));
    await open(env, "https://starting.place/");
    expect(rows(env)).toHaveLength(1);
  });

  it("does not count a file, a request no browser page made, a redirect or a missing page", async () => {
    const env = envAnswering();
    await worker.fetch(new Request("https://starting.place/"), env);
    await open(env, "https://starting.place/main.js", undefined, { "Sec-Fetch-Dest": "script" });
    await open(env, "https://www.starting.place/");
    await open(env, "https://starting.place/client-metadata.json");
    await open(env, "https://no-such-app--alice.starting.place/");
    expect(rows(env)).toEqual([]);
  });

  it("serves the page when the count store fails", async () => {
    const env = envAnswering();
    env.COUNTS.writeDataPoint.mockImplementation(() => { throw new Error("down"); });
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await open(env, "https://starting.place/")).status).toBe(200);
    expect(logged).toHaveBeenCalledOnce();
    logged.mockRestore();
  });
});

describe("counting built apps and the calls", () => {
  it("counts a deploy with its outcome, then a load of the app, naming neither the app nor its author", async () => {
    const alice = aPerson();
    const env = anEnv();
    const call = (path: string, body: unknown, token = aToken(alice, { aud: "did:web:starting.place#wizard", lxm: "place.starting.deployApp" })) =>
      worker.fetch(new Request(`https://starting.place/api/${path}`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }), env);
    fakeNetwork(identityRoutes(alice));

    const files = [{ path: "index.html", text: "<!doctype html>" }];
    expect((await call("deploy", { appId: "3kabc", slug: "recipe-box", scope: "atproto", files })).status).toBe(200);
    await open(env, "https://recipe-box--alice.starting.place/", "https://starting.place/");
    await call("deploy", { appId: "3kabc" });
    await call("undeploy", { appId: "3kabc" });
    await call("publish", {}, "no-token");

    expect(rows(env).map((r) => r.blobs)).toEqual([
      ["deploy", "", "", "", "200"],
      ["app-page", "", "starting.place", "DE", ""],
      ["deploy", "", "", "", "400"],
      ["undeploy", "", "", "", "200"],
      ["publish", "", "", "", "401"],
    ]);
    expect(JSON.stringify(rows(env))).not.toMatch(/alice|recipe-box|3kabc|did:/);
  });
});
