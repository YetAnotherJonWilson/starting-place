// @vitest-environment jsdom
/**
 * Stage 4 task G3: the session's side of the last build and of the placeholder segment
 * (`builder/ui-spec.md` § 1 item 11 and § 3 item 7, in appspec-design).
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { Engine } from "../engine/engine";
import { loadRecord, saveRecord, type Generated } from "../engine/record";
import type { AppSpec } from "../types/appspec";
import { drawSegment } from "./placeholder";
import { BrowserSession } from "./session";

const fixture = JSON.parse(
  readFileSync(join(process.cwd(), "fixtures/01-grocery-list-single-user.appspec.json"), "utf8"),
) as AppSpec;

function engineOn(doc: object): Engine {
  const opened = loadRecord(JSON.parse(JSON.stringify({ ...saveRecord(Engine.start()), document: doc })));
  if (!opened.opened) throw new Error(JSON.stringify(opened.problems));
  return opened.engine;
}

describe("the placeholder segment", () => {
  it("is sixteen lowercase letters and digits, the first a letter", () => {
    for (let i = 0; i < 200; i++) expect(drawSegment()).toMatch(/^[a-z][a-z0-9]{15}$/);
    // A byte past the last whole run of the alphabet is drawn again, not folded in.
    const bytes = [255, 0, ...Array<number>(15).fill(35)];
    expect(drawSegment(() => new Uint8Array([bytes.shift()!]))).toBe("a999999999999999");
  });

  it("is drawn once, when the app has a new data type, and kept after", () => {
    const session = BrowserSession.start();
    session.open(engineOn({ ...fixture, dataTypes: [] }));
    expect(session.keepPlaceholder(() => "k3x9q2m7v8w1z5ab")).toBeUndefined();
    session.open(engineOn(fixture));
    expect(session.keepPlaceholder(() => "k3x9q2m7v8w1z5ab")).toBe("drawn");
    expect(session.keepPlaceholder(() => "zzzzzzzzzzzzzzzz")).toBe("kept");
    expect(session.snapshot().doc.app?.unpublishedSegment).toBe("k3x9q2m7v8w1z5ab");
  });
});

describe("the last build", () => {
  it("is kept by the session, and writing it is a change", () => {
    const session = BrowserSession.start();
    let changes = 0;
    session.onChange(() => changes++);
    expect(session.lastGenerated()).toBeUndefined();
    const build: Generated = { spec: fixture, at: "2026-11-30T12:00:00.000Z", published: [] };
    session.recordGenerated(build);
    expect(session.lastGenerated()).toEqual(build);
    expect(changes).toBe(1);
    session.open(Engine.start());
    expect(session.lastGenerated()).toBeUndefined();
    session.open(Engine.start(), build);
    expect(session.lastGenerated()).toEqual(build);
  });
});
