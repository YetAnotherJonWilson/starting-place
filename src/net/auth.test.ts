// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The OAuth library is faked: no PDS is reached. Each client the code makes is recorded.
const clients: Array<{ clientId: unknown; initCallback: ReturnType<typeof vi.fn>; initRestore: ReturnType<typeof vi.fn>; signIn: ReturnType<typeof vi.fn>; revoke: ReturnType<typeof vi.fn> }> = [];
let behave: (client: (typeof clients)[number], index: number) => void = () => {};
vi.mock("@atproto/oauth-client-browser", () => ({
  BrowserOAuthClient: vi.fn(function (this: Record<string, unknown>, options: { clientMetadata: unknown }) {
    const client = {
      clientId: options.clientMetadata,
      initCallback: vi.fn(),
      initRestore: vi.fn(async () => undefined),
      signIn: vi.fn(async () => {}),
      revoke: vi.fn(async () => {}),
    };
    clients.push(client);
    behave(client, clients.length - 1);
    return client;
  }),
  atprotoLoopbackClientMetadata: vi.fn((clientId: string) => clientId),
}));
vi.mock("@atproto/api", () => ({ Agent: vi.fn(function () { return { fake: "agent" }; }) }));

const session = { sub: "did:plc:abc" };
const makeRepo = vi.fn(() => ({}) as never);

async function load(url: string) {
  window.history.replaceState(null, "", url);
  vi.resetModules();
  return import("./auth");
}

beforeEach(() => {
  localStorage.clear();
  clients.length = 0;
  behave = () => {};
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ handle: "alice.test" }))));
});
afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

describe("the return parameters", () => {
  it("are read from the query, the fragment, or not at all", async () => {
    const { readReturnParams } = await load("/");
    expect(readReturnParams({ hash: "", search: "?code=a&state=s" })?.get("code")).toBe("a");
    expect(readReturnParams({ hash: "#error=access_denied&state=s", search: "" })?.get("error")).toBe("access_denied");
    expect(readReturnParams({ hash: "", search: "?state=s" })).toBeNull();
    expect(readReturnParams({ hash: "", search: "?step=2" })).toBeNull();
  });

  it("are captured at module load, before the address is cleaned", async () => {
    const { createAuth } = await load("/?code=abc&state=xyz");
    window.history.replaceState(null, "", "/");
    behave = (c) => c.initCallback.mockResolvedValue({ session, state: JSON.stringify({ returnTo: "/build/k1" }) });
    const result = await createAuth(makeRepo).restore();
    expect(clients[0]!.initCallback.mock.calls[0]![0].get("code")).toBe("abc");
    expect(result.account).toMatchObject({ did: "did:plc:abc", handle: "alice.test" });
    expect(makeRepo).toHaveBeenCalledWith({ fake: "agent" }, "did:plc:abc");
    expect(window.location.pathname).toBe("/build/k1");
  });
});

describe("restore", () => {
  it("reports refused when the PDS returned access_denied, and goes back to the path", async () => {
    const { createAuth } = await load("/?error=access_denied&state=xyz");
    behave = (c) => c.initCallback.mockRejectedValue(
      Object.assign(new Error("denied"), { params: new URLSearchParams("error=access_denied"), state: JSON.stringify({ returnTo: "/build" }) }),
    );
    expect(await createAuth(makeRepo).restore()).toEqual({ failed: "refused" });
    expect(window.location.pathname + window.location.search).toBe("/build");
  });

  it("reports return-failed for any other failed return, landing at the root", async () => {
    const { createAuth } = await load("/build?code=abc&state=xyz");
    behave = (c) => c.initCallback.mockRejectedValue(new Error("Unknown authorization session"));
    expect(await createAuth(makeRepo).restore()).toEqual({ failed: "return-failed" });
    expect(window.location.pathname + window.location.search).toBe("/");
  });

  it("restores a stored session, and finds none without one", async () => {
    let { createAuth } = await load("/");
    behave = (c) => c.initRestore.mockResolvedValue({ session });
    expect((await createAuth(makeRepo).restore()).account?.did).toBe("did:plc:abc");
    ({ createAuth } = await load("/"));
    behave = () => {};
    expect(await createAuth(makeRepo).restore()).toEqual({});
  });

  it("falls back to the DID when the profile cannot be had", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 500 })));
    const { createAuth } = await load("/");
    behave = (c) => c.initRestore.mockResolvedValue({ session });
    expect((await createAuth(makeRepo).restore()).account?.handle).toBe("did:plc:abc");
  });
});

