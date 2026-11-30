/**
 * Stage 2 task B: one skip for every card (`notes/wizard-flow.md`, "Skip for now";
 * decisions.md 2026-11-28, second and third, in appspec-design).
 */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { askedKey, catalog, type TemplateId } from "../templates";
import { Engine, Refusal, type EngineSnapshot } from "./engine";

function state(name: string): EngineSnapshot {
  const path = fileURLToPath(new URL(`../../e2e/states/${name}.state.json`, import.meta.url));
  return JSON.parse(readFileSync(path, "utf8")) as EngineSnapshot;
}

/** A saved state with `item` as the outstanding question. */
function withFirst(snapshot: EngineSnapshot, item: { templateId: TemplateId; target?: string; routed?: boolean }): EngineSnapshot {
  const copy = structuredClone(snapshot);
  copy.current = { ...item, seq: copy.worklist.seqCounter++ };
  return copy;
}

/** The b2 state, at T6 on r1. */
function atT6(): Engine {
  const engine = Engine.load(state("b2-adopt-at-t6"));
  expect(engine.nextQuestion()).toMatchObject({ templateId: "T6", target: "r1" });
  return engine;
}

function refusalOf(f: () => void): Refusal {
  try {
    f();
  } catch (e) {
    if (e instanceof Refusal) return e;
    throw e;
  }
  throw new Error("expected a refusal");
}

describe("Engine.skip", () => {
  it("is taken on every template's question: nothing written, the question marked asked, not asked again", () => {
    const base = state("b4-components-at-grouping");
    for (const t of catalog) {
      const target = t.id === "T2" || t.id === "T0" || t.id === "T1" ? undefined : "skip-target";
      const engine = Engine.load(withFirst(base, { templateId: t.id, ...(target !== undefined ? { target } : {}) }));
      const before = engine.save();
      expect(engine.canSkip(), t.id).toBe(true);
      engine.skip();
      const after = engine.save();
      expect(after.doc, t.id).toEqual(before.doc);
      expect(after.session.asked, t.id).toContain(askedKey(t.id, target));
      expect(engine.pending.some((i) => i.templateId === t.id && i.target === target), t.id).toBe(false);
      expect(engine.nextQuestion()?.templateId === t.id && engine.nextQuestion()?.target === target, t.id).toBe(false);
    }
  });

  it("takes a skip on T0 and on T1, whose card shows none (experiment-log entry 16)", () => {
    const engine = Engine.start();
    expect(engine.nextQuestion()?.templateId).toBe("T0");
    engine.skip();
    expect(engine.doc.answers).toEqual([]);
    expect(engine.nextQuestion()?.templateId).toBe("T1");
    expect(engine.canSkip()).toBe(true);
    engine.skip();
    expect(engine.doc.app).toBeUndefined();
    expect(engine.session.asked.has("T1:")).toBe(true);
    expect(engine.holes().map((h) => h.path[0])).toEqual(expect.arrayContaining(["app", "archetype"]));
  });

  it("on T6 writes nothing and queues T15, the template's afterSkip", () => {
    const engine = atT6();
    const before = engine.save();
    engine.skip();
    expect(engine.save().doc).toEqual(before.doc);
    expect(engine.session.asked.has("T6:r1")).toBe(true);
    expect(engine.pending.some((i) => i.templateId === "T6")).toBe(false);
    // The chain-drain re-offer of T2 comes first (DQ-61), then the formation T6 released.
    expect(engine.nextQuestion()?.templateId).toBe("T2");
    engine.answer({ done: true });
    expect(engine.nextQuestion()).toMatchObject({ templateId: "T15", target: "r1" });
  });

  it("no longer takes T6's retired skip choice as an answer", () => {
    const engine = atT6();
    expect(() => engine.answer({ choice: "skip" })).toThrow(Refusal);
  });

  it("refuses on T13 after the whose-records answer, writing nothing", () => {
    const engine = Engine.load(state("b3-reads-set"));
    let q = engine.nextQuestion();
    while (q !== undefined && q.templateId !== "T13") {
      engine.answer({ done: true });
      q = engine.nextQuestion();
    }
    expect(q).toMatchObject({ templateId: "T13", target: "r1" });
    expect(engine.canSkip()).toBe(false);
    const before = engine.save();
    const r = refusalOf(() => engine.skip());
    expect(r.problems).toEqual([{ where: "answer", path: [], sentence: expect.stringContaining("whose records") }]);
    expect(engine.save()).toEqual(before);
    expect(engine.nextQuestion()).toMatchObject({ templateId: "T13", target: "r1" });
  });

  it("refuses on T16 after the whose-records answer, writing nothing", () => {
    const engine = Engine.load(state("b3-reads-network"));
    let q = engine.nextQuestion();
    while (q !== undefined && q.templateId !== "T16") {
      engine.answer({ done: true });
      q = engine.nextQuestion();
    }
    expect(q).toMatchObject({ templateId: "T16", target: "r1" });
    expect(engine.canSkip()).toBe(false);
    const before = engine.save();
    expect(() => engine.skip()).toThrow(Refusal);
    expect(engine.save()).toEqual(before);
  });

  it("takes a skip on T16 reached from the revisit-read event", () => {
    const path = fileURLToPath(new URL("../../fixtures/05-bluesky-feed-viewer.appspec.json", import.meta.url));
    const { ["//"]: _note, ...doc } = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
    const engine = Engine.load({
      doc: doc as unknown as EngineSnapshot["doc"],
      session: { pendingClassifications: [], answerZero: [], asked: [], generationRequested: false },
      worklist: { items: [], seqCounter: 0 },
    });
    engine.revisitRead("read-posts");
    expect(engine.nextQuestion()).toMatchObject({ templateId: "T16", target: "read-posts" });
    expect(engine.canSkip()).toBe(true);
    const before = engine.save().doc;
    engine.skip();
    expect(engine.save().doc).toEqual(before);
    expect(engine.nextQuestion()?.templateId === "T16").toBe(false);
  });

  it("refuses on T11 when T15's two-linked or wire answer routed it, and takes it otherwise", () => {
    const base = state("b4-components-at-grouping");
    const routed = Engine.load(withFirst(base, { templateId: "T11", target: "c-input", routed: true }));
    expect(routed.canSkip()).toBe(false);
    const r = refusalOf(() => routed.skip());
    expect(r.problems[0]!.sentence).toContain("two pieces separate");
    const swept = Engine.load(withFirst(base, { templateId: "T11", target: "c-list" }));
    expect(swept.canSkip()).toBe(true);
    swept.skip();
    expect(swept.session.asked.has("T11:c-list")).toBe(true);
  });

  it("keeps the chain tag on what follows a skip", () => {
    const engine = atT6();
    engine.skip();
    expect(engine.pending.find((i) => i.templateId === "T15" && i.target === "r1")?.answerId).toBe("a1");
  });

  it("throws when no question is outstanding", () => {
    const engine = Engine.load(state("b4-components-at-grouping"));
    expect(() => engine.skip()).toThrow(/no question is outstanding/);
  });

  it("loads an older save's skippedData as T6's ledger key", () => {
    const snap = state("b4-components-at-grouping");
    snap.session.skippedData = ["r9"];
    const engine = Engine.load(snap);
    expect(engine.session.asked.has("T6:r9")).toBe(true);
    expect(engine.save().session.skippedData).toBeUndefined();
  });
});
