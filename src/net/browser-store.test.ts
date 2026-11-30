import { describe, expect, it } from "vitest";
import { BROWSER_APP_KEY, createBrowserStore } from "./browser-store";
import { aRecord } from "./test-support";

function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() { return m.size; },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, v),
  };
}

describe("the browser's one app", () => {
  it("writes, reads and clears the saved record under one key", () => {
    const storage = memoryStorage();
    const store = createBrowserStore(() => storage);
    expect(store.read()).toBeUndefined();
    const record = aRecord();
    expect(store.write(record)).toBe(true);
    expect(JSON.parse(storage.getItem(BROWSER_APP_KEY)!)).toEqual(record);
    expect(store.read()).toEqual({ record });
    store.clear();
    expect(store.read()).toBeUndefined();
  });

  it("says why a kept app will not open", () => {
    const storage = memoryStorage();
    const store = createBrowserStore(() => storage);
    storage.setItem(BROWSER_APP_KEY, "not json");
    expect(store.read()).toEqual({ unreadable: "This is not a saved app." });
  });

  it("never throws when storage is blocked or missing", () => {
    const blocked = createBrowserStore(() => { throw new Error("SecurityError"); });
    expect(blocked.read()).toBeUndefined();
    expect(blocked.write(aRecord())).toBe(false);
    expect(() => blocked.clear()).not.toThrow();
    const full = memoryStorage();
    full.setItem = () => { throw new Error("QuotaExceededError"); };
    expect(createBrowserStore(() => full).write(aRecord())).toBe(false);
    expect(createBrowserStore(() => undefined).write(aRecord())).toBe(false);
  });
});