describe("signIn", () => {
  it("carries the return path in the state", async () => {
    const { createAuth } = await load("/");
    await createAuth(makeRepo).signIn("alice.test", "/build/k1");
    expect(clients[0]!.signIn.mock.calls[0]![1].state).toBe(JSON.stringify({ returnTo: "/build/k1" }));
  });

  it("retries with the broad scope through a second client when the narrow one is rejected", async () => {
    const { createAuth } = await load("/");
    behave = (c, i) => {
      if (i === 0) c.signIn.mockRejectedValue(new Error('OAuth "invalid_client_metadata" error: Unsupported scope "repo:place.starting.appDesign"'));
    };
    await createAuth(makeRepo).signIn("alice.test", "/");
    expect(clients).toHaveLength(2);
    expect(String(clients[1]!.clientId)).toContain("transition%3Ageneric");
    expect(clients[1]!.signIn).toHaveBeenCalledOnce();
  });

  it("rejects with not-found when the handle does not resolve", async () => {
    const { createAuth } = await load("/");
    behave = (c) => c.signIn.mockRejectedValue(new Error("Failed to resolve identity: nobody.test"));
    await expect(createAuth(makeRepo).signIn("nobody.test", "/")).rejects.toThrow(/^not-found$/);
  });
});

describe("the client that started a sign-in", () => {
  const rejectNarrow = (c: (typeof clients)[number], i: number): void => {
    if (i === 0) c.signIn.mockRejectedValue(new Error('OAuth "invalid_client_metadata" error: Unsupported scope "repo:x"'));
  };

  it("finishes it: a broad-scope sign-in comes back through the broad client", async () => {
    let { createAuth } = await load("/");
    behave = rejectNarrow;
    await createAuth(makeRepo).signIn("alice.test", "/");
    const broadId = clients[1]!.clientId;
    clients.length = 0;
    ({ createAuth } = await load("/?code=abc&state=xyz"));
    behave = (c) => c.initCallback.mockResolvedValue({ session, state: null });
    expect((await createAuth(makeRepo).restore()).account?.did).toBe("did:plc:abc");
    expect(clients).toHaveLength(1);
    expect(clients[0]!.clientId).toBe(broadId);
    expect(clients[0]!.initCallback).toHaveBeenCalledOnce();
  });

  it("restores and signs out its session; after sign-out the narrow client again", async () => {
    let { createAuth } = await load("/");
    behave = rejectNarrow;
    await createAuth(makeRepo).signIn("alice.test", "/");
    const broadId = clients[1]!.clientId;
    clients.length = 0;
    ({ createAuth } = await load("/"));
    behave = (c) => c.initRestore.mockResolvedValue({ session });
    const auth = createAuth(makeRepo);
    expect((await auth.restore()).account?.did).toBe("did:plc:abc");
    expect(clients[0]!.clientId).toBe(broadId);
    await auth.signOut();
    expect(clients[0]!.revoke).toHaveBeenCalledWith("did:plc:abc");
    clients.length = 0;
    ({ createAuth } = await load("/"));
    await createAuth(makeRepo).restore();
    expect(String(clients[0]!.clientId)).not.toBe(String(broadId));
  });

  it("is the narrow one for a narrow sign-in", async () => {
    let { createAuth } = await load("/");
    await createAuth(makeRepo).signIn("alice.test", "/");
    const narrowId = clients[0]!.clientId;
    clients.length = 0;
    ({ createAuth } = await load("/?code=abc&state=xyz"));
    behave = (c) => c.initCallback.mockResolvedValue({ session, state: null });
    await createAuth(makeRepo).restore();
    expect(clients[0]!.clientId).toBe(narrowId);
  });
});

describe("the error checks", () => {
  it("tell a scope rejection, a refusal and an unknown handle apart", async () => {
    const { isScopeRejection, isAccessDenied, isHandleNotFound, returnPathOf } = await load("/");
    expect(isScopeRejection(new Error('OAuth "invalid_client_metadata" error: unsupported scope'))).toBe(true);
    expect(isScopeRejection(new Error('OAuth "invalid_client_metadata" error: bad redirect'))).toBe(false);
    expect(isScopeRejection("invalid_client_metadata unsupported_scope")).toBe(false);
    expect(isAccessDenied({ params: new URLSearchParams("error=access_denied") })).toBe(true);
    expect(isAccessDenied({ params: new URLSearchParams("error=server_error") })).toBe(false);
    expect(isHandleNotFound(new Error("Failed to resolve identity: x"))).toBe(true);
    expect(returnPathOf("//evil.example/x")).toBe("/");
    expect(returnPathOf("not json")).toBe("/");
    expect(returnPathOf(null)).toBe("/");
  });
});
