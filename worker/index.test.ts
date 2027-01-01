import { describe, expect, it, vi } from "vitest";
import worker from "./index";
import { aContext } from "./test-support";

const assets = { fetch: vi.fn(async () => new Response("the page")) };
const env = { ASSETS: assets } as never;
const get = (url: string) => worker.fetch(new Request(url), env, aContext());

describe("the worker", () => {
  it("serves the narrow client's metadata built from the request's origin", async () => {
    const res = await get("https://wizard.example/client-metadata.json");
    expect(res.headers.get("Content-Type")).toBe("application/json");
    expect(await res.json()).toMatchObject({
      client_id: "https://wizard.example/client-metadata.json",
      client_uri: "https://wizard.example",
      redirect_uris: ["https://wizard.example"],
      scope:
        "atproto repo:place.starting.appDesign repo:place.starting.pageLayout" +
        " rpc:place.starting.publishLexicons?aud=did:web:wizard.example%23wizard" +
        " rpc:place.starting.deployApp?aud=did:web:wizard.example%23wizard",
      token_endpoint_auth_method: "none",
      dpop_bound_access_tokens: true,
    });
  });

  it("serves the broad client's metadata at its own address", async () => {
    const body = await (await get("https://preview.example/client-metadata-compat.json")).json();
    expect(body).toMatchObject({ client_id: "https://preview.example/client-metadata-compat.json", scope: "atproto transition:generic" });
  });

  it("serves the did:web document naming the #wizard service, the tokens' audience", async () => {
    expect(await (await get("https://starting.place/.well-known/did.json")).json()).toEqual({
      "@context": ["https://www.w3.org/ns/did/v1"],
      id: "did:web:starting.place",
      service: [{ id: "#wizard", type: "AppSpecWizard", serviceEndpoint: "https://starting.place" }],
    });
  });

  it("answers the Lexicon Garden proxy's preflight with CORS headers", async () => {
    const res = await worker.fetch(new Request("https://wizard.example/lexicon-garden/xrpc/x", { method: "OPTIONS" }), env, aContext());
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("*");
  });

  it("sends www on to the bare address, path and query kept", async () => {
    const res = await get("https://www.wizard.example/build/x?y=1");
    expect(res.status).toBe(301);
    expect(res.headers.get("Location")).toBe("https://wizard.example/build/x?y=1");
  });

  it("serves the packed libraries to any origin, the deployed apps on their own hosts", async () => {
    const res = await get("https://starting.place/gen-libs/@atproto/api.js");
    expect(await res.text()).toBe("the page");
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("*");
    expect((await get("https://starting.place/build/x")).headers.get("Access-Control-Allow-Origin")).toBeNull();
    assets.fetch.mockClear();
  });

  it("is the wizard on starting.place and a host outside the app domains, never an app", async () => {
    expect(await (await get("https://starting.place/build/x")).text()).toBe("the page");
    expect(((await (await get("https://starting.place/client-metadata.json")).json()) as { client_id: string }).client_id).toBe("https://starting.place/client-metadata.json");
    expect((await get("https://www.starting.place/")).headers.get("Location")).toBe("https://starting.place/");
    expect(await (await get("https://appspec-wizard.example.workers.dev/")).text()).toBe("the page");
    assets.fetch.mockClear();
  });

  it("hands every other path to the page's files", async () => {
    expect(await (await get("https://wizard.example/build/x")).text()).toBe("the page");
    expect(assets.fetch).toHaveBeenCalledOnce();
  });
});
