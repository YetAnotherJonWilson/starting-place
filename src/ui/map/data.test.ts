/** The Data part's words, from the snapshot (`./data.ts`): boxes, lines, fields, warnings. */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { EngineSnapshot } from "../../engine/engine";
import { dataBoxes, OWN_REPO } from "./data";

function state(name: string): EngineSnapshot {
  return JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "..", "e2e", "states", `${name}.state.json`), "utf8")) as EngineSnapshot;
}

describe("the Data part of the map", () => {
  it("before any type, the user's repo is drawn empty", () => {
    expect(dataBoxes(state("b1-data-before-t7"))).toEqual([{ name: OWN_REPO, types: [] }]);
  });

  it("an owned type read from everyone shows its fields, the read's line and the working-together warning", () => {
    expect(dataBoxes(state("b1-data-at-t14"))).toEqual([
      {
        name: "App user’s repo (PDS)",
        types: [
          {
            id: "dt1",
            name: "Grocery item",
            line: "record · 2 fields",
            fields: "createdAt, name",
            reads: ["read by “see what others nearby are adding” · from everyone on the network"],
            warnings: ["working together: not chosen yet"],
          },
        ],
      },
    ]);
  });

  it("an adopted type only read sits in a box named for its publisher, read only; one not yet asked where from is marked", () => {
    const s = state("b1-data-at-t14");
    s.doc.dataTypes!.push({ id: "dt2", name: "Profile", source: "existing-lexicon", lexicon: { nsid: "app.bsky.actor.profile" }, fields: [] });
    s.doc.dataTypes!.push({ id: "dt3", name: "Shop", source: "new", cardinality: "collection", fields: [] });
    const boxes = dataBoxes(s);
    expect(boxes.map((b) => b.name)).toEqual([OWN_REPO, "Network (bsky.app)"]);
    expect(boxes[1]!.types[0]).toMatchObject({ name: "Profile", line: "app.bsky.actor.profile · read only", fields: "" });
    expect(boxes[0]!.types[1]).toMatchObject({ name: "Shop", line: "record · 0 fields", warnings: ["where records come from: not chosen yet"] });
  });

  it("a new type only read from everyone sits in the box for records gathered from the network", () => {
    const s = state("b1-data-at-t14");
    s.doc.requirements = s.doc.requirements.filter((r) => r.type !== "do-data");
    expect(dataBoxes(s).map((b) => [b.name, b.types.map((t) => t.name)])).toEqual([
      [OWN_REPO, []],
      ["Gathered from the network", ["Grocery item"]],
    ]);
  });
});
