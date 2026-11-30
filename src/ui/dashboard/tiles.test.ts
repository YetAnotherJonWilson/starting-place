import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import type { EngineSnapshot } from "../../engine/engine";
import { recordOf, type SavedRecord } from "../../engine/record";
import { lastSaved, tileOf } from "./tiles";
import { DASHBOARD_WORDS as W } from "./words";

const record = (name: string): SavedRecord =>
  recordOf(JSON.parse(readFileSync(join(import.meta.dirname, "../../../e2e/states", `${name}.state.json`), "utf8")) as EngineSnapshot);

const NOW = new Date(2026, 10, 29, 15, 0, 0);
const at = (ms: number): string => new Date(NOW.getTime() - ms).toISOString();

describe("Last saved", () => {
  test("just now, minutes, hours, yesterday, a date, a date in another year", () => {
    expect(lastSaved(at(20_000), NOW)).toBe(W.savedJustNow);
    expect(lastSaved(at(60_000), NOW)).toBe("Last saved 1 minute ago");
    expect(lastSaved(at(3 * 60_000), NOW)).toBe("Last saved 3 minutes ago");
    expect(lastSaved(at(2 * 3_600_000), NOW)).toBe("Last saved 2 hours ago");
    expect(lastSaved(new Date(2026, 10, 28, 9).toISOString(), NOW)).toBe(W.savedYesterday);
    expect(lastSaved(new Date(2026, 10, 3, 9).toISOString(), NOW)).toBe("Last saved on November 3");
    expect(lastSaved(new Date(2025, 2, 14, 9).toISOString(), NOW)).toBe("Last saved on March 14, 2025");
  });

  test("no line when the time does not read", () => {
    expect(lastSaved("", NOW)).toBeUndefined();
    expect(lastSaved("not a date", NOW)).toBeUndefined();
  });
});

describe("a tile", () => {
  test("a finished app: its name, no lines left, its diagram's names", () => {
    const tile = tileOf({ key: "k1", cid: "c", updatedAt: at(3 * 60_000), record: record("g-finished") }, NOW);
    expect(tile).toMatchObject({
      kind: "app",
      name: "Grocery list",
      finished: true,
      left: [],
      saved: "Last saved 3 minutes ago",
      miniature: { data: ["Grocery item"], components: ["Add-item form", "Item list"], pages: ["My list"] },
    });
  });

  test("an unfinished app says how many things are left", () => {
    const tile = tileOf({ key: "k2", cid: "c", updatedAt: "", record: record("h-at-t7") }, NOW);
    expect(tile).toMatchObject({ kind: "app", finished: false, left: [W.left(4), W.leftLine] });
    expect(tile.saved).toBeUndefined();
  });

  test("with nothing incomplete but a question still to ask, the wizard has questions left", () => {
    const tile = tileOf({ key: "k3", cid: "c", updatedAt: "", record: record("b5-views-menu") }, NOW);
    expect(tile).toMatchObject({ kind: "app", finished: false, left: [W.questionsLeft, W.leftLine] });
  });

  test("an app with no name yet is an Untitled app", () => {
    expect(tileOf({ key: "k4", cid: "c", updatedAt: "", record: record("c-at-t1") }, NOW).name).toBe(W.untitled);
  });

  test("a record that will not open gives its reason", () => {
    expect(tileOf({ key: "k5", cid: "c", updatedAt: "", unreadable: "This saved app has no document." }, NOW)).toEqual({
      kind: "unreadable",
      key: "k5",
      name: W.untitled,
      reason: "This saved app has no document.",
    });
  });

  test("the count is singular for one", () => {
    expect(W.left(1)).toBe("not finished · 1 thing left");
  });
});
