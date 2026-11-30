/**
 * Driver-layer tests (C4 step 4). The engine's fidelity is the replay suite's job;
 * here the subject is the driver contract itself: a new-app session reaches `emitted`
 * with no fixture behind it, every wall kind comes back as a structured outcome, a
 * rejected answer or event restores the session instead of corrupting it, and the
 * whole session round-trips through plain JSON mid-flight.
 *
 * The worked session is a minimal never-fixtured app — a reading log: one intent, one
 * do-data requirement, one new type with one field, one form component, one view.
 */

import { describe, expect, it } from "vitest";
import { DriverSession, type DriverState } from "./driver";

interface Step {
  expect: { templateId: string; target?: string };
  answer: unknown;
}

const READING_LOG: Step[] = [
  { expect: { templateId: "T0" }, answer: { fit: "core" } },
  {
    expect: { templateId: "T1" },
    answer: { archetype: "do-led", name: "Reading Log", description: "A single-user log of finished books." },
  },
  { expect: { templateId: "T2" }, answer: { id: "a1", text: "I want to record each book I finish" } },
  { expect: { templateId: "T3", target: "a1" }, answer: { substrate: "data", actor: "user" } },
  {
    expect: { templateId: "T3.5", target: "a1" },
    answer: { mode: "keep-as-one", requirements: [{ id: "r1", description: "record a finished book" }] },
  },
  { expect: { templateId: "T4", target: "r1" }, answer: { description: "record a finished book" } },
  { expect: { templateId: "T6", target: "r1" }, answer: { choice: "new" } },
  { expect: { templateId: "T7", target: "r1" }, answer: { several: true } },
  { expect: { templateId: "T8", target: "r1" }, answer: { id: "dt-book", name: "book" } },
  {
    expect: { templateId: "T9", target: "dt-book" },
    answer: { fieldName: "title", required: true, fieldType: "text" },
  },
  { expect: { templateId: "T17", target: "dt-book" }, answer: { kind: "manual" } },
  { expect: { templateId: "T9", target: "dt-book" }, answer: { done: true } },
  { expect: { templateId: "T6", target: "r1" }, answer: { choice: "nothing-else" } },
  { expect: { templateId: "T2" }, answer: { done: true } },
  {
    expect: { templateId: "T15", target: "r1" },
    answer: { groups: [{ componentId: "c1", name: "add-book form", requirementIds: ["r1"] }] },
  },
  {
    expect: { templateId: "T12", target: "c1" },
    answer: { realization: "componentType", componentType: "form" },
  },
  {
    expect: { templateId: "T20", target: "c1" },
    answer: { decision: "keep-default", viewId: "v1", viewName: "home" },
  },
];

/** Drive `steps` through the session, asserting the engine leads with each expected question. */
function drive(session: DriverSession, steps: readonly Step[]): void {
  for (const step of steps) {
    const q = session.question();
    expect(q, `expected ${step.expect.templateId}:${step.expect.target ?? ""}`).toBeDefined();
    expect({ templateId: q!.templateId, target: q!.target }).toEqual({
      templateId: step.expect.templateId,
      target: step.expect.target,
    });
    const result = session.answer(step.answer);
    expect(result).toEqual({ accepted: true });
  }
}

describe("headless driver — a new app with no fixture", () => {
  it("runs intent → emitted AppSpec, engine leading throughout", () => {
    const session = DriverSession.start();
    drive(session, READING_LOG);
    expect(session.question()).toBeUndefined();
    const outcome = session.finish();
    if (outcome.outcome !== "emitted") throw new Error(`expected emitted, got ${outcome.outcome}`);
    const spec = outcome.appspec;
    expect(spec.app.name).toBe("Reading Log");
    expect(spec.archetype).toBe("do-led");
    expect(spec.answers).toHaveLength(1);
    expect(spec.requirements).toHaveLength(1);
    expect(spec.dataTypes?.map((t) => t.id)).toEqual(["dt-book"]);
    expect(spec.dataTypes?.[0]?.cardinality).toBeDefined();
    expect(spec.components.map((c) => c.id)).toEqual(["c1"]);
    expect(spec.views).toEqual([{ id: "v1", name: "home", componentIds: ["c1"] }]);
    // Terminal: a closed session takes no further steps.
    expect(() => session.answer({})).toThrow(/closed/);
    // The transcript recorded every applied step.
    expect(session.state().transcript).toHaveLength(READING_LOG.length);
  });

  it("round-trips mid-session through plain JSON and finishes identically", () => {
    const half = READING_LOG.length >> 1;
    const first = DriverSession.start();
    drive(first, READING_LOG.slice(0, half));
    const wire = JSON.stringify(first.state());
    const resumed = DriverSession.load(JSON.parse(wire) as DriverState);
    drive(resumed, READING_LOG.slice(half));
    const outcome = resumed.finish();
    expect(outcome.outcome).toBe("emitted");
    expect(resumed.state().transcript).toHaveLength(READING_LOG.length);
  });
});

