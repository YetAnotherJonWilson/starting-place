/**
 * Stage 4 task G3 (`notes/stage4-inventory.md` § 1 G3, in appspec-design): the saved record's
 * last build at version 2 with its upgrade step from version 1, emit taking the description
 * with the author (`builder/ui-spec.md` § 3 item 7 *How the UI asks*), and the placeholder
 * segment kept in the document (§ 1 item 11).
 */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { AppSpec } from "../types/appspec";
import { Engine } from "./engine";
import { loadRecord, openRecord, recordOf, saveRecord, type Generated, type SavedRecord } from "./record";
import { validate } from "./validate";

const fixture = JSON.parse(
  readFileSync(fileURLToPath(new URL("../../fixtures/01-grocery-list-single-user.appspec.json", import.meta.url)), "utf8"),
) as AppSpec;

const stored = (r: unknown): unknown => JSON.parse(JSON.stringify(r));

/** An engine on a finished document: the fixture, opened as a file is. */
function finished(): Engine {
  const opened = loadRecord(stored({ ...saveRecord(Engine.start()), document: fixture }));
  if (!opened.opened) throw new Error(JSON.stringify(opened.problems));
  return opened.engine;
}

const BUILD: Generated = { spec: fixture, address: "https://starting.place/apps/alice.example.com/grocery-list/", at: "2026-11-30T12:00:00.000Z", published: ["place.starting.com.example.alice.temp.groceryItem"] };

describe("the record's last build", () => {
  it("is left out until there is one, and kept through storage once there is", () => {
    const engine = Engine.start();
    expect("generated" in saveRecord(engine)).toBe(false);
    const record = stored(recordOf(engine.save(), BUILD)) as SavedRecord;
    expect(record.version).toBe(2);
    const opened = loadRecord(record);
    expect(opened.opened && opened.generated).toEqual(BUILD);
  });

  it("upgrades a version-1 record, which was never generated", () => {
    const v1 = { ...(stored(saveRecord(Engine.start())) as SavedRecord), version: 1 };
    const result = openRecord(v1);
    expect(result).toMatchObject({ opened: true, upgradedFrom: 1, record: { version: 2 } });
    expect(result.opened && "generated" in result.record).toBe(false);
  });

  it("refuses a damaged last build", () => {
    const record = stored(saveRecord(Engine.start())) as SavedRecord;
    const result = openRecord({ ...record, generated: { spec: fixture, at: 3, published: [] } });
    expect(result).toMatchObject({ opened: false, reason: "malformed", problems: [{ path: ["generated"] }] });
  });
});

describe("emit", () => {
  it("writes the description with the author; an empty one leaves the app with none", () => {
    expect(finished().emit("alice.example.com", "Lists for the shop").app).toEqual({
      name: "Grocery List",
      description: "Lists for the shop",
      author: "alice.example.com",
    });
    expect(finished().emit(undefined, "  ").app).toEqual({ name: "Grocery List" });
    expect(finished().emit().app).toEqual(fixture.app);
  });
});

describe("the placeholder segment", () => {
  it("is kept once, in app.unpublishedSegment, and the schema takes it", () => {
    const engine = finished();
    expect(engine.keepUnpublishedSegment("k3x9q2m7v8w1z5ab")).toBe("k3x9q2m7v8w1z5ab");
    expect(engine.keepUnpublishedSegment("a000000000000000")).toBe("k3x9q2m7v8w1z5ab");
    expect(engine.doc.app?.unpublishedSegment).toBe("k3x9q2m7v8w1z5ab");
    expect(validate(engine.doc)).toEqual([]);
    expect(engine.emit().app.unpublishedSegment).toBe("k3x9q2m7v8w1z5ab");
  });

  it("refuses a segment of the wrong shape, and the schema does too", () => {
    expect(() => finished().keepUnpublishedSegment("1abcdefghijklmno")).toThrow();
    expect(() => finished().keepUnpublishedSegment("abc")).toThrow();
    const doc = { ...fixture, app: { ...fixture.app, unpublishedSegment: "Abcdefghijklmnop" } };
    expect(validate(doc).map((p) => p.path)).toEqual([["app", "unpublishedSegment"]]);
  });

  it("waits for the app's name", () => {
    expect(Engine.start().keepUnpublishedSegment("k3x9q2m7v8w1z5ab")).toBeUndefined();
  });
});
