/**
 * The comparison with the last build (experiment-log entry 53): a PDS hands records back with
 * their keys sorted, so the last build read from the repo must still match the page's own
 * emit of the same app.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { changedSince, sameText } from "./generated";
import type { AppSpec } from "../types/appspec";

/** The value with every object's keys sorted, as a PDS's DAG-CBOR hands a record back. */
function asStored<T>(value: T): T {
  return JSON.parse(sameText(value)) as T;
}

/** A finished app: the single-user grocery list fixture. */
function someSpec(): AppSpec {
  const file = join(import.meta.dirname, "../../fixtures/01-grocery-list-single-user.appspec.json");
  return JSON.parse(readFileSync(file, "utf8")) as AppSpec;
}

describe("changedSince", () => {
  it("the same app with its keys in another order has not changed", () => {
    const spec = someSpec();
    const stored = asStored(spec);
    expect(JSON.stringify(stored)).not.toBe(JSON.stringify(spec));
    expect(changedSince(spec, { spec: stored, at: "2026-11-30T00:00:00Z", published: [] })).toBe(false);
  });

  it("a real change still counts, and array order still matters", () => {
    const spec = someSpec();
    const renamed = { ...spec, archetype: spec.archetype === "do-led" ? "show-led" : "do-led" } as AppSpec;
    expect(changedSince(renamed, { spec: asStored(spec), at: "x", published: [] })).toBe(true);
    expect(sameText({ a: [1, 2] })).not.toBe(sameText({ a: [2, 1] }));
    expect(sameText({ b: 1, a: { d: 1, c: 2 } })).toBe(sameText({ a: { c: 2, d: 1 }, b: 1 }));
  });
});
