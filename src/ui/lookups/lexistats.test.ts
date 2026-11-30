import { describe, expect, it, vi } from "vitest";
import { filterRecords, findByNsid, LexiStats, LEXISTATS_URL, searchCatalog, type LexiStatEntry } from "./lexistats";
import type { FetchFn } from "./fetch";

const catalog: LexiStatEntry[] = [
  {
    nsid: "app.bsky.feed.post",
    description: "Record containing a Bluesky post.",
    category: "social",
    tags: ["feed", "content", "bluesky", "record"],
    schema_type: "record",
    total_events: 1359580,
    unique_users_7d: 10000,
    has_schema: true,
  },
  {
    nsid: "app.bsky.feed.like",
    description: "Record declaring a like of a piece of subject content.",
    category: "social",
    tags: ["feed", "content", "bluesky", "record"],
    schema_type: "record",
    total_events: 7302452,
    unique_users_7d: 10000,
    has_schema: true,
  },
  {
    nsid: "com.example.unknown",
    description: "An unknown lexicon.",
    category: "other",
    tags: [],
    schema_type: null,
    total_events: 50,
    unique_users_7d: 3,
    has_schema: false,
  },
  {
    nsid: "xyz.gaming.score",
    description: "A gaming score record.",
    category: "gaming",
    tags: ["gaming", "score"],
    schema_type: "record",
    total_events: 200,
    unique_users_7d: 15,
    has_schema: true,
  },
];

function answering(response: () => Response) {
  return vi.fn<FetchFn>(() => Promise.resolve(response()));
}

describe("LexiStats.load", () => {
  it("fetches the catalog once and keeps it", async () => {
    const fetchFn = answering(() => new Response(JSON.stringify({ lexicons: catalog })));
    const stats = new LexiStats(fetchFn);
    const first = await stats.load();
    expect(first).toHaveLength(4);
    expect(first[0]?.nsid).toBe("app.bsky.feed.post");
    expect(await stats.load()).toBe(first);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(fetchFn.mock.calls[0]?.[0]).toBe(LEXISTATS_URL);
  });

  it("throws on an error status", async () => {
    const stats = new LexiStats(answering(() => new Response("Server Error", { status: 500 })));
    await expect(stats.load()).rejects.toThrow("LexiStats API failed: 500");
  });

  it("retries after a failure", async () => {
    const fetchFn = vi
      .fn<FetchFn>()
      .mockResolvedValueOnce(new Response("", { status: 503 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ lexicons: catalog })));
    const stats = new LexiStats(fetchFn);
    await expect(stats.load()).rejects.toThrow();
    expect(await stats.load()).toHaveLength(4);
  });

  it("gives an empty catalog when the lexicons key is missing", async () => {
    const stats = new LexiStats(answering(() => new Response("{}")));
    expect(await stats.load()).toEqual([]);
  });

  it("drops entries with no NSID", async () => {
    const stats = new LexiStats(answering(() => new Response(JSON.stringify({ lexicons: [{ x: 1 }, catalog[0]] }))));
    expect((await stats.load()).map((l) => l.nsid)).toEqual(["app.bsky.feed.post"]);
  });
});

describe("LexiStats.cached", () => {
  it("is null before loading and the catalog after", async () => {
    const stats = new LexiStats(answering(() => new Response(JSON.stringify({ lexicons: catalog }))));
    expect(stats.cached()).toBeNull();
    await stats.load();
    expect(stats.cached()).toHaveLength(4);
  });
});

describe("filterRecords", () => {
  it("keeps only record types", () => {
    const records = filterRecords(catalog);
    expect(records).toHaveLength(3);
    expect(records.every((r) => r.schema_type === "record")).toBe(true);
  });

  it("gives an empty list when there are no records", () => {
    expect(filterRecords([{ nsid: "x.y.z", schema_type: null }])).toEqual([]);
  });
});

describe("searchCatalog", () => {
  it("matches the NSID", () => {
    const nsids = searchCatalog(catalog, "bsky.feed").map((r) => r.nsid);
    expect(nsids).toContain("app.bsky.feed.post");
    expect(nsids).toContain("app.bsky.feed.like");
  });

  it("matches the description", () => {
    expect(searchCatalog(catalog, "gaming score").map((r) => r.nsid)).toContain("xyz.gaming.score");
  });

  it("matches tags", () => {
    expect(searchCatalog(catalog, "bluesky")).toHaveLength(2);
  });

  it("ignores case", () => {
    expect(searchCatalog(catalog, "BSKY").length).toBeGreaterThan(0);
  });

  it("ranks by seven-day users, most first", () => {
    const users = searchCatalog(catalog, "record").map((r) => r.unique_users_7d ?? 0);
    expect(users).toEqual([...users].sort((a, b) => b - a));
  });

  it("gives an empty list when nothing matches", () => {
    expect(searchCatalog(catalog, "zzzznonexistent")).toEqual([]);
  });
});

describe("findByNsid", () => {
  it("finds an entry by NSID", () => {
    expect(findByNsid(catalog, "app.bsky.feed.post")?.nsid).toBe("app.bsky.feed.post");
  });

  it("ignores case", () => {
    expect(findByNsid(catalog, "APP.BSKY.FEED.POST")?.nsid).toBe("app.bsky.feed.post");
  });

  it("gives undefined for an unknown NSID", () => {
    expect(findByNsid(catalog, "does.not.exist")).toBeUndefined();
  });
});
