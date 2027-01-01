import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "./index";
import { aContext, aPerson, aToken, anEnv, fakeNetwork, identityRoutes } from "./test-support";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const html = (status = 200) => new Response(status === 304 ? null : "<!doctype html>", { status, headers: { "Content-Type": "text/html; charset=utf-8" } });

/** An env whose page's files answer with `response`. */
function envAnswering(response: () => Response = html) {
  const env = anEnv();
  env.ASSETS = { fetch: vi.fn(async () => response()) } as never;
  return env;
}

/** Sends a request and waits for its counting too. */
async function send(env: ReturnType<typeof anEnv>, request: Request) {
  const ctx = aContext();
  const response = await worker.fetch(request, env, ctx);
  await ctx.settled();
  return response;
}

/** Opens `url` as a browser opens a page, in Germany, sent by a post on Bluesky. */
function open(env: ReturnType<typeof anEnv>, url: string, headers: Record<string, string> = {}) {
  const request = new Request(url, {
    headers: { "Sec-Fetch-Dest": "document", Referer: "https://bsky.app/profile/carol.example.com/post/3k", "CF-Connecting-IP": "203.0.113.7", ...headers },
  });
  return send(env, Object.assign(request, { cf: { country: "DE" } }));
}

/** Every total as `kind detail n`, in order. */
const totals = (env: ReturnType<typeof anEnv>) => env.COUNTS.rows("SELECT * FROM totals ORDER BY day, kind, detail").map((r) => `${r.kind} ${r.detail} ${r.n}`);
/** Whether anything was counted: the table is made at the first count. */
const counted = (env: ReturnType<typeof anEnv>) => env.COUNTS.rows("SELECT name FROM sqlite_master").length > 0;

describe("counting page loads", () => {
  it("adds up a page's loads for the day, and starts again the next day (UTC)", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-31T23:59:58Z") });
    const env = envAnswering();
    await open(env, "https://starting.place/");
    await open(env, "https://starting.place/");
    vi.setSystemTime(new Date("2027-01-01T00:00:01Z"));
    await open(env, "https://starting.place/");
    expect(env.COUNTS.rows("SELECT * FROM totals ORDER BY day")).toEqual([
      { day: "2026-12-31", kind: "page", detail: "/", n: 2 },
      { day: "2027-01-01", kind: "page", detail: "/", n: 1 },
    ]);
  });

  it("names a builder page without its app's key, and any other address 'other'", async () => {
    const env = envAnswering();
    for (const path of ["/privacy", "/build", "/build/", "/build/3kabc", "/build/3kabc/", "/build/a/b", "/wp-login.php"]) await open(env, `https://starting.place${path}`);
    expect(totals(env)).toEqual(["page /build 2", "page /build/<app> 2", "page /privacy 1", "page other 2"]);
  });

  it("counts a page the browser already had", async () => {
    const env = envAnswering(() => html(304));
    await open(env, "https://starting.place/");
    expect(totals(env)).toEqual(["page / 1"]);
  });

  it("does not count a file, a request no browser page made, a redirect or a missing page", async () => {
    const env = envAnswering();
    await send(env, new Request("https://starting.place/"));
    await open(env, "https://starting.place/main.js", { "Sec-Fetch-Dest": "script" });
    await open(env, "https://www.starting.place/");
    await open(env, "https://starting.place/client-metadata.json");
    await open(env, "https://no-such-app--alice.starting.place/");
    expect(counted(env)).toBe(false);
  });

  it("serves the page when the database fails, before it answers, and logs nothing", async () => {
    const env = envAnswering();
    let fail = (_: Error): void => {};
    env.COUNTS.batch = () => new Promise((_, reject) => (fail = reject));
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const ctx = aContext();
    expect((await worker.fetch(new Request("https://starting.place/", { headers: { "Sec-Fetch-Dest": "document" } }), env, ctx)).status).toBe(200);
    fail(new Error("down"));
    await ctx.settled();
    expect(logged).not.toHaveBeenCalled();
    logged.mockRestore();
  });
});

describe("counting built apps and the calls", () => {
  it("adds up the calls by outcome and the loads of built apps, and keeps nothing else", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-31T12:34:56Z") });
    const alice = aPerson();
    const env = anEnv();
    const call = (path: string, body: unknown, token = aToken(alice, { aud: "did:web:starting.place#wizard", lxm: "place.starting.deployApp" })) =>
      send(env, new Request(`https://starting.place/api/${path}`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }));
    fakeNetwork(identityRoutes(alice));

    const files = [{ path: "index.html", text: "<!doctype html>" }];
    expect((await call("deploy", { appId: "3kabc", slug: "recipe-box", scope: "atproto", files })).status).toBe(200);
    await open(env, "https://recipe-box--alice.starting.place/");
    await call("deploy", { appId: "3kabc" });
    await call("undeploy", { appId: "3kabc" });
    await call("publish", {}, "no-token");

    // The whole of what is kept: no time of day, country, sending site, address, app or author.
    const day = "2026-12-31";
    expect(env.COUNTS.rows("SELECT * FROM totals ORDER BY kind, detail")).toEqual([
      { day, kind: "app-page", detail: "", n: 1 },
      { day, kind: "deploy", detail: "200", n: 1 },
      { day, kind: "deploy", detail: "400", n: 1 },
      { day, kind: "publish", detail: "401", n: 1 },
      { day, kind: "undeploy", detail: "200", n: 1 },
    ]);
    expect(env.COUNTS.rows("SELECT name FROM sqlite_master")).toEqual([{ name: "totals" }]);
  });
});
