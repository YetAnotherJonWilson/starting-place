import { describe, expect, it, vi } from "vitest";
import { LexiconGarden } from "./lexicon-garden";
import type { FetchFn } from "./fetch";

function answering(body: unknown, status = 200) {
  return vi.fn<FetchFn>(() => Promise.resolve(new Response(JSON.stringify(body), { status })));
}

describe("LexiconGarden.suggest", () => {
  it("asks the proxied suggest endpoint with the query encoded", async () => {
    const fetchFn = answering({ suggestions: [] });
    await new LexiconGarden(fetchFn).suggest("my recipe");
    expect(fetchFn.mock.calls[0]?.[0]).toBe("/lexicon-garden/xrpc/garden.lexicon.suggest?q=my%20recipe");
  });

  it("keeps each suggestion's NSID and kind, and drops entries with no NSID", async () => {
    const fetchFn = answering({
      suggestions: [
        { nsid: "com.example.recipe", lexiconType: "record", did: "did:plc:x", uri: "at://did:plc:x/com.atproto.lexicon.schema/com.example.recipe" },
        { label: "old shape" },
        { nsid: "com.example.recipe.get" },
      ],
    });
    const suggestions = await new LexiconGarden(fetchFn).suggest("recipe");
    expect(suggestions).toEqual([
      { nsid: "com.example.recipe", lexiconType: "record", did: "did:plc:x", uri: "at://did:plc:x/com.atproto.lexicon.schema/com.example.recipe" },
      { nsid: "com.example.recipe.get" },
    ]);
  });

  it("gives an empty list when the suggestions key is missing", async () => {
    expect(await new LexiconGarden(answering({})).suggest("x")).toEqual([]);
  });

  it("throws on an error status", async () => {
    await expect(new LexiconGarden(answering({}, 500)).suggest("x")).rejects.toThrow("Search failed: 500");
  });
});

describe("LexiconGarden.resolve", () => {
  const schema = { lexicon: 1, id: "com.example.recipe", defs: { main: { type: "record", key: "tid" } } };

  it("asks resolveLexicon and returns the schema", async () => {
    const fetchFn = answering({ cid: "bafy", uri: "at://x", schema });
    const resolved = await new LexiconGarden(fetchFn).resolve("com.example.recipe");
    expect(fetchFn.mock.calls[0]?.[0]).toBe("/lexicon-garden/xrpc/com.atproto.lexicon.resolveLexicon?nsid=com.example.recipe");
    expect(resolved).toEqual({ cid: "bafy", uri: "at://x", schema });
  });

  it("throws when the answer has no schema", async () => {
    await expect(new LexiconGarden(answering({ cid: "bafy" })).resolve("a.b.c")).rejects.toThrow(/no schema/);
  });

  it("throws on an error status", async () => {
    await expect(new LexiconGarden(answering({}, 404)).resolve("a.b.c")).rejects.toThrow("Resolution failed: 404");
  });
});
