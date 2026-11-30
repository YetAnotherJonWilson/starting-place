/**
 * Milestone-3 tests: the replay-harness scaffolding itself — script running with per-step
 * assertions, event steps, id injection via answer payloads, annotation stripping, and the
 * fixture-loading + quiescence wiring. Replaying fixture #1 to green is milestone 4; these
 * stay synthetic.
 */

import { describe, expect, it } from "vitest";
import type { AppSpec } from "../types/appspec";
import {
  assertQuiescent,
  loadFixture,
  replayFixture,
  ReplayError,
  runScript,
  sortNodeArrays,
  stripAnnotations,
  type ReplayStep,
} from "./replay";

/**
 * Intake through an answer-zero drain — the smallest complete-ish script. The last step
 * is the DQ-61 chain-drain re-offer, exited with "that's everything" (quiescence needs
 * the exit: a text-answered T2 always queues the next re-offer).
 */
const intakeToQuiescence: ReplayStep[] = [
  { expect: { templateId: "T0" }, answer: { fit: "core" } },
  { expect: { templateId: "T1" }, answer: { archetype: "do-led", name: "Groceries" } },
  { expect: { templateId: "T2" }, answer: { id: "a1", text: "I want to add items" } },
  { expect: { templateId: "T3", target: "a1" }, answer: { answerZero: true } },
  { expect: { templateId: "T2" }, answer: { done: true } },
];

describe("runScript", () => {
  it("replays a script step-for-step and returns the drained engine", () => {
    const engine = runScript(intakeToQuiescence);
    // Id injection is just the answer payload: the script's hand-chosen id landed as-is.
    expect(engine.doc.answers).toEqual([{ id: "a1", text: "I want to add items" }]);
    expect(() => assertQuiescent(engine)).not.toThrow();
  });

  it("replays event steps: a new line of thought re-opens T2 after the intake exit", () => {
    const engine = runScript([
      ...intakeToQuiescence,
      { event: "new-line-of-thought" },
      { expect: { templateId: "T2" }, answer: { id: "a2", text: "also a settings page" } },
      { expect: { templateId: "T3", target: "a2" }, answer: { answerZero: true } },
      { expect: { templateId: "T2" }, answer: { done: true } },
    ]);
    expect(engine.doc.answers.map((a) => a.id)).toEqual(["a1", "a2"]);
  });

  it("fails a wrong-question step with the step number, both invocations, and the queue", () => {
    const script: ReplayStep[] = [
      { expect: { templateId: "T0" }, answer: {} },
      { expect: { templateId: "T5", target: "r9" }, answer: {} },
    ];
    expect(() => runScript(script)).toThrow(ReplayError);
    expect(() => runScript(script)).toThrow(
      /step 2: expected T5:r9 but the engine asks T1: \("Name and kind"\) — pending: \[/,
    );
  });

  it("fails a step that meets a quiescent engine, saying so", () => {
    expect(() =>
      runScript([...intakeToQuiescence, { expect: { templateId: "T4", target: "r1" }, answer: {} }]),
    ).toThrow(/step 6: expected T4:r1 but the engine is quiescent/);
  });
});

describe("assertQuiescent", () => {
  it("names the outstanding question when the session is not drained", () => {
    const engine = runScript(intakeToQuiescence.slice(0, 2));
    expect(() => assertQuiescent(engine)).toThrow(/expected quiescence[\s\S]*asks T2:/);
  });
});

describe("stripAnnotations", () => {
  it("removes //-prefixed keys at every depth, in arrays too, leaving the rest", () => {
    const doc = {
      "//": "top-level note",
      appspec: "0",
      dataTypes: [
        {
          id: "dt-post",
          "//cardinality": "why collection",
          fields: [{ name: "text", "//_source": "lexicon", required: true }],
        },
      ],
    };
    expect(stripAnnotations(doc)).toEqual({
      appspec: "0",
      dataTypes: [{ id: "dt-post", fields: [{ name: "text", required: true }] }],
    });
  });

  it("does not mutate its input", () => {
    const doc = { "//": "note", nested: { "//x": 1, keep: true } };
    const copy = JSON.parse(JSON.stringify(doc));
    stripAnnotations(doc);
    expect(doc).toEqual(copy);
  });

  it("clears every annotation from a committed fixture that carries them", () => {
    const stripped = stripAnnotations(loadFixture("05-bluesky-feed-viewer"));
    const hasAnnotation = (v: unknown): boolean => {
      if (Array.isArray(v)) return v.some(hasAnnotation);
      if (v !== null && typeof v === "object") {
        return Object.entries(v).some(([k, inner]) => k.startsWith("//") || hasAnnotation(inner));
      }
      return false;
    };
    expect(hasAnnotation(loadFixture("05-bluesky-feed-viewer"))).toBe(true);
    expect(hasAnnotation(stripped)).toBe(false);
    expect(stripped.app.name).toBe(loadFixture("05-bluesky-feed-viewer").app.name);
  });
});

describe("sortNodeArrays (the DQ-51/DQ-54/DQ-55 comparison rules)", () => {
  it("id-sorts the node arrays and id-reference arrays, keeping answers' capture order and consumed nested arrays", () => {
    const spec: AppSpec = {
      appspec: "0",
      app: { name: "X" },
      archetype: "do-led",
      answers: [
        { id: "a2", text: "second thought" },
        { id: "a1", text: "first thought" },
      ],
      requirements: [
        { id: "r2", type: "read", answerIds: ["a2", "a1"], description: "b", dataTypeIds: ["dt-b", "dt-a"] },
        { id: "r1", type: "show", answerIds: ["a1"], description: "a" },
      ],
      components: [
        {
          id: "c1",
          name: "one",
          componentType: "list",
          origin: "first-party",
          bindings: { requirementIds: ["r2", "r1"], dataTypeIds: ["dt-b", "dt-a"] },
        },
      ],
      views: [{ id: "v1", name: "main", componentIds: ["c9", "c1"] }],
    };
    const sorted = sortNodeArrays(spec);
    expect(sorted.requirements.map((r) => r.id)).toEqual(["r1", "r2"]);
    // Id-reference arrays are sets (DQ-55) — comparison pairs members by id.
    expect(sorted.requirements.find((r) => r.id === "r2")?.answerIds).toEqual(["a1", "a2"]);
    expect(sorted.requirements.find((r) => r.id === "r2")?.dataTypeIds).toEqual(["dt-a", "dt-b"]);
    expect(sorted.components[0]?.bindings.requirementIds).toEqual(["r1", "r2"]);
    expect(sorted.components[0]?.bindings.dataTypeIds).toEqual(["dt-a", "dt-b"]);
    // Capture order and the genuinely consumed nested orders are meaningful — untouched.
    expect(sorted.answers.map((a) => a.id)).toEqual(["a2", "a1"]);
    expect(sorted.views[0]?.componentIds).toEqual(["c9", "c1"]);
    // Absent collections stay absent (absent = empty).
    expect("dataTypes" in sorted).toBe(false);
  });
});

describe("replayFixture wiring", () => {
  it("loads the named fixture and enforces quiescence before emitting", () => {
    // An empty script leaves intake pending — the harness must refuse to emit.
    expect(() => replayFixture("01-grocery-list-single-user", [])).toThrow(
      /expected quiescence[\s\S]*asks T0:/,
    );
  });

  it("fails loudly on an unknown fixture name", () => {
    expect(() => loadFixture("99-no-such-app")).toThrow(/99-no-such-app/);
  });
});