describe("headless driver — rejection restores the session", () => {
  it("a ruled-out answer is refused, state intact, and the corrected answer proceeds", () => {
    const session = DriverSession.start();
    const t15At = READING_LOG.findIndex((s) => s.expect.templateId === "T15");
    drive(session, READING_LOG.slice(0, t15At));
    expect(session.question()?.templateId).toBe("T15"); // dispatch first, so both snapshots hold the same floor
    const before = JSON.stringify(session.state().snapshot);
    // DQ-64: a group's dataTypeIds narrowing must be a subset of the requirement's types.
    const bad = session.answer({
      groups: [
        { componentId: "c1", name: "add-book form", requirementIds: ["r1"], dataTypeIds: ["dt-nope"] },
      ],
    });
    expect(bad.accepted).toBe(false);
    expect(JSON.stringify(session.state().snapshot)).toBe(before);
    const entries = session.state().transcript;
    expect(entries[entries.length - 1]?.kind).toBe("rejected");
    drive(session, READING_LOG.slice(t15At));
    expect(session.finish().outcome).toBe("emitted");
  });

  it("a bad event is refused the same way", () => {
    const session = DriverSession.start();
    const result = session.event({ event: "revisit-fields", dataTypeId: "dt-ghost" });
    expect(result.accepted).toBe(false);
    expect(session.question()?.templateId).toBe("T0");
  });
});

describe("headless driver — walls as structured outcomes", () => {
  it("no-legal-answer: declared against the question on the floor", () => {
    const session = DriverSession.start();
    drive(session, READING_LOG.slice(0, 2)); // T0, T1 — T2 is now on the floor
    const outcome = session.declareWall("the app's core action happens while no tab is open");
    if (outcome.outcome !== "wall") throw new Error("expected wall");
    expect(outcome.wall.kind).toBe("no-legal-answer");
    if (outcome.wall.kind !== "no-legal-answer") throw new Error("unreachable");
    expect(outcome.wall.question.templateId).toBe("T2");
    expect(() => session.answer({})).toThrow(/closed/);
    expect(session.state().status).toBe("wall");
  });

  it("no-question-applies: declared at quiescence", () => {
    const session = DriverSession.start();
    drive(session, READING_LOG);
    const outcome = session.declareWall("no event opens a door to express the remaining intent");
    if (outcome.outcome !== "wall") throw new Error("expected wall");
    expect(outcome.wall.kind).toBe("no-question-applies");
  });

  it("incomplete-document: quiescent but emission refuses, holes named", () => {
    const session = DriverSession.start();
    drive(session, READING_LOG);
    const state = session.state();
    delete state.snapshot.doc.dataTypes?.[0]?.cardinality; // a hole no pending question covers
    const doctored = DriverSession.load(state);
    const outcome = doctored.finish();
    if (outcome.outcome !== "wall") throw new Error("expected wall");
    expect(outcome.wall.kind).toBe("incomplete-document");
    if (outcome.wall.kind !== "incomplete-document") throw new Error("unreachable");
    expect(outcome.wall.holes).toContainEqual(
      expect.objectContaining({
        path: ["dataTypes", 0, "cardinality"],
        sentence: "This data type does not say yet whether you keep several of it or just one.",
      }),
    );
  });

  it("finish with questions pending is caller misuse, not a wall", () => {
    const session = DriverSession.start();
    expect(() => session.finish()).toThrow(/pending/);
  });
});

describe("headless driver — abandoning", () => {
  it("a builder walking away is a structured outcome", () => {
    const session = DriverSession.start();
    expect(session.question()?.templateId).toBe("T0");
    session.answer({ fit: "a-small-feature" });
    const outcome = session.abandon("the fit framing was honest: PDS data is a minor side feature");
    expect(outcome).toEqual({
      outcome: "abandoned",
      reason: "the fit framing was honest: PDS data is a minor side feature",
    });
    expect(session.state().status).toBe("abandoned");
  });
});
