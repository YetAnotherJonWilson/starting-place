import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LexiconGardenLookup, NameSuggestion } from "./lexicon-garden";
import type { LexiconCatalogLookup, LexiStatEntry } from "./lexistats";
import { LexiconSearch, TYPING_PAUSE_MS, type LexiconSearchResults } from "./lexicon-search";

/** A stand-in Lexicon Garden: answers from a table, or fails when told to. */
function standInGarden(answers: Record<string, NameSuggestion[]>, fail = false): LexiconGardenLookup {
  return {
    suggest: vi.fn((query: string) => (fail ? Promise.reject(new Error("down")) : Promise.resolve(answers[query] ?? []))),
    resolve: () => Promise.reject(new Error("not used")),
  };
}

function standInCatalog(entries: LexiStatEntry[] | null): LexiconCatalogLookup {
  return { load: () => Promise.resolve(entries ?? []), cached: () => entries };
}

const catalog: LexiStatEntry[] = [
  { nsid: "com.example.recipe", description: "A recipe", unique_users_7d: 5 },
  { nsid: "org.cook.recipe", description: "Another recipe", unique_users_7d: 50 },
];

describe("LexiconSearch.search", () => {
  it("lists Lexicon Garden first, then catalog matches it did not return", async () => {
    const search = new LexiconSearch(standInGarden({ recipe: [{ nsid: "COM.example.recipe" }] }), standInCatalog(catalog));
    const results = await search.search("recipe");
    expect(results.garden.map((s) => s.nsid)).toEqual(["COM.example.recipe"]);
    expect(results.catalogOnly.map((l) => l.nsid)).toEqual(["org.cook.recipe"]);
    expect(results.failed).toBe(false);
  });

  it("searches the catalog only once it has loaded", async () => {
    const search = new LexiconSearch(standInGarden({}), standInCatalog(null));
    expect((await search.search("recipe")).catalogOnly).toEqual([]);
  });

  it("fails only when Lexicon Garden fails and the catalog adds nothing", async () => {
    const withCatalog = new LexiconSearch(standInGarden({}, true), standInCatalog(catalog));
    const r1 = await withCatalog.search("recipe");
    expect(r1.failed).toBe(false);
    expect(r1.catalogOnly).toHaveLength(2);

    const without = new LexiconSearch(standInGarden({}, true), standInCatalog([]));
    const r2 = await without.search("recipe");
    expect(r2.failed).toBe(true);
    // The reason, as Lexicon Garden's failure gave it, for the failure in the card.
    expect(r2.reason).toBe("down");
  });
});

describe("LexiconSearch.typed", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("waits for the pause in typing, then searches the trimmed text once", async () => {
    const garden = standInGarden({ recipe: [{ nsid: "a.b.recipe" }] });
    const search = new LexiconSearch(garden, standInCatalog([]));
    const seen: LexiconSearchResults[] = [];
    search.typed("rec", (r) => seen.push(r));
    search.typed(" recipe ", (r) => seen.push(r));
    await vi.advanceTimersByTimeAsync(TYPING_PAUSE_MS - 1);
    expect(garden.suggest).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(garden.suggest).toHaveBeenCalledTimes(1);
    expect(garden.suggest).toHaveBeenCalledWith("recipe");
    expect(seen.map((r) => r.query)).toEqual(["recipe"]);
  });

  it("answers an empty field at once with no results", () => {
    const garden = standInGarden({});
    const search = new LexiconSearch(garden, standInCatalog(catalog));
    const seen: LexiconSearchResults[] = [];
    search.typed("   ", (r) => seen.push(r));
    expect(seen).toEqual([{ query: "", garden: [], catalogOnly: [], failed: false }]);
    expect(garden.suggest).not.toHaveBeenCalled();
  });

  it("drops a slow answer to an older query once a newer one is typed", async () => {
    let releaseOld: (value: NameSuggestion[]) => void = () => {};
    const garden: LexiconGardenLookup = {
      suggest: (query) =>
        query === "old" ? new Promise((resolve) => (releaseOld = resolve)) : Promise.resolve([{ nsid: "n.e.w" }]),
      resolve: () => Promise.reject(new Error("not used")),
    };
    const search = new LexiconSearch(garden, standInCatalog([]));
    const seen: string[] = [];
    search.typed("old", (r) => seen.push(r.query));
    await vi.advanceTimersByTimeAsync(TYPING_PAUSE_MS);
    search.typed("new", (r) => seen.push(r.query));
    await vi.advanceTimersByTimeAsync(TYPING_PAUSE_MS);
    releaseOld([{ nsid: "o.l.d" }]);
    await vi.advanceTimersByTimeAsync(0);
    expect(seen).toEqual(["new"]);
  });
});
