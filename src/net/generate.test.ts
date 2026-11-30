import { afterEach, describe, expect, it, vi } from "vitest";
import { XRPCError, type Agent } from "@atproto/api";
import { GENERATE_WORDS, agentTokens, createDeployer, createPublisher, type ServiceToken } from "./generate";

afterEach(() => vi.unstubAllGlobals());

/** A fake worker: records each request and answers with `answer`. */
function worker(answer: () => Response | Promise<Response>) {
  const seen: { url: string; auth: string | null; body: unknown }[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    seen.push({ url, auth: new Headers(init.headers).get("Authorization"), body: JSON.parse(String(init.body)) });
    return answer();
  });
  return seen;
}

const tokens: ServiceToken = async (method) => `token-for-${method}`;
const doc = { lexicon: 1, id: "place.starting.com.example.alice.temp.recipe" };

describe("the publisher", () => {
  it("posts one lexicon with a token naming the publish method", async () => {
    const seen = worker(() => Response.json({ uri: "at://x/y/z" }));
    const result = await createPublisher(tokens, "https://starting.place").publish(doc.id, doc);
    expect(result).toEqual({ ok: true, value: { uri: "at://x/y/z" } });
    expect(seen).toEqual([{ url: "https://starting.place/api/publish", auth: "Bearer token-for-place.starting.publishLexicons", body: { nsid: doc.id, doc } }]);
  });

  it("words each refusal plainly", async () => {
    const cases: [Response, string][] = [
      [Response.json({ error: "name-not-yours" }, { status: 403 }), GENERATE_WORDS.nameNotYours],
      [Response.json({ error: "bad-signature" }, { status: 401 }), GENERATE_WORDS.notConfirmed],
      [Response.json({ error: "handle-mismatch" }, { status: 401 }), GENERATE_WORDS.handleMismatch],
      [Response.json({ error: "write-failed" }, { status: 502 }), GENERATE_WORDS.writeFailed],
      [Response.json({ error: "dns-failed" }, { status: 502 }), GENERATE_WORDS.dnsFailed],
      [new Response("oops", { status: 500 }), "The wizard's server refused this (error 500)."],
    ];
    for (const [answer, reason] of cases) {
      worker(() => answer);
      expect(await createPublisher(tokens, "").publish(doc.id, doc)).toEqual({ ok: false, reason });
    }
  });

  it("says when the server cannot be reached", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("Failed to fetch");
    });
    expect(await createPublisher(tokens, "").publish(doc.id, doc)).toEqual({ ok: false, reason: GENERATE_WORDS.network });
  });

  it("says when the PDS gives no token, or cannot be reached", async () => {
    const seen = worker(() => Response.json({}));
    const refused: ServiceToken = async () => {
      throw new XRPCError(403, "InvalidToken", "Missing required scope");
    };
    const unreachable: ServiceToken = async () => {
      throw new XRPCError(1, "Unknown", "unable to get a response");
    };
    expect(await createPublisher(refused, "").publish(doc.id, doc)).toEqual({ ok: false, reason: GENERATE_WORDS.noToken });
    expect(await createPublisher(unreachable, "").publish(doc.id, doc)).toEqual({ ok: false, reason: GENERATE_WORDS.pdsNetwork });
    expect(seen).toEqual([]);
  });
});

describe("the deployer", () => {
  it("posts the files, text as text and bytes as base64, with a token naming the deploy method", async () => {
    const seen = worker(() => Response.json({ address: "https://recipe-box--alice.starting.place/" }));
    const result = await createDeployer(tokens, "https://starting.place").deploy(
      "3kabc",
      "recipe-box",
      [{ path: "index.html", content: "<html>" }, { path: "icon.png", content: Uint8Array.from([0x89, 0x50, 0x4e, 0x47]) }],
      "atproto",
    );
    expect(result).toEqual({ ok: true, value: { address: "https://recipe-box--alice.starting.place/" } });
    expect(seen[0]).toEqual({
      url: "https://starting.place/api/deploy",
      auth: "Bearer token-for-place.starting.deployApp",
      body: { appId: "3kabc", slug: "recipe-box", scope: "atproto", files: [{ path: "index.html", text: "<html>" }, { path: "icon.png", base64: "iVBORw==" }] },
    });
  });

  it("gives the ruled sentence for a name another of the author's apps holds", async () => {
    worker(() => Response.json({ error: "slug-taken" }, { status: 409 }));
    expect(await createDeployer(tokens, "").deploy("a", "b", [], "atproto")).toEqual({ ok: false, reason: "Another of your apps already uses this name." });
    worker(() => Response.json({ error: "storage-failed" }, { status: 502 }));
    expect(await createDeployer(tokens, "").deploy("a", "b", [], "atproto")).toEqual({ ok: false, reason: GENERATE_WORDS.storageFailed });
  });
});

describe("tokens through the signed-in agent", () => {
  it("asks the PDS for a token addressed to the worker and naming the method", async () => {
    const getServiceAuth = vi.fn(async () => ({ data: { token: "t" } }));
    const agent = { com: { atproto: { server: { getServiceAuth } } } } as unknown as Agent;
    expect(await agentTokens(agent, "did:web:starting.place#wizard")("place.starting.deployApp")).toBe("t");
    expect(getServiceAuth).toHaveBeenCalledWith({ aud: "did:web:starting.place#wizard", lxm: "place.starting.deployApp" });
  });
});
