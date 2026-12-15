/**
 * Stage 2 task B: the saved record (`builder/ui-spec.md` § 3 item 5; build-log entry 16,
 * in appspec-design): the document under one field, the bookkeeping under another,
 * `version: 1` on the record, an upgrade chain, and a newer record refused. Version 3 drops
 * the built-in kind "text" (build-log entry 73).
 */

import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { Engine, type EngineSnapshot } from "./engine";
import {
  loadRecord,
  openRecord,
  RECORD_VERSION,
  recordOf,
  saveRecord,
  snapshotOf,
  UPGRADES,
  type SavedRecord,
} from "./record";

const statesDir = fileURLToPath(new URL("../../e2e/states/", import.meta.url));
const states = readdirSync(statesDir)
  .filter((f) => f.endsWith(".state.json"))
  .map((f) => [f, JSON.parse(readFileSync(statesDir + f, "utf8")) as EngineSnapshot] as const);

/** Through JSON, as storage hands it back. */
const stored = (r: SavedRecord): unknown => JSON.parse(JSON.stringify(r));

describe("the saved record", () => {
  it("holds the document under one field and the bookkeeping under another, at version 3", () => {
    const engine = Engine.start();
    engine.nextQuestion();
    const record = saveRecord(engine);
    expect(RECORD_VERSION).toBe(3);
    expect(Object.keys(record).sort()).toEqual(["bookkeeping", "document", "version"]);
    expect(record.version).toBe(3);
    expect(record.document).toEqual(engine.doc);
    expect(record.document.appspec).toBe("0");
    expect(Object.keys(record.bookkeeping).sort()).toEqual(["current", "session", "worklist"]);
  });

  it("is a copy: changing it changes nothing in the engine", () => {
    const engine = Engine.start();
    const record = saveRecord(engine);
    record.document.answers.push({ id: "a9", text: "x" } as never);
    expect(engine.doc.answers).toEqual([]);
  });

  it("round-trips a fresh session through storage", () => {
    const engine = Engine.start();
    const q = engine.nextQuestion();
    const result = loadRecord(stored(saveRecord(engine)));
    if (!result.opened) throw new Error(result.problems.map((p) => p.sentence).join("\n"));
    expect(result.upgradedFrom).toBeUndefined();
    expect(result.engine.save()).toEqual(engine.save());
    expect(result.engine.nextQuestion()).toEqual(q);
  });

  it.each(states)("round-trips the saved state %s, question for question", (_name, snapshot) => {
    const engine = Engine.load(snapshot);
    const q = engine.nextQuestion();
    const result = loadRecord(stored(saveRecord(engine)));
    if (!result.opened) throw new Error(result.problems.map((p) => p.sentence).join("\n"));
    expect(result.engine.save()).toEqual(engine.save());
    expect(result.engine.nextQuestion()).toEqual(q);
  });

  it("round-trips a snapshot through recordOf and snapshotOf unchanged", () => {
    for (const [, snapshot] of states) {
      const saved = Engine.load(snapshot).save();
      expect(snapshotOf(recordOf(saved))).toEqual(saved);
    }
  });

  it("keeps a skip across a save and load: the skipped question does not come back", () => {
    const engine = Engine.load(states.find(([n]) => n === "b2-adopt-at-t6.state.json")![1]);
    expect(engine.nextQuestion()).toMatchObject({ templateId: "T6", target: "r1" });
    engine.skip();
    const result = loadRecord(stored(saveRecord(engine)));
    if (!result.opened) throw new Error("did not open");
    expect(result.engine.session.asked.has("T6:r1")).toBe(true);
    expect(result.engine.pending.some((i) => i.templateId === "T6")).toBe(false);
  });

  it("has two upgrade steps: from version 1, before the last build was kept, and from version 2, before “text” left the kinds", () => {
    expect(Object.keys(UPGRADES)).toEqual(["1", "2"]);
  });

  it("upgrades a version-2 piece of kind “text” to a piece whose look is not chosen, asked again from the incomplete list", () => {
    const done = states.find(([n]) => n === "q-grocery-done.state.json")![1];
    const record = stored(saveRecord(Engine.load(done))) as SavedRecord;
    const piece = record.document.components[0]!;
    for (const key of ["componentType", "inlayComponentRef", "contentNodes", "componentConfig"] as const) delete piece[key];
    Object.assign(piece, { componentType: "text", origin: "first-party" });
    record.bookkeeping.session.asked.push(`T12:${piece.id}`);
    // Version 3 refuses the kind outright.
    expect(openRecord(record).opened).toBe(false);
    const result = loadRecord({ ...record, version: 2 });
    if (!result.opened) throw new Error(result.problems.map((p) => p.sentence).join("\n"));
    expect(result.upgradedFrom).toBe(2);
    const upgraded = result.engine.doc.components.find((c) => c.id === piece.id)!;
    expect(upgraded.componentType).toBeUndefined();
    expect(upgraded.origin).toBeUndefined();
    // The incomplete list reports it, and its fix asks the question again.
    const at = result.engine.doc.components.indexOf(upgraded);
    expect(result.engine.holes().map((h) => h.path)).toContainEqual(["components", at]);
    expect(result.engine.reask("T12", piece.id)).toBe(true);
    expect(result.engine.nextQuestion()).toMatchObject({ templateId: "T12", target: piece.id });
  });

  it("upgrades an older record step by step, each step from its own version", () => {
    const today = stored(saveRecord(Engine.start())) as SavedRecord;
    // A made-up history for a build at version 3: version 1 kept the document under "app",
    // version 2 kept the bookkeeping under "ledger".
    const ran: number[] = [];
    const chain = {
      version: 3,
      steps: {
        1: (r: Record<string, unknown>) => {
          ran.push(r.version as number);
          const { app, ...rest } = r;
          return { ...rest, document: app };
        },
        2: (r: Record<string, unknown>) => {
          ran.push(r.version as number);
          const { ledger, ...rest } = r;
          return { ...rest, bookkeeping: ledger };
        },
      },
    };
    const v1 = { version: 1, app: today.document, ledger: today.bookkeeping };
    const result = openRecord(v1, chain);
    expect(ran).toEqual([1, 2]);
    expect(result).toEqual({ opened: true, record: { ...today, version: 3 }, upgradedFrom: 1 });
    ran.length = 0;
    expect(openRecord({ version: 2, document: today.document, ledger: today.bookkeeping }, chain)).toMatchObject({
      opened: true,
      upgradedFrom: 2,
    });
    expect(ran).toEqual([2]);
    // Already at the chain's version: no step runs, no upgradedFrom.
    ran.length = 0;
    expect(openRecord({ ...today, version: 3 }, chain)).toEqual({ opened: true, record: { ...today, version: 3 } });
    expect(ran).toEqual([]);
    // The upgraded record loads into a working engine.
    const loaded = loadRecord(v1, chain);
    expect(loaded.opened && loaded.engine.save()).toEqual(Engine.start().save());
  });

  it("reports a missing step instead of skipping over it", () => {
    const today = stored(saveRecord(Engine.start())) as SavedRecord;
    const result = openRecord({ ...today, version: 1 }, { version: 2, steps: {} });
    expect(result).toMatchObject({ opened: false, reason: "malformed", problems: [{ path: ["version"] }] });
  });

  it("refuses a newer record with a result the UI can show", () => {
    const record = stored(saveRecord(Engine.start())) as SavedRecord;
    const result = loadRecord({ ...record, version: RECORD_VERSION + 1 });
    expect(result).toEqual({
      opened: false,
      reason: "newer",
      problems: [
        {
          where: "document",
          path: ["version"],
          sentence: "This app was saved by a newer version of the builder, which this one cannot open.",
        },
      ],
    });
  });

  it("refuses what is not a saved record, saying why", () => {
    const record = stored(saveRecord(Engine.start())) as SavedRecord;
    const cases: [unknown, (string | number)[]][] = [
      [null, []],
      ["text", []],
      [[], []],
      [{ ...record, version: undefined }, ["version"]],
      [{ ...record, version: "1" }, ["version"]],
      [{ ...record, version: 1.5 }, ["version"]],
      [{ ...record, document: undefined }, ["document"]],
      [{ ...record, document: { ...record.document, requirements: "none" } }, ["document", "requirements"]],
      [{ ...record, bookkeeping: undefined }, ["bookkeeping"]],
      [{ ...record, bookkeeping: { ...record.bookkeeping, worklist: {} } }, ["bookkeeping", "worklist"]],
      [{ ...record, bookkeeping: { ...record.bookkeeping, session: { ...record.bookkeeping.session, asked: 3 } } }, ["bookkeeping", "session", "asked"]],
      // A bare snapshot, the engine's own shape, is not a record.
      [Engine.start().save(), ["version"]],
    ];
    for (const [input, path] of cases) {
      const result = loadRecord(input);
      expect(result.opened, JSON.stringify(input)?.slice(0, 80)).toBe(false);
      if (result.opened) continue;
      expect(result.reason).toBe("malformed");
      expect(result.problems[0]!.path).toEqual(path);
      expect(result.problems[0]!.sentence.length).toBeGreaterThan(0);
    }
  });

  it("refuses a record whose document breaks the schema, the paths under document", () => {
    const record = stored(saveRecord(Engine.start())) as SavedRecord;
    const bad = { ...record, document: { ...record.document, archetype: "bogus" } };
    const result = loadRecord(bad);
    expect(result.opened).toBe(false);
    if (result.opened) return;
    expect(result.reason).toBe("malformed");
    expect(result.problems).toEqual([expect.objectContaining({ where: "document", path: ["document", "archetype"] })]);
  });

  it("never throws, whatever it is handed", () => {
    for (const input of [undefined, 0, true, {}, { version: 99 }, { version: 1 }]) {
      expect(() => openRecord(input)).not.toThrow();
    }
  });
});
