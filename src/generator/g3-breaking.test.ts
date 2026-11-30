/**
 * Stage 4 task G3: the comparison (`builder/ui-spec.md` § 3 item 7 *The comparison*; what
 * breaks is `notes/experiment-log.md` entry 40 point 7, in appspec-design) and the record
 * type names it compares.
 */

import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { AppSpec, DataType } from "../types/appspec";
import { breakingChanges } from "./breaking";
import { recordTypeName } from "./names";

const fixturesDir = fileURLToPath(new URL("../../fixtures/", import.meta.url));
const fixtures = readdirSync(fixturesDir)
  .filter((f) => f.endsWith(".appspec.json"))
  .map((f) => [f, JSON.parse(readFileSync(fixturesDir + f, "utf8")) as AppSpec] as const);

const SIGNED_IN = { handle: "alice.example.com" };
const PLACEHOLDER = { placeholder: "k3x9q2m7v8w1z5ab" };

function spec(dataTypes: DataType[]): AppSpec {
  return { appspec: "0", app: { name: "Groceries" }, archetype: "do-led", answers: [], requirements: [], dataTypes, components: [], views: [] };
}

const item = (fields: DataType["fields"], name = "Grocery item"): DataType => ({
  id: "dt-item",
  name,
  cardinality: "collection",
  source: "new",
  fields,
});

const BASE = item([
  { name: "name", type: "text", required: true },
  { name: "quantity", type: "text", required: false },
  { name: "aisle", type: "enum", values: ["Produce", "Dairy", "Bakery"], required: false },
  { name: "notes", type: "object-list", required: false, fields: [{ name: "line", type: "text", required: false }] },
]);

describe("record type names", () => {
  it("names a new type from the reversed handle, or the placeholder, and keeps an adopted type's lexicon", () => {
    const s = spec([BASE, { id: "dt-post", name: "Post", cardinality: "collection", source: "existing-lexicon", lexicon: { nsid: "app.bsky.feed.post" }, fields: [] }]);
    expect(recordTypeName(s, "dt-item", SIGNED_IN)).toBe("place.starting.com.example.alice.temp.groceryItem");
    expect(recordTypeName(s, "dt-item", PLACEHOLDER)).toBe("place.starting.k3x9q2m7v8w1z5ab.unpublished.groceryItem");
    expect(recordTypeName(s, "dt-post", SIGNED_IN)).toBe("app.bsky.feed.post");
  });
});

describe("the comparison", () => {
  it("finds nothing between an app and itself, for every fixture", () => {
    for (const [name, f] of fixtures) expect(breakingChanges(f, structuredClone(f), SIGNED_IN), name).toEqual([]);
  });

  it("finds nothing in what does not break: a type or optional field added, a field made optional, a choice added, components and views", () => {
    const loosened = item([
      { name: "name", type: "text", required: false },
      { name: "quantity", type: "text", required: false },
      { name: "aisle", type: "enum", values: ["Produce", "Dairy", "Bakery", "Frozen"], required: false },
      { name: "notes", type: "object-list", required: false, fields: [{ name: "line", type: "text", required: false }, { name: "by", type: "text", required: false }] },
      { name: "price", type: "number", required: false },
    ]);
    const next = spec([loosened, item([], "List")].map((t, i) => (i === 1 ? { ...t, id: "dt-list" } : t)));
    next.components = [{ id: "c1" } as never];
    expect(breakingChanges(next, spec([BASE]), SIGNED_IN)).toEqual([]);
  });

  it("names a removed type", () => {
    const [b] = breakingChanges(spec([]), spec([BASE]), SIGNED_IN);
    expect(b).toEqual({
      dataTypeId: "dt-item",
      change: "type-removed",
      sentence: "The data type Grocery item was removed. Grocery item records already written will no longer show in the updated app.",
    });
  });

  it("names a type whose record type name changed: a new handle, signing in after a placeholder, a new name", () => {
    const s = spec([BASE]);
    expect(breakingChanges(s, s, { handle: "alice.other.net" }, SIGNED_IN).map((b) => b.change)).toEqual(["renamed"]);
    expect(breakingChanges(s, s, SIGNED_IN, PLACEHOLDER)).toEqual([
      {
        dataTypeId: "dt-item",
        change: "renamed",
        sentence:
          "Grocery item records are now stored under a new name. Records already written under the old name are left behind and will not show in the updated app.",
      },
    ]);
    expect(breakingChanges(spec([{ ...BASE, name: "Shopping item" }]), s, SIGNED_IN).map((b) => b.change)).toEqual(["renamed"]);
  });

  it("names a field removed, retyped, made required, and a choice taken out, nested fields too", () => {
    const next = spec([
      item([
        { name: "name", type: "text", required: true },
        { name: "quantity", type: "number", required: true },
        { name: "aisle", type: "enum", values: ["Produce"], required: true },
        { name: "notes", type: "object-list", required: false, fields: [] },
      ]),
    ]);
    const found = breakingChanges(next, spec([BASE]), SIGNED_IN);
    expect(found.map((b) => [b.change, b.field])).toEqual([
      ["kind-changed", "quantity"],
      ["made-required", "aisle"],
      ["choice-removed", "aisle"],
      ["choice-removed", "aisle"],
      ["field-removed", "notes.line"],
    ]);
    expect(found[0]!.sentence).toBe(
      "The field quantity on Grocery item changed from text to a number. Grocery item records already written with text in that field will not load in the updated app.",
    );
    expect(found[1]!.sentence).toBe(
      "The field aisle on Grocery item is now required. Grocery item records already written without it will not load in the updated app.",
    );
    expect(found[2]!.sentence).toBe(
      "The choice Dairy was taken out of the field aisle on Grocery item. Grocery item records already written with Dairy in that field will not load in the updated app.",
    );
    expect(found[4]!.sentence).toBe(
      "The field line in notes on Grocery item was removed. What Grocery item records already written hold in that field will no longer show in the updated app.",
    );
  });

  it("leaves an adopted type's fields alone: its records follow their own lexicon", () => {
    const adopted = (fields: DataType["fields"]): DataType => ({ id: "dt-post", name: "Post", cardinality: "collection", source: "existing-lexicon", lexicon: { nsid: "app.bsky.feed.post" }, fields });
    expect(breakingChanges(spec([adopted([])]), spec([adopted([{ name: "text", type: "text", required: true }])]), SIGNED_IN)).toEqual([]);
  });
});
