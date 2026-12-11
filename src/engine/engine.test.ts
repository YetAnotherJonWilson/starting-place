/**
 * Milestone-2 tests: the engine shell driving the REAL catalog — the ask/answer loop,
 * ledger ownership, provenance tagging, queue sync (declared routes + trigger sweep +
 * stale removal), session save/load, and emission. Synthetic sessions only; fixture
 * replay is milestone 3's harness.
 *
 * The full-chain test asserts dispatch under all five ordering invariants — including
 * invariant 5, the data-modeling floor (DQ-50 addendum 2, ratified 2026-08-01; it resolved
 * finding 19, whose literal-order interleavings an earlier version of that test pinned).
 */

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { remove } from "./door";
import { Engine, type EngineSnapshot } from "./engine";
import { loadFixture, sortNodeArrays, stripAnnotations } from "./replay";
import type { WorkingAppSpec } from "../templates";

/** Dispatch the next question and assert which invocation it is. */
function expectAsk(engine: Engine, templateId: string, target?: string) {
  const q = engine.nextQuestion();
  expect(q, `expected ${templateId}:${target ?? ""} but the engine is quiescent`).toBeDefined();
  expect(`${q!.templateId}:${q!.target ?? ""}`).toBe(`${templateId}:${target ?? ""}`);
  return q!;
}

/** Intake through the first captured answer: T0 → T1 → T2(a1). */
function runIntake(): Engine {
  const engine = Engine.start();
  expectAsk(engine, "T0");
  engine.answer({});
  expectAsk(engine, "T1");
  engine.answer({ archetype: "do-led", name: "Groceries" });
  expectAsk(engine, "T2");
  engine.answer({ id: "a1", text: "I want to add and edit items" });
  return engine;
}

describe("intake (T0 → T1 → T2 → T3)", () => {
  it("asks T0 before T1 (invariant 1), and the ledger keeps T0 from re-pending", () => {
    const engine = Engine.start();
    expectAsk(engine, "T0");
    engine.answer({ fit: "core" });
    // T0's trigger still matches the document (no archetype yet) — only the ledger stops it.
    expect(engine.pending.map((i) => i.templateId)).toEqual(["T1"]);
    const t1 = expectAsk(engine, "T1");
    expect(t1.answerId).toBeUndefined(); // intake is chainless
    engine.answer({ archetype: "do-led", name: "Groceries", description: "a list app" });
    expect(engine.doc.archetype).toBe("do-led");
    expect(engine.doc.app).toEqual({ name: "Groceries", description: "a list app" });
  });

  it("T2 starts a chain: its follow-up T3 carries the new answer's provenance", () => {
    const engine = runIntake();
    expect(engine.doc.answers).toEqual([{ id: "a1", text: "I want to add and edit items" }]);
    const t3 = expectAsk(engine, "T3", "a1");
    expect(t3.answerId).toBe("a1");
  });

  it("a mid-chain new-line-of-thought is the round's intake continuation — no double T2 (DQ-61)", () => {
    const engine = runIntake();
    // The re-offer from a1's answer is already pending; the interrupt dedups into it.
    engine.newLineOfThought();
    expect(engine.pending.filter((i) => i.templateId === "T2")).toHaveLength(1);
    expectAsk(engine, "T3", "a1");
    engine.answer({ answerZero: true });
    // The one pending T2 dispatches at chain drain and captures the second intent.
    expectAsk(engine, "T2");
    engine.answer({ id: "a2", text: "also a settings page" });
    expectAsk(engine, "T3", "a2");
  });

  it("answer-zero drains to the re-offer; the exit reaches quiescence; the event re-opens T2", () => {
    const engine = runIntake();
    expectAsk(engine, "T3", "a1");
    engine.answer({ answerZero: true });
    // The DQ-61 chain-drain re-offer: intake is wizard-led, so the drained chain meets
    // "anything else?" — and only the "that's everything" exit reaches quiescence.
    expectAsk(engine, "T2");
    engine.answer({ done: true });
    expect(engine.doc.answers).toHaveLength(1); // the exit is ledger-only
    expect(engine.nextQuestion()).toBeUndefined(); // quiescent — the wall's engine face
    engine.newLineOfThought(); // the post-exit door
    expectAsk(engine, "T2");
    engine.answer({ id: "a2", text: "also a settings page" });
    const t3 = expectAsk(engine, "T3", "a2");
    expect(t3.answerId).toBe("a2");
  });
});

describe("a full chain: classify → break down → define → attach → model data", () => {
  /** Through T3.5's split into two do-data requirements. */
  function runToRequirements(): Engine {
    const engine = runIntake();
    expectAsk(engine, "T3", "a1");
    engine.answer({ substrate: "data", actor: "user" });
    expectAsk(engine, "T3.5", "a1");
    engine.answer({
      mode: "break-down",
      requirements: [
        { id: "r1", type: "do-data", description: "add an item" },
        { id: "r2", type: "do-data", description: "edit an item" },
      ],
    });
    return engine;
  }

  it("materializes both requirements and queues their chain in declared-then-catalog order", () => {
    const engine = runToRequirements();
    expect(engine.doc.requirements.map((r) => `${r.id}:${r.type}`)).toEqual(["r1:do-data", "r2:do-data"]);
    // The untagged DQ-61 re-offer sits first (queued at a1's T2 answer), then the
    // declared queues, then the sweep's remaining hits in catalog order. A break-down piece
    // is already worded, so it skips T4 and goes straight to T6 (ruled 2026-11-27, thirteenth).
    expect(engine.pending.map((i) => `${i.templateId}:${i.target}`)).toEqual([
      "T2:undefined", "T6:r1", "T6:r2", "T15:r1", "T15:r2",
    ]);
    for (const item of engine.pending.filter((i) => i.templateId !== "T2")) {
      expect(item.answerId).toBe("a1");
    }
  });

  it("runs the chain under the ratified invariants — the data-modeling floor holds until the type is done", () => {
    const engine = runToRequirements();
    expectAsk(engine, "T6", "r1");
    engine.answer({ choice: "new" }); // opens the data-modeling draft for r1
    // Invariant 5: r2's older T6 seat and both T15 seats defer — the draft holds the floor.
    expectAsk(engine, "T7", "r1");
    engine.answer({ several: true });
    expectAsk(engine, "T8", "r1");
    engine.answer({ id: "dt-item", name: "grocery-item" });
    expect(engine.doc.dataTypes).toEqual([
      { id: "dt-item", name: "grocery-item", cardinality: "collection", source: "new", fields: [{ name: "createdAt", type: "created", required: true }] },
    ]);
    expect(engine.doc.requirements.find((r) => r.id === "r1")?.dataTypeIds).toEqual(["dt-item"]);
    // The type's own work is all family: fields, then topology inside the loop (the
    // family's interior keeps queued order), origin's one-tap manual default, loop done.
    expectAsk(engine, "T9", "dt-item");
    engine.answer({ fieldName: "name", required: true, fieldType: "text" });
    expectAsk(engine, "T17", "dt-item");
    engine.answer({ kind: "manual" });
    expectAsk(engine, "T9", "dt-item");
    engine.answer({ done: true });
    // The family drained — the floor lifts and the sibling's attachment resumes.
    expectAsk(engine, "T6", "r2");
    engine.answer({ choice: "existing", dataTypeId: "dt-item" });
    // The DQ-64 attach loop: each attach re-queued its requirement's re-offer (r1's rode
    // out the family under invariant 5, and its seat is older than r2's); the declines
    // end both loops, ledger-only.
    expectAsk(engine, "T6", "r1");
    engine.answer({ choice: "nothing-else" });
    expectAsk(engine, "T6", "r2");
    engine.answer({ choice: "nothing-else" });
    // The chain is drained: the DQ-61 re-offer dispatches ahead of grouping (invariant 6).
    expectAsk(engine, "T2");
    engine.answer({ done: true });
    expectAsk(engine, "T15", "r1");
    engine.answer({ groups: [{ componentId: "c1", name: "item editor", requirementIds: ["r1", "r2"] }] });
    // The grouping bound r2 → the pending T15:r2 item is stale and swept away, and the
    // formed component carries the requirements' copied data edge.
    expect(engine.doc.components[0]?.bindings).toEqual({
      requirementIds: ["r1", "r2"],
      dataTypeIds: ["dt-item"],
    });
    expect(engine.pending.map((i) => `${i.templateId}:${i.target}`)).toEqual(["T12:c1"]);
    expectAsk(engine, "T12", "c1");
  });

  it("save/load round-trips mid-chain and the restored engine continues identically", () => {
    const engine = runToRequirements();
    expectAsk(engine, "T6", "r1");
    const snapshot = engine.save();
    const restored = Engine.load(snapshot);
    expect(restored.save()).toEqual(snapshot); // stable through a round-trip
    expect(restored.nextQuestion()).toEqual(engine.nextQuestion()); // same outstanding question
    engine.answer({ choice: "new" });
    restored.answer({ choice: "new" });
    expect(restored.nextQuestion()).toEqual(engine.nextQuestion());
    expect(restored.doc).toEqual(engine.doc);
  });
});

describe("the T9 field loop (self-queue + sub-flow returns)", () => {
  const loopSnapshot: EngineSnapshot = {
    doc: {
      appspec: "0",
      app: { name: "Groceries" },
      archetype: "do-led",
      answers: [{ id: "a1", text: "track items" }],
      requirements: [
        { id: "r1", type: "do-data", answerIds: ["a1"], description: "add an item", dataTypeIds: ["dt-item"] },
      ],
      dataTypes: [
        { id: "dt-item", name: "grocery-item", cardinality: "collection", source: "new", fields: [] },
      ],
      components: [
        { id: "c1", name: "item form", bindings: { requirementIds: ["r1"], dataTypeIds: ["dt-item"] }, componentType: "form" },
      ],
      views: [{ id: "v1", name: "main", componentIds: ["c1"] }],
    },
    session: {
      pendingClassifications: [],
      answerZero: [],
      skippedData: [],
      asked: ["T4:r1", "T17:dt-item"],
      generationRequested: false,
    },
    worklist: { items: [{ templateId: "T9", target: "dt-item", answerId: "a1", seq: 0 }], seqCounter: 1, chain: "a1" },
  };

  it("loops via the self-queue, routes file-media through T9-media, and ends on done", () => {
    const engine = Engine.load(loopSnapshot);
    expectAsk(engine, "T9", "dt-item");
    engine.answer({ fieldName: "name", required: true, fieldType: "text" });
    // The trigger covers only the zero-fields state — the loop continues by explicit route.
    expectAsk(engine, "T9", "dt-item");
    engine.answer({ fieldName: "photo", required: false, fieldType: "file-media" });
    expectAsk(engine, "T9-media", "photo");
    engine.answer({ storage: "external-link" });
    // T9-media's route back to the loop uses the pendingField captured before its mutate
    // cleared it.
    const resumed = expectAsk(engine, "T9", "dt-item");
    expect(resumed.answerId).toBe("a1"); // still the same chain, three routes deep
    engine.answer({ done: true });
    expect(engine.nextQuestion()).toBeUndefined();
    expect(engine.doc.dataTypes?.[0]?.fields).toEqual([
      { name: "name", type: "text", required: true },
      { name: "photo", type: "text", required: false },
    ]);
  });

  it("revisitFields re-opens a finished type's loop past the ledger (DQ-52), append-only", () => {
    const engine = Engine.load(loopSnapshot);
    expectAsk(engine, "T9", "dt-item");
    engine.answer({ fieldName: "name", required: true, fieldType: "text" });
    expectAsk(engine, "T9", "dt-item");
    engine.answer({ done: true });
    expect(engine.nextQuestion()).toBeUndefined(); // drained — T9:dt-item is ledgered
    engine.revisitFields("dt-item");
    expectAsk(engine, "T9", "dt-item"); // the event bypasses the ledger by design
    engine.answer({ fieldName: "note", required: false, fieldType: "text" });
    expectAsk(engine, "T9", "dt-item"); // the self-queue loop resumes as normal
    engine.answer({ done: true });
    expect(engine.nextQuestion()).toBeUndefined();
    expect(engine.doc.dataTypes?.[0]?.fields.map((f) => f.name)).toEqual(["name", "note"]);
    // A driver typo fails loudly, not as a silent no-op question.
    expect(() => engine.revisitFields("dt-nope")).toThrow(/no data type dt-nope/);
  });
});

describe("queued-only routing: T6's whose-records follow-up → T16", () => {
  const readSnapshot: EngineSnapshot = {
    doc: {
      appspec: "0",
      app: { name: "Reviews" },
      archetype: "know-led",
      answers: [{ id: "a1", text: "see all reviews" }],
      requirements: [{ id: "r1", type: "read", answerIds: ["a1"], description: "see all reviews" }],
      dataTypes: [
        {
          id: "dt-review", name: "review", cardinality: "collection", source: "new",
          fields: [{ name: "rating", type: "number", required: true }],
        },
      ],
      components: [],
      views: [],
    },
    session: {
      pendingClassifications: [],
      answerZero: [],
      skippedData: [],
      asked: ["T5:r1", "T17:dt-review"],
      generationRequested: false,
    },
    worklist: { items: [{ templateId: "T6", target: "r1", answerId: "a1", seq: 0 }], seqCounter: 1, chain: "a1" },
  };

  it("materializes T16 for the attached requirement, surviving sweeps until dispatched", () => {
    const engine = Engine.load(readSnapshot);
    expectAsk(engine, "T6", "r1");
    engine.answer({ choice: "existing", dataTypeId: "dt-review" });
    // The DQ-64 attach loop: the attach re-offered T6; the decline carries the read-serving
    // follow-up (asked once per read, at the loop's end).
    expectAsk(engine, "T6", "r1");
    engine.answer({ choice: "nothing-else", readFrom: "network" });
    // Declared order: T15 (the sweep's hit for the now-attached requirement), then T16 by
    // explicit route — the sweep can never discover a queued-only template.
    expect(engine.pending.map((i) => `${i.templateId}:${i.target}`)).toEqual(["T15:r1", "T16:r1"]);
    expect(engine.pending.map((i) => i.answerId)).toEqual(["a1", "a1"]);
    expectAsk(engine, "T15", "r1");
    engine.answer({ groups: [{ componentId: "c-list", name: "reviews list", requirementIds: ["r1"] }] });
    // T16 is routing-justified — the stale sweep must not remove it.
    const t16 = expectAsk(engine, "T16", "r1");
    expect(t16.answerId).toBe("a1");
    engine.answer({
      readId: "m1", name: "getAllReviews",
      description: "every review, gathered across repos",
      returns: { dataTypeId: "dt-review", list: true },
      answeredBy: { contract: "declared" },
    });
    expect(engine.doc.reads?.map((m) => m.id)).toEqual(["m1"]);
    expect(engine.doc.reads?.[0]?.description).toBe("every review, gathered across repos");
    // Both edges (DQ-60 2b): the requirement's own readIds AND the formed component's
    // bindings, in one mutation — no ordering can lose a side.
    expect(engine.doc.requirements[0]?.readIds).toEqual(["m1"]);
    expect(engine.doc.components[0]?.bindings.readIds).toEqual(["m1"]);
    expect(engine.doc.components[0]?.bindings.dataTypeIds).toEqual(["dt-review"]);
  });

  // OQ9(b) lean (2026-08-29): the scope's `scope in:` choices sort under two headers — a sort,
  // never a filter — so the builder can tell a list each person keeps (Follow) from a pool
  // everyone contributes to (the read's own type), while every entry stays offered.
  it("sorts the scope choices under 'your own' and 'shared' headers without dropping any (OQ9(b) lean)", () => {
    const withFollow: EngineSnapshot = JSON.parse(JSON.stringify(readSnapshot)) as EngineSnapshot;
    withFollow.doc.dataTypes!.push({
      id: "dt-follow", name: "Follow", cardinality: "collection", source: "new",
      fields: [{ name: "person", type: "text", required: true }],
    });
    withFollow.session.asked.push("T17:dt-follow");
    const engine = Engine.load(withFollow);
    expectAsk(engine, "T6", "r1");
    engine.answer({ choice: "existing", dataTypeId: "dt-review" });
    expectAsk(engine, "T6", "r1");
    engine.answer({ choice: "nothing-else", readFrom: "network" });
    expectAsk(engine, "T15", "r1");
    engine.answer({ groups: [{ componentId: "c-list", name: "reviews list", requirementIds: ["r1"] }] });
    const q = expectAsk(engine, "T16", "r1");
    // Typed inputs (2026-09-04): the ruling's groups precede the scope's two, so the scope
    // headers are found by label rather than by index — their relative order holds.
    const labels = (q.groups ?? []).map((g) => g.label);
    const yoursAt = labels.findIndex((l) => l.startsWith("Your own collections"));
    const sharedAt = labels.findIndex((l) => l.startsWith("Shared collections"));
    expect(yoursAt).toBeGreaterThanOrEqual(0);
    expect(sharedAt).toBe(yoursAt + 1);
    // Follow: no appview method returns it — a list each person keeps for themself.
    // TRIAL (DQ-68 option 1): each collection also offers "the records themselves" first.
    expect(q.groups![yoursAt]!.choices).toEqual(["scope in: dt-follow (the records themselves)", "scope in: dt-follow.person"]);
    // Review: the type the read being authored is about — communal before its method exists.
    expect(q.groups![sharedAt]!.choices.length).toBeGreaterThan(0);
    expect(q.groups![sharedAt]!.choices.every((c) => c.startsWith("scope in: dt-review"))).toBe(true);
    // A sort, never a filter: every grouped entry is still in the flat choice list.
    for (const g of q.groups!) for (const c of g.choices) expect(q.choices!.map((x) => x.label)).toContain(c);
  });

  it("sorts a type under 'shared' as soon as its aggregated read's method question is pending (OQ9(b) lean)", () => {
    const two: EngineSnapshot = JSON.parse(JSON.stringify(readSnapshot)) as EngineSnapshot;
    two.doc.requirements.push({ id: "r2", type: "read", answerIds: ["a1"], description: "see all songs" });
    two.doc.dataTypes!.push(
      { id: "dt-song", name: "Song", cardinality: "collection", source: "new", fields: [{ name: "title", type: "text", required: true }] },
      { id: "dt-follow", name: "Follow", cardinality: "collection", source: "new", fields: [{ name: "person", type: "text", required: true }] },
    );
    two.session.asked.push("T5:r2", "T17:dt-song", "T17:dt-follow");
    two.worklist.items.push({ templateId: "T6", target: "r2", answerId: "a1", seq: 1 });
    two.worklist.seqCounter = 2;
    const typeOf: Record<string, string> = { r1: "dt-review", r2: "dt-song" };
    const engine = Engine.load(two);
    // Attach both reads as aggregated (the engine picks the order), stopping at the first
    // method question while the other read's method question is still queued.
    let q = engine.nextQuestion();
    const attached = new Set<string>();
    while (q !== undefined && q.templateId !== "T16") {
      if (q.templateId === "T6") {
        if (attached.has(q.target!)) engine.answer({ choice: "nothing-else", readFrom: "network" });
        else { attached.add(q.target!); engine.answer({ choice: "existing", dataTypeId: typeOf[q.target!] }); }
      } else if (q.templateId === "T15") {
        engine.answer({ groups: [{ componentId: "c-all", name: "lists", requirementIds: ["r1", "r2"] }] });
      } else throw new Error(`unexpected ${q.templateId}:${q.target}`);
      q = engine.nextQuestion();
    }
    expect(q?.templateId).toBe("T16");
    const other = q!.target === "r1" ? "r2" : "r1";
    expect(engine.pending.some((i) => i.templateId === "T16" && i.target === other)).toBe(true);
    // The other read's type has no method yet and is not this read's type, but its method
    // question is pending (the builder said "aggregated") — communal, not a list the caller keeps.
    const shared = q!.groups!.find((g) => g.label.startsWith("Shared collections"))!;
    expect(shared.choices).toContain(`scope in: ${typeOf[other]}.${other === "r2" ? "title" : "rating"}`);
    expect(shared.choices).toContain(`scope in: ${typeOf[q!.target!]}.${q!.target === "r2" ? "title" : "rating"}`);
    expect(q!.groups!.find((g) => g.label.startsWith("Your own collections"))!.choices).toEqual(["scope in: dt-follow (the records themselves)", "scope in: dt-follow.person"]);
  });

  // TRIAL (DQ-67 option 1): the caller-relative scope slot on an appview aggregation.
  it("writes an appview method's caller-relative scope and refuses the ill-formed ones (DQ-67 option 1, trial)", () => {
    const withFollow: EngineSnapshot = JSON.parse(JSON.stringify(readSnapshot)) as EngineSnapshot;
    withFollow.doc.dataTypes!.push({
      id: "dt-follow", name: "Follow", cardinality: "collection", source: "new",
      fields: [{ name: "person", type: "text", required: true }],
    });
    withFollow.session.asked.push("T17:dt-follow"); // origin already answered — keep the floor on T6
    const drive = (payload: unknown) => {
      const engine = Engine.load(withFollow);
      expectAsk(engine, "T6", "r1");
      engine.answer({ choice: "existing", dataTypeId: "dt-review" });
      expectAsk(engine, "T6", "r1");
      engine.answer({ choice: "nothing-else", readFrom: "network" });
      expectAsk(engine, "T15", "r1");
      engine.answer({ groups: [{ componentId: "c-list", name: "reviews list", requirementIds: ["r1"] }] });
      expectAsk(engine, "T16", "r1");
      engine.answer(payload);
      return engine;
    };
    const base = {
      readId: "m1", name: "getReviewsFromFollows",
      returns: { dataTypeId: "dt-review", list: true },
      answeredBy: { contract: "declared" },
    };
    const scope = { by: "author", in: { dataTypeId: "dt-follow", field: "person" } };
    const engine = drive({ ...base, scope });
    expect(engine.doc.reads?.[0]?.scope).toEqual(scope);
    // The scope is static — no parameterizes edge, no T11 queued for it.
    expect(engine.pending.map((i) => i.templateId)).not.toContain("T11");
    // A scope on a derivation is refused (the slot rides network aggregations, as derivesFrom rides derived).
    expect(() => drive({ ...base, derived: true, scope })).toThrow(/network aggregation's slot/);
    // An unmodeled caller collection is refused (the DQ-60 no-forward-reference mirror).
    expect(() => drive({ ...base, scope: { by: "author", in: { dataTypeId: "dt-block", field: "person" } } })).toThrow(/no data type dt-block/);
    // A field the collection does not carry is refused.
    expect(() => drive({ ...base, scope: { by: "author", in: { dataTypeId: "dt-follow", field: "did" } } })).toThrow(/no field did/);
    // A by-field the returned type does not carry is refused.
    expect(() => drive({ ...base, scope: { by: { field: "venue" }, in: { dataTypeId: "dt-follow", field: "person" } } })).toThrow(/has no field venue/);
  });

  // TRIAL (DQ-68 option 1): `in` may name a caller-owned collection with NO field — "the records
  // themselves" — a match by record identity; the by-side must then be a reference into that type.
  it("accepts a scope over the caller's records themselves and refuses the mistyped ones (DQ-68 option 1, trial)", () => {
    const withPlace: EngineSnapshot = JSON.parse(JSON.stringify(readSnapshot)) as EngineSnapshot;
    withPlace.doc.dataTypes![0]!.fields.push({ name: "place", type: "reference", required: true, refTarget: "dt-place" });
    withPlace.doc.dataTypes!.push(
      { id: "dt-place", name: "Place", cardinality: "collection", source: "new", fields: [{ name: "title", type: "text", required: true }] },
      { id: "dt-follow", name: "Follow", cardinality: "collection", source: "new", fields: [{ name: "person", type: "text", required: true }] },
    );
    withPlace.session.asked.push("T17:dt-place", "T17:dt-follow");
    const drive = (payload: unknown) => {
      const engine = Engine.load(withPlace);
      expectAsk(engine, "T6", "r1");
      engine.answer({ choice: "existing", dataTypeId: "dt-review" });
      expectAsk(engine, "T6", "r1");
      engine.answer({ choice: "nothing-else", readFrom: "network" });
      expectAsk(engine, "T15", "r1");
      engine.answer({ groups: [{ componentId: "c-list", name: "reviews list", requirementIds: ["r1"] }] });
      const q = expectAsk(engine, "T16", "r1");
      // The identity entry is offered per caller-owned collection, grouped like the field entries.
      expect(q.choices!.map((x) => x.label)).toContain("scope in: dt-place (the records themselves)");
      expect(q.groups!.find((g) => g.label.startsWith("Your own collections"))!.choices).toContain("scope in: dt-follow (the records themselves)");
      engine.answer(payload);
      return engine;
    };
    const base = {
      readId: "m1", name: "getReviewsOfMyPlaces",
      returns: { dataTypeId: "dt-review", list: true },
      answeredBy: { contract: "declared" },
    };
    // #24's shape: keep reviews whose `place` reference points at one of MY Place records.
    const scope = { by: { field: "place" }, in: { dataTypeId: "dt-place" } };
    const engine = drive({ ...base, scope });
    expect(engine.doc.reads?.[0]?.scope).toEqual(scope);
    expect(engine.pending.map((i) => i.templateId)).not.toContain("T11");
    // An author is a DID, never one of the caller's records.
    expect(() => drive({ ...base, scope: { by: "author", in: { dataTypeId: "dt-place" } } })).toThrow(/an author \(a DID\) can never be/);
    // A non-reference by-field cannot match records by identity.
    expect(() => drive({ ...base, scope: { by: { field: "rating" }, in: { dataTypeId: "dt-place" } } })).toThrow(/must be a reference field/);
    // A reference into a DIFFERENT type is refused (the DQ-60-style typing rule).
    expect(() => drive({ ...base, scope: { by: { field: "place" }, in: { dataTypeId: "dt-follow" } } })).toThrow(/must reference that type/);
    // The field form is unchanged: a named in.field still has to exist.
    expect(() => drive({ ...base, scope: { by: { field: "place" }, in: { dataTypeId: "dt-place", field: "uri" } } })).toThrow(/no field uri/);
  });

  it("revisitRead adds an input the read lacks and never overwrites a declared one (DQ-60, the DQ-52 mirror; per named input since 2026-09-04)", () => {
    const engine = Engine.load(readSnapshot);
    expectAsk(engine, "T6", "r1");
    engine.answer({ choice: "existing", dataTypeId: "dt-review" });
    expectAsk(engine, "T6", "r1"); // the DQ-64 re-offer
    engine.answer({ choice: "nothing-else", readFrom: "network" });
    expectAsk(engine, "T15", "r1");
    engine.answer({ groups: [{ componentId: "c-list", name: "reviews list", requirementIds: ["r1"] }] });
    expectAsk(engine, "T16", "r1");
    // Authored honestly WITHOUT input — its parameter's type does not exist yet.
    engine.answer({ readId: "m1", name: "getAllReviews", answeredBy: { contract: "declared" } });
    engine.revisitRead("m1");
    // The event's enqueue takes no cuts: the realization question already queued leads.
    expectAsk(engine, "T12", "c-list");
    engine.answer({ realization: "componentType", componentType: "card" });
    expectAsk(engine, "T16", "m1"); // the event targets the METHOD, bypassing the r1 ledger entry
    engine.answer({ arm: "fill", inputs: [{ name: "review", type: { dataTypeId: "dt-review" } }] });
    expect(engine.doc.reads?.[0]?.inputs).toEqual([{ name: "review", type: { dataTypeId: "dt-review" } }]);
    expectAsk(engine, "T20", "c-list"); // the chain resumes where it left off
    engine.answer({ decision: "split", views: [] });
    // Fill-empty-only, per named input (typed inputs, 2026-09-04): a second fill against a
    // declared input is refused by name, never a silent no-op; the document is untouched.
    engine.revisitRead("m1");
    expectAsk(engine, "T16", "m1");
    expect(() => engine.answer({ arm: "fill", inputs: [{ name: "review", type: { dataTypeId: "dt-other" } }] })).toThrow(/already declares an input review/);
    expect(engine.doc.reads?.[0]?.inputs).toEqual([{ name: "review", type: { dataTypeId: "dt-review" } }]);
    // The old single-slot key is refused by name, so a stale driver learns the new shape.
    expect(() => engine.answer({ arm: "fill", input: { dataTypeId: "dt-review" } })).toThrow(/old single `input` slot is gone/);
    // A driver typo fails loudly, not as a silent no-op question.
    expect(() => engine.revisitRead("m-nope")).toThrow(/no read m-nope/);
  });

  it("binds an existing read edge-only via the bind-existing arm (DQ-60 1a)", () => {
    const twoReads: EngineSnapshot = {
      ...readSnapshot,
      doc: {
        ...readSnapshot.doc,
        requirements: [
          ...readSnapshot.doc.requirements,
          { id: "r2", type: "read", answerIds: ["a1"], description: "search results" },
        ],
      },
      session: { ...readSnapshot.session, asked: [...readSnapshot.session.asked, "T5:r2"] },
      worklist: {
        items: [
          { templateId: "T6", target: "r1", answerId: "a1", seq: 0 },
          { templateId: "T6", target: "r2", answerId: "a1", seq: 1 },
        ],
        seqCounter: 2,
        chain: "a1",
      },
    };
    const engine = Engine.load(twoReads);
    expectAsk(engine, "T6", "r1");
    engine.answer({ choice: "existing", dataTypeId: "dt-review" });
    expectAsk(engine, "T6", "r2"); // invariant 4: the sibling T6 defers T15
    engine.answer({ choice: "existing", dataTypeId: "dt-review" });
    // The DQ-64 declines, in re-offer seat order; each carries its read's serving answer.
    expectAsk(engine, "T6", "r1");
    engine.answer({ choice: "nothing-else", readFrom: "network" });
    expectAsk(engine, "T6", "r2");
    engine.answer({ choice: "nothing-else", readFrom: "network" });
    expectAsk(engine, "T15", "r1");
    engine.answer({
      groups: [
        { componentId: "c-list", name: "reviews list", requirementIds: ["r1"] },
        { componentId: "c-results", name: "search results", requirementIds: ["r2"] },
      ],
    });
    expectAsk(engine, "T16", "r1");
    engine.answer({ readId: "m1", name: "getAllReviews", answeredBy: { contract: "declared" } });
    // The second read is served by the SAME aggregation (#6's r3/r6): the arm writes the
    // edges — both sides, per 2b — and never a node.
    expectAsk(engine, "T16", "r2");
    engine.answer({ arm: "existing", readId: "m1" });
    expect(engine.doc.reads?.length).toBe(1);
    expect(engine.doc.requirements[1]?.readIds).toEqual(["m1"]);
    expect(engine.doc.components[1]?.bindings.readIds).toEqual(["m1"]);
  });
});

describe("the T19 gate (global provenance; routes bypass the ledger)", () => {
  const gateSnapshot: EngineSnapshot = {
    doc: {
      appspec: "0",
      app: { name: "Portfolio" },
      archetype: "know-led",
      answers: [{ id: "a1", text: "about me, and credits" }],
      requirements: [
        { id: "r1", type: "show", answerIds: ["a1"], description: "about me" },
        { id: "r2", type: "show", answerIds: ["a1"], description: "see credits" },
      ],
      components: [{ id: "c1", name: "about", bindings: { requirementIds: ["r1"] }, componentType: "card" }],
      views: [{ id: "v1", name: "Home", componentIds: ["c1"] }],
    },
    session: {
      pendingClassifications: [],
      answerZero: [],
      skippedData: [],
      // T15:r2 was asked and declined earlier — the ledger scenario T19's routes must beat.
      asked: ["T5:r1", "T5:r2", "T15:r2"],
      generationRequested: false,
    },
    worklist: { items: [], seqCounter: 0 },
  };

  it("arms on request, queues gate items untagged, and 'build it' re-queues past the ledger", () => {
    const engine = Engine.load(gateSnapshot);
    expect(engine.nextQuestion()).toBeUndefined(); // the ledger holds T15:r2 back
    engine.requestGeneration();
    expect(engine.pending.map((i) => `${i.templateId}:${i.target}`)).toEqual(["T19:r2"]);
    const gate = expectAsk(engine, "T19", "r2");
    expect(gate.answerId).toBeUndefined(); // gates belong to no chain
    expect(gate.note).toBe("unbound requirement");
    engine.answer({ subject: "requirement", action: "build" });
    // The explicit route bypasses the asked ledger — an elicited routing answer always asks.
    expect(engine.pending.map((i) => `${i.templateId}:${i.target}`)).toEqual(["T15:r2"]);
    expect(engine.pending[0]?.answerId).toBeUndefined();
  });

  it("'already covered' marks the requirement implicit and clears the gate", () => {
    const engine = Engine.load(gateSnapshot);
    engine.requestGeneration();
    expectAsk(engine, "T19", "r2");
    engine.answer({ subject: "requirement", action: "already-covered" });
    expect(engine.doc.requirements.find((r) => r.id === "r2")?.realization).toBe("implicit");
    expect(engine.nextQuestion()).toBeUndefined();
    expect(engine.emit().requirements.find((r) => r.id === "r2")?.realization).toBe("implicit");
  });
});

describe("emission", () => {
  it("reproduces committed fixture #11 from its own document (absent = empty holds)", () => {
    const fixture = JSON.parse(
      readFileSync(join(__dirname, "../../fixtures/11-personal-site.appspec.json"), "utf8"),
    );
    const engine = Engine.load({
      doc: fixture,
      session: { pendingClassifications: [], answerZero: [], skippedData: [], asked: [], generationRequested: false },
      worklist: { items: [], seqCounter: 0 },
    });
    const emitted = engine.emit();
    expect(emitted).toEqual(fixture);
    expect("dataTypes" in emitted).toBe(false); // dataless doc: the key stays absent
  });

  it("refuses an incomplete document, naming the holes", () => {
    let thrown: unknown;
    try {
      Engine.start().emit();
    } catch (e) {
      thrown = e;
    }
    expect(thrown).toBeDefined();
    const problems = (thrown as { problems: { path: (string | number)[]; sentence: string }[] }).problems;
    const app = problems.findIndex((p) => p.path.join("/") === "app" && p.sentence === "The app has no name yet.");
    const archetype = problems.findIndex((p) => p.path.join("/") === "archetype" && p.sentence === "The app has no kind yet.");
    expect(app).toBeGreaterThanOrEqual(0);
    expect(archetype).toBeGreaterThan(app);
  });
});

describe("the combine-components event (DQ-57)", () => {
  /**
   * Fixture #21's phase-1 end state, derived from the committed fixture itself: the two
   * child components placed on the one view, the group not yet minted. The asked ledger
   * carries the run's no-trace outcomes (T4/T5 confirms, T11's "nothing" on the list).
   */
  function phase1Engine(): Engine {
    const fixture = stripAnnotations(loadFixture("21-feed-viewer-component-merge"));
    return Engine.load({
      doc: {
        ...fixture,
        components: fixture.components.filter((c) => c.id !== "c-feed-viewer"),
        views: [{ id: "v-feed", name: "feed viewer", componentIds: ["c-handle-picker", "c-feed"] }],
      },
      session: {
        pendingClassifications: [],
        answerZero: [],
        skippedData: [],
        asked: ["T4:r1", "T5:r2", "T11:c-feed"],
        generationRequested: false,
      },
      worklist: { items: [], seqCounter: 0 },
    });
  }

  it("reconstructs committed fixture #21: composition, never fusion", () => {
    const engine = phase1Engine();
    expect(engine.nextQuestion()).toBeUndefined(); // phase 1 is drained before the event
    // Pointed at in REVERSE order — the children slot keeps their prior VIEW order.
    const groupId = engine.combineComponents("c-feed", "c-handle-picker", "feed viewer", "c-feed-viewer");
    expect(groupId).toBe("c-feed-viewer"); // the given id, as replay #21 hands it in
    // The group takes the earlier child's view position; both children leave the list.
    expect(engine.doc.views).toEqual([{ id: "v-feed", name: "feed viewer", componentIds: ["c-feed-viewer"] }]);
    const group = engine.doc.components.find((c) => c.id === "c-feed-viewer");
    expect(group).toEqual({
      id: "c-feed-viewer",
      name: "feed viewer",
      bindings: { slots: { children: { componentIds: ["c-handle-picker", "c-feed"] } } },
      componentType: "group",
      origin: "first-party",
    }); // binds NO requirement — a pure display grouping has no behavior to trace
    // Children stay first-class: realizations, bindings, traces, and the internal
    // parameterizes edge all survive untouched; nothing re-fires (no T12 re-ask).
    const picker = engine.doc.components.find((c) => c.id === "c-handle-picker");
    expect(picker?.componentType).toBe("open");
    expect(picker?.parameterizes).toBe("c-feed");
    expect(engine.doc.components.find((c) => c.id === "c-feed")?.componentType).toBe("list");
    expect(engine.doc.answers).toHaveLength(2); // not answer-borne
    expect(engine.nextQuestion()).toBeUndefined();
    // Slot placement counts as placed at T19's gate (the DQ-48/49 clause extended).
    engine.requestGeneration();
    expect(engine.nextQuestion()).toBeUndefined();
    expect(sortNodeArrays(engine.emit())).toEqual(
      sortNodeArrays(stripAnnotations(loadFixture("21-feed-viewer-component-merge"))),
    );
  });

  it("numbers the group's id, not made from the name, when the name matches a component's id", () => {
    const engine = phase1Engine();
    expect(engine.combineComponents("c-handle-picker", "c-feed", "feed")).toBe("c1");
  });

  it("refuses self-combining, unknown ids, and components not placed on a view", () => {
    const engine = phase1Engine();
    expect(() => engine.combineComponents("c-feed", "c-feed")).toThrow(/with itself/);
    expect(() => engine.combineComponents("c-feed", "c-nope")).toThrow(/no component c-nope/);
    const groupId = engine.combineComponents("c-handle-picker", "c-feed", "feed viewer");
    // A slotted child has no view position — the event points at placed components only.
    expect(() => engine.combineComponents("c-feed", groupId)).toThrow(/not placed on a view/);
  });
});

describe("the T15 join arm (DQ-53)", () => {
  /**
   * a1 builds a read over a new type — grouped (c1), realized (list), placed (v1) — then
   * a2's do-data requirement JOINS c1 instead of forming its own component.
   */
  function runToJoin(): Engine {
    const engine = Engine.start();
    expectAsk(engine, "T0");
    engine.answer({ fit: "core" });
    expectAsk(engine, "T1");
    engine.answer({ archetype: "do-led", name: "Groceries" });
    expectAsk(engine, "T2");
    engine.answer({ id: "a1", text: "I see my items" });
    expectAsk(engine, "T3", "a1");
    engine.answer({ substrate: "data", actor: "app" });
    expectAsk(engine, "T3.5", "a1");
    engine.answer({ mode: "keep-as-one", requirements: [{ id: "r1", description: "see my items" }] });
    expectAsk(engine, "T5", "r1");
    engine.answer({ description: "see my items" });
    expectAsk(engine, "T6", "r1");
    engine.answer({ choice: "new" });
    expectAsk(engine, "T7", "r1");
    engine.answer({ several: true });
    expectAsk(engine, "T8", "r1");
    engine.answer({ id: "dt-item", name: "item" });
    expectAsk(engine, "T9", "dt-item");
    engine.answer({ fieldName: "name", required: true, fieldType: "text" });
    expectAsk(engine, "T17", "dt-item");
    engine.answer({ kind: "manual" });
    expectAsk(engine, "T9", "dt-item");
    engine.answer({ done: true });
    expectAsk(engine, "T6", "r1"); // the DQ-64 re-offer, riding out the family
    engine.answer({ choice: "nothing-else", readFrom: "self" });
    expectAsk(engine, "T2"); // the DQ-61 re-offer at chain drain
    engine.answer({ done: true });
    expectAsk(engine, "T15", "r1");
    engine.answer({ groups: [{ componentId: "c1", name: "items", requirementIds: ["r1"] }] });
    expectAsk(engine, "T12", "c1");
    engine.answer({ realization: "componentType", componentType: "list" });
    expectAsk(engine, "T11", "c1");
    engine.answer({ species: "drill-down", open: false });
    expectAsk(engine, "T20", "c1");
    engine.answer({ decision: "keep-default", viewId: "v1", viewName: "main" });
    expect(engine.nextQuestion()).toBeUndefined();
    // a2 — the lifecycle wish, landing on the existing component.
    engine.newLineOfThought();
    expectAsk(engine, "T2");
    engine.answer({ id: "a2", text: "check items off" });
    expectAsk(engine, "T3", "a2");
    engine.answer({ substrate: "data", actor: "user" });
    expectAsk(engine, "T3.5", "a2");
    engine.answer({ mode: "keep-as-one", requirements: [{ id: "r2", description: "check off an item" }] });
    expectAsk(engine, "T4", "r2");
    engine.answer({ description: "check off an item" });
    expectAsk(engine, "T6", "r2");
    engine.answer({ choice: "existing", dataTypeId: "dt-item" });
    expectAsk(engine, "T6", "r2"); // the DQ-64 re-offer
    engine.answer({ choice: "nothing-else" });
    expectAsk(engine, "T2"); // a2's re-offer
    engine.answer({ done: true });
    expectAsk(engine, "T15", "r2");
    engine.answer({ groups: [], joins: [{ componentId: "c1", requirementIds: ["r2"] }] });
    return engine;
  }

  it("merges the requirement into the component's bindings and clears the realization", () => {
    const engine = runToJoin();
    const c1 = engine.doc.components.find((c) => c.id === "c1");
    expect(c1?.bindings.requirementIds).toEqual(["r1", "r2"]);
    expect(c1?.bindings.dataTypeIds).toEqual(["dt-item"]);
    expect(c1?.componentType).toBeUndefined();
    expect(c1?.origin).toBeUndefined();
  });

  it("re-asks T12 for the joined component past the asked ledger; placement stands (no T20)", () => {
    const engine = runToJoin();
    expectAsk(engine, "T12", "c1");
    // The checklist ticks a field of the item, so the item carries one before the answer.
    engine.doc.dataTypes!.find((t) => t.id === "dt-item")!.fields.push({ name: "status", type: "enum", values: ["pending", "done"], required: true });
    engine.answer({
      realization: "componentType",
      componentType: "checklist",
      componentConfig: { labelField: "name", checkedField: "status", checkedValue: "done", uncheckedValue: "pending" },
    });
    const c1 = engine.doc.components.find((c) => c.id === "c1");
    expect(c1?.componentType).toBe("checklist");
    expect(c1?.componentConfig).toEqual({ labelField: "name", checkedField: "status", checkedValue: "done", uncheckedValue: "pending" });
    // c1 already sits on v1 — T20's trigger covers only unplaced components, so the join
    // raises no placement question and the view spot is untouched.
    expect(engine.doc.views).toEqual([{ id: "v1", name: "main", componentIds: ["c1"] }]);
    expect(engine.nextQuestion()).toBeUndefined();
  });
});

describe("the T3.5 attach arm (DQ-59)", () => {
  /**
   * a1 builds a read (r1) to completion; a2 re-states that read while adding a new piece —
   * its break-down names one new requirement AND attaches to r1 (#6's r2.answerIds shape).
   */
  function runToAttach(): Engine {
    const engine = Engine.start();
    expectAsk(engine, "T0");
    engine.answer({ fit: "core" });
    expectAsk(engine, "T1");
    engine.answer({ archetype: "know-led", name: "Reviews" });
    expectAsk(engine, "T2");
    engine.answer({ id: "a1", text: "the app shows all reviews of a place" });
    expectAsk(engine, "T3", "a1");
    engine.answer({ substrate: "data", actor: "app" });
    expectAsk(engine, "T3.5", "a1");
    engine.answer({ mode: "keep-as-one", requirements: [{ id: "r1", description: "show all reviews of a place" }] });
    expectAsk(engine, "T5", "r1");
    engine.answer({ description: "show all reviews of a place" });
    expectAsk(engine, "T6", "r1");
    engine.answer({ choice: "new" });
    expectAsk(engine, "T7", "r1");
    engine.answer({ several: true });
    expectAsk(engine, "T8", "r1");
    engine.answer({ id: "dt-review", name: "review" });
    expectAsk(engine, "T9", "dt-review");
    engine.answer({ fieldName: "comment", required: true, fieldType: "text" });
    expectAsk(engine, "T17", "dt-review");
    engine.answer({ kind: "manual" });
    expectAsk(engine, "T9", "dt-review");
    engine.answer({ done: true });
    expectAsk(engine, "T6", "r1"); // the DQ-64 re-offer, riding out the family
    engine.answer({ choice: "nothing-else", readFrom: "self" });
    expectAsk(engine, "T2"); // the DQ-61 re-offer at chain drain
    engine.answer({ done: true });
    expectAsk(engine, "T15", "r1");
    engine.answer({ groups: [{ componentId: "c1", name: "reviews", requirementIds: ["r1"] }] });
    expectAsk(engine, "T12", "c1");
    engine.answer({ realization: "componentType", componentType: "list" });
    expectAsk(engine, "T11", "c1");
    engine.answer({ species: "drill-down", open: false });
    expectAsk(engine, "T20", "c1");
    engine.answer({ decision: "keep-default", viewId: "v1", viewName: "main" });
    expect(engine.nextQuestion()).toBeUndefined();
    // a2 — re-states r1's read alongside a genuinely new piece.
    engine.newLineOfThought();
    expectAsk(engine, "T2");
    engine.answer({ id: "a2", text: "the home browses places; picking one shows its reviews" });
    expectAsk(engine, "T3", "a2");
    engine.answer({ substrate: "data", actor: "app" });
    expectAsk(engine, "T3.5", "a2");
    engine.answer({
      mode: "break-down",
      requirements: [{ id: "r2", description: "browse the list of places" }],
      attachRequirementIds: ["r1"],
    });
    return engine;
  }

  it("adds the answer to the existing requirement's answerIds without creating a node", () => {
    const engine = runToAttach();
    const r1 = engine.doc.requirements.find((r) => r.id === "r1");
    expect(r1?.answerIds).toEqual(["a1", "a2"]);
    expect(engine.doc.requirements.map((r) => r.id)).toEqual(["r1", "r2"]);
  });

  it("queues the chain for the new piece only — the attached requirement's chain never re-runs", () => {
    const engine = runToAttach();
    // r2 is a break-down piece, already worded: no T5 (ruled 2026-11-27, thirteenth).
    expectAsk(engine, "T6", "r2");
    engine.answer({ choice: "existing", dataTypeId: "dt-review" });
    expectAsk(engine, "T6", "r2"); // the DQ-64 re-offer
    engine.answer({ choice: "nothing-else", readFrom: "self" });
    expectAsk(engine, "T2"); // a2's re-offer
    engine.answer({ done: true });
    expectAsk(engine, "T15", "r2");
    engine.answer({ groups: [{ componentId: "c2", name: "places", requirementIds: ["r2"] }] });
    expectAsk(engine, "T12", "c2");
    engine.answer({ realization: "componentType", componentType: "list" });
    expectAsk(engine, "T11", "c2");
    engine.answer({ species: "drill-down", open: false });
    expectAsk(engine, "T20", "c2");
    engine.answer({ decision: "keep-default", viewId: "v1", viewName: "main" });
    expectAsk(engine, "T20", "v1.order:c1,c2"); // the page's order (build-log entry 32)
    engine.skip();
    // No T5/T15/T12 re-fires for r1/c1 — attach wrote provenance only.
    expect(engine.nextQuestion()).toBeUndefined();
    const r1 = engine.doc.requirements.find((r) => r.id === "r1");
    expect(r1?.answerIds).toEqual(["a1", "a2"]);
  });

  it("attaching an unknown requirement id is refused", () => {
    const engine = Engine.start();
    expectAsk(engine, "T0");
    engine.answer({ fit: "core" });
    expectAsk(engine, "T1");
    engine.answer({ archetype: "know-led", name: "Reviews" });
    expectAsk(engine, "T2");
    engine.answer({ id: "a1", text: "the app shows reviews" });
    expectAsk(engine, "T3", "a1");
    engine.answer({ substrate: "data", actor: "app" });
    expectAsk(engine, "T3.5", "a1");
    const before = JSON.stringify(engine.doc);
    let thrown: unknown;
    try {
      engine.answer({
        mode: "break-down",
        requirements: [{ id: "r1", description: "show reviews" }],
        attachRequirementIds: ["r-nope"],
      });
    } catch (e) {
      thrown = e;
    }
    const problems = (thrown as { problems?: { where?: unknown }[] } | undefined)?.problems ?? [];
    expect(problems.length).toBeGreaterThan(0);
    expect(problems.every((p) => p.where === "answer")).toBe(true);
    expect(JSON.stringify(engine.doc)).toBe(before);
    expectAsk(engine, "T3.5", "a1");
  });
});

describe("deferred grouping + species-B routing (DQ-58)", () => {
  /**
   * The #21 phase-1 shape end to end: a1's DQ-61 re-offer is the pending T2 that lets
   * invariant 6 hold T15 back until both requirements exist (no unprompted event needed),
   * so ONE T15 answer forms both components; the T15→T11 route then targets the species-B
   * ask at the INPUT component, whose answer writes the `parameterizes` edge there.
   */
  it("one T15 groups two intents' requirements; the routed T11 wires the input", () => {
    const engine = Engine.start();
    expectAsk(engine, "T0");
    engine.answer({ fit: "core" });
    expectAsk(engine, "T1");
    engine.answer({ archetype: "know-led", name: "Feed Viewer" });
    expectAsk(engine, "T2");
    engine.answer({ id: "a1", text: "the user picks a handle" });

    // a1's chain: classify → keep-as-one (r1, do-ui) → confirm. Its T15 is pending but
    // invariant 6 defers it behind the open T2 — a1's chain-drain re-offer (DQ-61).
    expectAsk(engine, "T3", "a1");
    engine.answer({ substrate: "non-data", actor: "user" });
    expectAsk(engine, "T3.5", "a1");
    engine.answer({ mode: "keep-as-one", requirements: [{ id: "r1", description: "pick a handle" }] });
    expectAsk(engine, "T4", "r1");
    engine.answer({ description: "pick a handle" });
    expect(engine.pending.map((i) => i.templateId).sort()).toEqual(["T15", "T2"]);

    // The intent question dispatches, NOT the grouping — and answering it hands the
    // floor to a2's chain, so the no-longer-deferred T15 cannot jump in.
    expectAsk(engine, "T2");
    engine.answer({ id: "a2", text: "the app shows that account's posts" });
    expectAsk(engine, "T3", "a2");
    engine.answer({ substrate: "data", actor: "app" });
    expectAsk(engine, "T3.5", "a2");
    engine.answer({ mode: "keep-as-one", requirements: [{ id: "r2", description: "see the posts" }] });
    expectAsk(engine, "T5", "r2");
    engine.answer({ description: "see the posts" });
    expectAsk(engine, "T6", "r2");
    engine.answer({
      choice: "already-on-network",
      typeId: "dt-post",
      name: "post",
      nsid: "app.bsky.feed.post",
    });
    expectAsk(engine, "T6", "r2"); // the DQ-64 re-offer (no type-level question follows the attach anymore)
    engine.answer({ choice: "nothing-else", readFrom: "network" });
    // The whose-records answer routed T16: the feed is someone else's API — an external
    // contract; the spec records the call, authors nothing (was topology read-appview).
    expectAsk(engine, "T16", "r2");
    engine.answer({
      readId: "read-posts",
      returns: { dataTypeId: "dt-post", list: true },
      answeredBy: { contract: "external", servedBy: "did:web:api.bsky.app", method: "app.bsky.feed.getAuthorFeed" },
    });
    // a2's re-offer, exited: closes wizard-led intake; the held-back grouping then
    // dispatches oldest answer first.
    expectAsk(engine, "T2");
    engine.answer({ done: true });

    // One T15 (a1's, the older), both groups in one answer; the sibling T15:r2 goes
    // stale once r2 is bound.
    expectAsk(engine, "T15", "r1");
    engine.answer({
      groups: [
        { componentId: "c-input", name: "handle input", requirementIds: ["r1"] },
        { componentId: "c-feed", name: "feed", requirementIds: ["r2"] },
      ],
    });
    expect(engine.pending.some((i) => i.templateId === "T15")).toBe(false);
    // The routed species-B item targets the do-ui group's component (DQ-58(b)).
    const routed = engine.pending.find((i) => i.templateId === "T11");
    expect(routed).toMatchObject({ target: "c-input", routed: true });

    // The routed item survives the T12 syncs (no trigger hit of its own) …
    expectAsk(engine, "T12", "c-input");
    engine.answer({ realization: "open", description: "a handle input", acceptAsTerminal: true });
    expectAsk(engine, "T12", "c-feed");
    engine.answer({
      realization: "componentType",
      componentType: "list",
      lexiconFieldPicks: [
        {
          dataTypeId: "dt-post",
          fields: [{ name: "text", type: "text", required: true }],
          cardinality: "collection",
        },
      ],
    });
    // … and its answer writes the edge ON THE INPUT: c-input.parameterizes = c-feed.
    expectAsk(engine, "T11", "c-input");
    engine.answer({ species: "input-to-read", readComponentId: "c-feed" });
    const input = engine.doc.components.find((c) => c.id === "c-input");
    expect(input?.parameterizes).toBe("c-feed");

    // Species A still fires for the list on its own trigger, untouched by the route.
    expectAsk(engine, "T11", "c-feed");
    engine.answer({ species: "drill-down", open: false });
    const feed = engine.doc.components.find((c) => c.id === "c-feed");
    expect(feed?.parameterizes).toBeUndefined();
  });
});

describe("the late-arrival wire arm (DQ-62)", () => {
  /**
   * The DQ-62 ordering: the pair's second intent arrives AFTER the first half's component
   * has formed ("that's everything", then a new line of thought), so the one-vs-two
   * question can never fire. The late requirement's T15 answers with its own group PLUS
   * `wire` pinning the input end; the routed species-B T11 then draws the edge — the wired
   * two-component shape stays reachable in both arrival orders, with no realization churn
   * on the counterpart.
   */
  it("read arrives late: the wire names the existing input; the routed T11 writes the edge", () => {
    const engine = Engine.start();
    expectAsk(engine, "T0");
    engine.answer({ fit: "core" });
    expectAsk(engine, "T1");
    engine.answer({ archetype: "know-led", name: "Feed Viewer" });
    expectAsk(engine, "T2");
    engine.answer({ id: "a1", text: "the user picks a handle" });
    expectAsk(engine, "T3", "a1");
    engine.answer({ substrate: "non-data", actor: "user" });
    expectAsk(engine, "T3.5", "a1");
    engine.answer({ mode: "keep-as-one", requirements: [{ id: "r1", description: "pick a handle" }] });
    expectAsk(engine, "T4", "r1");
    engine.answer({ description: "pick a handle" });
    // Intake exits — the first intent's component forms ALONE and fully realizes.
    expectAsk(engine, "T2");
    engine.answer({ done: true });
    expectAsk(engine, "T15", "r1");
    engine.answer({ groups: [{ componentId: "c-input", name: "handle input", requirementIds: ["r1"] }] });
    expectAsk(engine, "T12", "c-input");
    engine.answer({ realization: "open", description: "a handle input", acceptAsTerminal: true });
    expectAsk(engine, "T20", "c-input");
    engine.answer({ decision: "keep-default", viewId: "v1", viewName: "main" });
    expect(engine.nextQuestion()).toBeUndefined();

    // The late second intent — the post-exit door is the explicit event.
    engine.newLineOfThought();
    expectAsk(engine, "T2");
    engine.answer({ id: "a2", text: "the app shows that account's posts" });
    expectAsk(engine, "T3", "a2");
    engine.answer({ substrate: "data", actor: "app" });
    expectAsk(engine, "T3.5", "a2");
    engine.answer({ mode: "keep-as-one", requirements: [{ id: "r2", description: "see the posts" }] });
    expectAsk(engine, "T5", "r2");
    engine.answer({ description: "see the posts" });
    expectAsk(engine, "T6", "r2");
    engine.answer({
      choice: "already-on-network",
      typeId: "dt-post",
      name: "post",
      nsid: "app.bsky.feed.post",
    });
    expectAsk(engine, "T6", "r2"); // the DQ-64 re-offer (no type-level question after the attach)
    engine.answer({ choice: "nothing-else", readFrom: "network" });
    expectAsk(engine, "T16", "r2"); // the external contract (was topology read-appview)
    engine.answer({
      readId: "read-posts",
      returns: { dataTypeId: "dt-post", list: true },
      answeredBy: { contract: "external", servedBy: "did:web:api.bsky.app", method: "app.bsky.feed.getAuthorFeed" },
    });
    expectAsk(engine, "T2");
    engine.answer({ done: true });

    // The late requirement's T15: its own group + the wire pinning the EXISTING input.
    expectAsk(engine, "T15", "r2");
    engine.answer({
      groups: [{ componentId: "c-feed", name: "feed", requirementIds: ["r2"] }],
      wire: { inputComponentId: "c-input" },
    });
    const routed = engine.pending.find((i) => i.templateId === "T11" && i.target === "c-input");
    expect(routed).toMatchObject({ target: "c-input", routed: true });

    expectAsk(engine, "T12", "c-feed");
    engine.answer({
      realization: "componentType",
      componentType: "list",
      lexiconFieldPicks: [
        {
          dataTypeId: "dt-post",
          fields: [{ name: "text", type: "text", required: true }],
          cardinality: "collection",
        },
      ],
    });
    expectAsk(engine, "T11", "c-input");
    engine.answer({ species: "input-to-read", readComponentId: "c-feed" });

    // The edge lands on the input; its realization was never churned.
    const input = engine.doc.components.find((c) => c.id === "c-input");
    expect(input?.parameterizes).toBe("c-feed");
    expect(input?.componentType).toBe("open");
    expect(input?.bindings.requirementIds).toEqual(["r1"]);
  });

  it("input arrives late: the wire names the NEW component; the counterpart read is untouched", () => {
    const engine = Engine.start();
    expectAsk(engine, "T0");
    engine.answer({ fit: "core" });
    expectAsk(engine, "T1");
    engine.answer({ archetype: "know-led", name: "Feed Viewer" });
    expectAsk(engine, "T2");
    engine.answer({ id: "a1", text: "the app shows an account's posts" });
    expectAsk(engine, "T3", "a1");
    engine.answer({ substrate: "data", actor: "app" });
    expectAsk(engine, "T3.5", "a1");
    engine.answer({ mode: "keep-as-one", requirements: [{ id: "r1", description: "see the posts" }] });
    expectAsk(engine, "T5", "r1");
    engine.answer({ description: "see the posts" });
    expectAsk(engine, "T6", "r1");
    engine.answer({
      choice: "already-on-network",
      typeId: "dt-post",
      name: "post",
      nsid: "app.bsky.feed.post",
    });
    expectAsk(engine, "T6", "r1"); // the DQ-64 re-offer (no type-level question after the attach)
    engine.answer({ choice: "nothing-else", readFrom: "network" });
    expectAsk(engine, "T16", "r1"); // the external contract (was topology read-appview)
    engine.answer({
      readId: "read-posts",
      returns: { dataTypeId: "dt-post", list: true },
      answeredBy: { contract: "external", servedBy: "did:web:api.bsky.app", method: "app.bsky.feed.getAuthorFeed" },
    });
    expectAsk(engine, "T2");
    engine.answer({ done: true });
    expectAsk(engine, "T15", "r1");
    engine.answer({ groups: [{ componentId: "c-feed", name: "feed", requirementIds: ["r1"] }] });
    expectAsk(engine, "T12", "c-feed");
    engine.answer({
      realization: "componentType",
      componentType: "list",
      lexiconFieldPicks: [
        {
          dataTypeId: "dt-post",
          fields: [{ name: "text", type: "text", required: true }],
          cardinality: "collection",
        },
      ],
    });
    expectAsk(engine, "T11", "c-feed");
    engine.answer({ species: "drill-down", open: false });
    expectAsk(engine, "T20", "c-feed");
    engine.answer({ decision: "keep-default", viewId: "v1", viewName: "main" });
    expect(engine.nextQuestion()).toBeUndefined();

    engine.newLineOfThought();
    expectAsk(engine, "T2");
    engine.answer({ id: "a2", text: "the user picks a handle" });
    expectAsk(engine, "T3", "a2");
    engine.answer({ substrate: "non-data", actor: "user" });
    expectAsk(engine, "T3.5", "a2");
    engine.answer({ mode: "keep-as-one", requirements: [{ id: "r2", description: "pick a handle" }] });
    expectAsk(engine, "T4", "r2");
    engine.answer({ description: "pick a handle" });
    expectAsk(engine, "T2");
    engine.answer({ done: true });

    // Here the late arrival IS the input — the wire pins the just-formed component.
    expectAsk(engine, "T15", "r2");
    engine.answer({
      groups: [{ componentId: "c-input", name: "handle input", requirementIds: ["r2"] }],
      wire: { inputComponentId: "c-input" },
    });
    expect(engine.pending.find((i) => i.templateId === "T11")).toMatchObject({
      target: "c-input",
      routed: true,
    });

    expectAsk(engine, "T12", "c-input");
    engine.answer({ realization: "open", description: "a handle input", acceptAsTerminal: true });
    expectAsk(engine, "T11", "c-input");
    engine.answer({ species: "input-to-read", readComponentId: "c-feed" });

    const input = engine.doc.components.find((c) => c.id === "c-input");
    expect(input?.parameterizes).toBe("c-feed");
    const feed = engine.doc.components.find((c) => c.id === "c-feed");
    expect(feed?.componentType).toBe("list");
    expect(feed?.parameterizes).toBeUndefined();
  });
});

describe("the T6 attach loop + T15 subset groups (DQ-64)", () => {
  /**
   * The #8 fan-out shape in miniature: one do-data requirement accumulates two types
   * through the attach loop, then one T15 answer fans it out into two per-type forms
   * whose groups narrow the copy rule — subsets partitioning the requirement's type set.
   */
  const loopSnapshot: EngineSnapshot = {
    doc: {
      appspec: "0",
      app: { name: "Calendar" },
      archetype: "do-led",
      answers: [{ id: "a1", text: "add dated items of both kinds" }],
      requirements: [
        { id: "r1", type: "do-data", answerIds: ["a1"], description: "add dated items" },
      ],
      dataTypes: [
        {
          id: "dt-event", name: "event", cardinality: "collection", source: "new",
          fields: [{ name: "title", type: "text", required: true }],
        },
        {
          id: "dt-todo", name: "todo", cardinality: "collection", source: "new",
          fields: [{ name: "title", type: "text", required: true }],
        },
        {
          id: "dt-note", name: "note", cardinality: "collection", source: "new",
          fields: [{ name: "title", type: "text", required: true }],
        },
      ],
      components: [],
      views: [],
    },
    session: {
      pendingClassifications: [],
      answerZero: [],
      skippedData: [],
      asked: ["T4:r1", "T17:dt-event", "T17:dt-todo", "T17:dt-note"],
      generationRequested: false,
    },
    worklist: { items: [{ templateId: "T6", target: "r1", answerId: "a1", seq: 0 }], seqCounter: 1, chain: "a1" },
  };

  it("accumulates several types on one requirement; the decline leads only on a re-offer", () => {
    const engine = Engine.load(loopSnapshot);
    const first = expectAsk(engine, "T6", "r1");
    expect(first.choices?.[0]?.label).not.toBe("nothing else"); // nothing attached yet — no decline
    engine.answer({ choice: "existing", dataTypeId: "dt-event" });
    const reoffer = expectAsk(engine, "T6", "r1"); // the self-routed re-offer
    expect(reoffer.choices?.[0]?.label).toBe("nothing else"); // now it leads
    engine.answer({ choice: "existing", dataTypeId: "dt-todo" });
    expectAsk(engine, "T6", "r1");
    engine.answer({ choice: "nothing-else" });
    expect(engine.doc.requirements[0]?.dataTypeIds).toEqual(["dt-event", "dt-todo"]);
    // The decline released formation — no further T6 pends.
    expect(engine.pending.map((i) => `${i.templateId}:${i.target}`)).toEqual(["T15:r1"]);
  });

  it("fans out one requirement into per-type components via narrowed groups", () => {
    const engine = Engine.load(loopSnapshot);
    expectAsk(engine, "T6", "r1");
    engine.answer({ choice: "existing", dataTypeId: "dt-event" });
    expectAsk(engine, "T6", "r1");
    engine.answer({ choice: "existing", dataTypeId: "dt-todo" });
    expectAsk(engine, "T6", "r1");
    engine.answer({ choice: "nothing-else" });
    expectAsk(engine, "T15", "r1");
    engine.answer({
      groups: [
        { componentId: "c-event-form", name: "event form", requirementIds: ["r1"], dataTypeIds: ["dt-event"] },
        { componentId: "c-todo-form", name: "todo form", requirementIds: ["r1"], dataTypeIds: ["dt-todo"] },
      ],
    });
    expect(engine.doc.components.map((c) => c.bindings)).toEqual([
      { requirementIds: ["r1"], dataTypeIds: ["dt-event"] },
      { requirementIds: ["r1"], dataTypeIds: ["dt-todo"] },
    ]);
    // Both formed components realize; the bound requirement raises no further T15.
    expect(engine.pending.map((i) => `${i.templateId}:${i.target}`)).toEqual([
      "T12:c-event-form", "T12:c-todo-form",
    ]);
  });

  /** Drive a loaded engine to the T15 ask with both types attached. */
  function runToFanout(): Engine {
    const engine = Engine.load(loopSnapshot);
    expectAsk(engine, "T6", "r1");
    engine.answer({ choice: "existing", dataTypeId: "dt-event" });
    expectAsk(engine, "T6", "r1");
    engine.answer({ choice: "existing", dataTypeId: "dt-todo" });
    expectAsk(engine, "T6", "r1");
    engine.answer({ choice: "nothing-else" });
    expectAsk(engine, "T15", "r1");
    return engine;
  }

  it("models a SECOND new type through the loop — T6's new arm re-opens T7/T8 (DQ-65)", () => {
    const engine = Engine.load(loopSnapshot);
    expectAsk(engine, "T6", "r1");
    engine.answer({ choice: "new" });
    expectAsk(engine, "T7", "r1");
    engine.answer({ several: true });
    expectAsk(engine, "T8", "r1");
    engine.answer({ id: "dt-deadline", name: "deadline" });
    expectAsk(engine, "T9", "dt-deadline");
    engine.answer({ fieldName: "title", required: true, fieldType: "text" });
    expectAsk(engine, "T17", "dt-deadline");
    engine.answer({ kind: "manual" });
    expectAsk(engine, "T9", "dt-deadline");
    engine.answer({ done: true });
    // The re-offer, then the second `new`: its reopens un-ledgered T7/T8, so the repeat
    // modeling sub-flow runs in full.
    expectAsk(engine, "T6", "r1");
    engine.answer({ choice: "new" });
    expectAsk(engine, "T7", "r1");
    engine.answer({ several: true });
    expectAsk(engine, "T8", "r1");
    engine.answer({ id: "dt-ticket", name: "ticket-release" });
    expectAsk(engine, "T9", "dt-ticket");
    engine.answer({ fieldName: "title", required: true, fieldType: "text" });
    expectAsk(engine, "T17", "dt-ticket");
    engine.answer({ kind: "manual" });
    expectAsk(engine, "T9", "dt-ticket");
    engine.answer({ done: true });
    expectAsk(engine, "T6", "r1");
    engine.answer({ choice: "nothing-else" });
    expect(engine.doc.requirements[0]?.dataTypeIds).toEqual(["dt-deadline", "dt-ticket"]);
    expect(engine.pending.map((i) => `${i.templateId}:${i.target}`)).toEqual(["T15:r1"]);
  });

  it("rejects a narrowing outside the requirements' edges (subset-only)", () => {
    const engine = runToFanout();
    expect(() =>
      engine.answer({
        groups: [{ componentId: "c1", name: "form", requirementIds: ["r1"], dataTypeIds: ["dt-other"] }],
      }),
    ).toThrow(/subset-only/);
  });

  it("rejects an empty narrowing", () => {
    const engine = runToFanout();
    expect(() =>
      engine.answer({
        groups: [{ componentId: "c1", name: "form", requirementIds: ["r1"], dataTypeIds: [] }],
      }),
    ).toThrow(/non-empty/);
  });

  it("rejects an overlapping fan-out", () => {
    const engine = runToFanout();
    expect(() =>
      engine.answer({
        groups: [
          { componentId: "c1", name: "one", requirementIds: ["r1"], dataTypeIds: ["dt-event"] },
          { componentId: "c2", name: "two", requirementIds: ["r1"], dataTypeIds: ["dt-event", "dt-todo"] },
        ],
      }),
    ).toThrow(/more than one group/);
  });

  it("rejects a fan-out that leaves a type uncovered", () => {
    const engine = Engine.load(loopSnapshot);
    expectAsk(engine, "T6", "r1");
    engine.answer({ choice: "existing", dataTypeId: "dt-event" });
    expectAsk(engine, "T6", "r1");
    engine.answer({ choice: "existing", dataTypeId: "dt-todo" });
    expectAsk(engine, "T6", "r1");
    engine.answer({ choice: "existing", dataTypeId: "dt-note" });
    expectAsk(engine, "T6", "r1");
    engine.answer({ choice: "nothing-else" });
    expectAsk(engine, "T15", "r1");
    expect(() =>
      engine.answer({
        groups: [
          { componentId: "c1", name: "one", requirementIds: ["r1"], dataTypeIds: ["dt-event"] },
          { componentId: "c2", name: "two", requirementIds: ["r1"], dataTypeIds: ["dt-todo"] },
        ],
      }),
    ).toThrow(/cover/);
  });
});

describe("navigation waits for placement and re-asks on growth (DQ-66)", () => {
  /** Fixture #11 (three top-level pages, one menu on all three) as the base session. */
  const site = (): { doc: WorkingAppSpec; asked: string[] } => ({
    doc: stripAnnotations(loadFixture("11-personal-site")) as WorkingAppSpec,
    asked: ["T5:r1", "T5:r2", "T5:r3"],
  });
  const NAV_OFFERED = ["v-home", "v-about", "v-links"];
  const page = (id: string) => ({ id, name: id, bindings: {}, contentNodes: [{ type: "paragraph" as const, text: id }], origin: "first-party" as const });

  /** A new page-bearing component awaits placement; the placement pass then mints its page. */
  function grown(mutateDoc: (doc: WorkingAppSpec) => void = () => {}): Engine {
    const { doc, asked } = site();
    doc.components.push(page("c-follows"));
    mutateDoc(doc);
    const engine = Engine.load({
      doc,
      session: { pendingClassifications: [], answerZero: [], skippedData: [], asked, generationRequested: false, navViewSet: NAV_OFFERED },
      worklist: {
        items: [
          { templateId: "T10", seq: 0 },
          { templateId: "T20", target: "c-follows", note: "unassigned", seq: 1 },
        ],
        seqCounter: 2,
      },
    });
    // Invariant 7 at the engine: the earlier-queued T10 waits behind the pending placement.
    expectAsk(engine, "T20", "c-follows");
    engine.answer({ decision: "split", views: [{ id: "v-follows", name: "Follows", componentIds: ["c-follows"] }] });
    return engine;
  }
  const nav = (engine: Engine) => engine.doc.components.find((c) => c.id === "c-nav")!;
  const placement = (engine: Engine) => Object.fromEntries(engine.doc.views.map((v) => [v.id, v.componentIds]));

  it("re-fires when a top-level view is added, proposing the current menu with the page appended", () => {
    const engine = grown();
    const q = expectAsk(engine, "T10");
    expect(q.answerId).toBeUndefined();
    expect(q.prompt).toMatch(/A page was added \(Follows\), so the menu is offered again/);
    expect(q.prompt).toMatch(/Declining keeps the current menu exactly as it is/);
    expect(q.guidance).toMatch(/detail pages\) are left out/);
    expect(q.proposal).toEqual({
      navControlType: "menu",
      landingViewId: "v-home",
      items: [
        { viewId: "v-home", label: "Home" },
        { viewId: "v-about", label: "About" },
        { viewId: "v-links", label: "Links" },
        { viewId: "v-follows" },
      ],
    });
  });

  it("does NOT re-fire when the added view is a drill-down detail page (reached by a parameterizes edge)", () => {
    const { doc, asked } = site();
    doc.dataTypes = [{ id: "dt-x", name: "x", cardinality: "collection", source: "new", fields: [{ name: "t", type: "text", required: true }] }];
    doc.requirements.push({ id: "r-x", type: "read", answerIds: ["a1"], description: "see the x list", dataTypeIds: ["dt-x"] });
    doc.components.push({ id: "c-list", name: "list", bindings: { requirementIds: ["r-x"], dataTypeIds: ["dt-x"] }, componentType: "list", origin: "first-party" });
    doc.views[0]!.componentIds.push("c-list");
    const engine = Engine.load({
      doc,
      session: { pendingClassifications: [], answerZero: [], skippedData: [], asked: [...asked, "T5:r-x", "T17:dt-x"], generationRequested: false, navViewSet: NAV_OFFERED },
      worklist: { items: [{ templateId: "T11", target: "c-list", note: "drill-down", seq: 0 }], seqCounter: 1 },
    });
    expectAsk(engine, "T11", "c-list");
    engine.answer({ species: "drill-down", open: true, detailViewId: "v-detail", detailViewName: "detail" });
    expect(engine.doc.views.map((v) => v.id)).toContain("v-detail");
    expectAsk(engine, "T20", "v-home.order:c-home,c-list"); // the page's order (build-log entry 32)
    engine.skip();
    expect(engine.nextQuestion()).toBeUndefined(); // four views, but no top-level growth
    // …and the detail page is reached by its edge, so the gate has nothing to say either.
    engine.requestGeneration();
    expect(engine.nextQuestion()).toBeUndefined();
  });

  it("a plain keep at the re-offer supersedes the menu whole (same id) with the page appended, and places it on the new page", () => {
    const engine = grown();
    expectAsk(engine, "T10");
    engine.answer({ decision: "keep-default" });
    expect(engine.nextQuestion()).toBeUndefined();
    expect(nav(engine).bindings.viewIds).toEqual(["v-home", "v-about", "v-links", "v-follows"]);
    expect(nav(engine).bindings.nav).toMatchObject({ items: [{ viewId: "v-home", label: "Home" }, { viewId: "v-about", label: "About" }, { viewId: "v-links", label: "Links" }, { viewId: "v-follows" }] });
    expect(engine.doc.components.filter((c) => c.bindings.nav !== undefined)).toHaveLength(1);
    expect(placement(engine)).toEqual({
      "v-home": ["c-home", "c-nav"],
      "v-about": ["c-about", "c-nav"],
      "v-links": ["c-links", "c-nav"],
      "v-follows": ["c-follows", "c-nav"],
    });
    expect([...engine.session.navViewSet]).toEqual(["v-home", "v-about", "v-links", "v-follows"]);
  });

  it("an explicit menuVisibleOn is respected instead of the all-views placement default", () => {
    const engine = grown((doc) => {
      const cfg = doc.components.find((c) => c.id === "c-nav")!.bindings.nav!;
      if (cfg.navControlType === "menu") cfg.menuVisibleOn = ["v-home", "v-about", "v-links"];
    });
    expectAsk(engine, "T10");
    engine.answer({ decision: "keep-default" });
    expect(placement(engine)["v-follows"]).toEqual(["c-follows"]);
    expect(nav(engine).bindings.viewIds).toContain("v-follows");
  });

  it("declining the re-offer leaves the menu exactly as it is; remove is the explicit choice", () => {
    const declined = grown();
    const before = JSON.stringify(nav(declined));
    expectAsk(declined, "T10");
    declined.answer({ decision: "decline" });
    expect(declined.nextQuestion()).toBeUndefined();
    expect(JSON.stringify(nav(declined))).toBe(before);
    expect(placement(declined)["v-follows"]).toEqual(["c-follows"]);

    const removed = grown();
    expectAsk(removed, "T10");
    removed.answer({ decision: "remove" });
    expect(removed.doc.components.some((c) => c.bindings.nav !== undefined)).toBe(false);
    expect(Object.values(placement(removed)).flat()).not.toContain("c-nav");
  });

  it("the gate reports a view nothing reaches after a declined re-offer; `link` re-opens T10 with the page appended", () => {
    const engine = grown();
    expectAsk(engine, "T10");
    engine.answer({ decision: "decline" });
    engine.requestGeneration();
    const gate = expectAsk(engine, "T19", "v-follows");
    expect(gate.note).toBe("unreachable view");
    engine.answer({ subject: "view", action: "link" });
    const reoffer = expectAsk(engine, "T10");
    expect((reoffer.proposal as { items: { viewId: string }[] }).items.map((i) => i.viewId)).toEqual(["v-home", "v-about", "v-links", "v-follows"]);
    // A second decline is a standing defect: the gate reports it again.
    engine.answer({ decision: "decline" });
    expectAsk(engine, "T19", "v-follows");
    engine.answer({ subject: "view", action: "link" });
    expectAsk(engine, "T10");
    engine.answer({ decision: "keep-default" });
    expect(engine.nextQuestion()).toBeUndefined();
    expect(placement(engine)["v-follows"]).toEqual(["c-follows", "c-nav"]);
  });

  it("the gate's `remove` drops the page; its components return to the placement pass", () => {
    const engine = grown();
    expectAsk(engine, "T10");
    engine.answer({ decision: "decline" });
    engine.requestGeneration();
    expectAsk(engine, "T19", "v-follows");
    engine.answer({ subject: "view", action: "remove" });
    expect(engine.doc.views.map((v) => v.id)).toEqual(["v-home", "v-about", "v-links"]);
    expectAsk(engine, "T19", "c-follows"); // now an unplaced component at the armed gate
  });

  it("the gate's `remove` is the engine's deletion: the same document and ledger as the door's", () => {
    const engine = grown();
    expectAsk(engine, "T10");
    engine.answer({ decision: "decline" });
    engine.requestGeneration();
    expectAsk(engine, "T19", "v-follows");
    const door = Engine.load(engine.save());
    engine.answer({ subject: "view", action: "remove" });
    remove(door, { kind: "view", id: "v-follows" });
    expect(engine.doc).toEqual(door.doc);
    const besidesGate = (e: Engine): string[] => [...e.session.asked].filter((k) => !k.startsWith("T19:")).sort();
    expect(besidesGate(engine)).toEqual(besidesGate(door));
  });

  it("with no chrome navigation at all, several views is the legal view:multi state — no gate item (DQ-34)", () => {
    const engine = grown();
    expectAsk(engine, "T10");
    engine.answer({ decision: "remove" });
    engine.requestGeneration();
    expect(engine.nextQuestion()).toBeUndefined();
  });

  it("refuses a forward reference and an id change at a re-offer", () => {
    const engine = grown();
    expectAsk(engine, "T10");
    expect(() => engine.answer({ decision: "customize", nav: { navControlType: "menu", items: [{ viewId: "v-home" }, { viewId: "v-later" }] } })).toThrow(/names view v-later, which does not exist/);
    expect(() => engine.answer({ decision: "keep-default", componentId: "c-other" })).toThrow(/keeps its id across re-offers \(c-nav\)/);
  });

  it("the offered-over view set rides the session save/load", () => {
    const engine = grown();
    const snapshot = engine.save();
    expect(snapshot.session.navViewSet).toEqual(NAV_OFFERED);
    expectAsk(Engine.load(snapshot), "T10");
  });
});

// ---------------------------------------------------------------------------
// DQ-71 landed on the reads refactor (ruled 2026-09-03): the parameter-relative follow as
// its own slot on a declared-contract network read, the list-of-reference field kind with
// self-reference at T9, the widened revisit door, the two role headers, and the external-
// contract exemption from the merge-identity question (trial-review rider 1).
// ---------------------------------------------------------------------------
describe("DQ-71 on the reads refactor: inputFollows, list-of-reference, the widened revisit door", () => {
  /** #24 in miniature: Support records point at Requests; a Request links to others of its kind both ways. */
  const demandSnapshot: EngineSnapshot = {
    doc: {
      appspec: "0",
      app: { name: "Demand" },
      archetype: "mixed",
      answers: [{ id: "a1", text: "who joined this request" }],
      requirements: [
        { id: "r0", type: "do-data", answerIds: ["a1"], description: "join a request", dataTypeIds: ["dt-support"] },
        { id: "r1", type: "read", answerIds: ["a1"], description: "who joined this request" },
      ],
      dataTypes: [
        {
          id: "dt-request", name: "Request", cardinality: "collection", source: "new",
          fields: [
            { name: "title", type: "text", required: true },
            { name: "mergedInto", type: "reference", required: false, refTarget: "dt-request" },
            { name: "mergedFrom", type: "list-of-reference", required: false, refTarget: "dt-request" },
            { name: "firstSupport", type: "reference", required: false, refTarget: "dt-support" },
          ],
        },
        {
          id: "dt-support", name: "Support", cardinality: "collection", source: "new",
          fields: [{ name: "request", type: "reference", required: true, refTarget: "dt-request" }],
        },
      ],
      components: [],
      views: [],
    },
    session: {
      pendingClassifications: [],
      answerZero: [],
      skippedData: [],
      asked: ["T4:r0", "T5:r1", "T17:dt-request", "T17:dt-support"],
      generationRequested: false,
    },
    worklist: { items: [{ templateId: "T6", target: "r1", answerId: "a1", seq: 0 }], seqCounter: 1, chain: "a1" },
  };

  /** Drive to the read question and answer it; returns the engine (or throws the refusal). */
  const declare = (payload: unknown, snapshot = demandSnapshot) => {
    const engine = Engine.load(snapshot);
    expectAsk(engine, "T6", "r1");
    engine.answer({ choice: "existing", dataTypeId: "dt-support" });
    expectAsk(engine, "T6", "r1");
    engine.answer({ choice: "nothing-else", readFrom: "network" });
    expectAsk(engine, "T15", "r0");
    engine.answer({
      groups: [
        { componentId: "c-join", name: "join this request", requirementIds: ["r0"] },
        { componentId: "c-supporters", name: "who has joined", requirementIds: ["r1"] },
      ],
    });
    const q = expectAsk(engine, "T16", "r1");
    engine.answer(payload);
    return { engine, q };
  };
  /** Answer the chain's remaining component questions (T12/T11/T20, deferred placement) until the named question is on the floor. */
  const drainUntil = (engine: Engine, templateId: string, target: string) => {
    for (let n = 0; n < 12; n++) {
      const q = engine.nextQuestion();
      if (q === undefined) throw new Error(`quiescent before ${templateId}:${target}`);
      if (q.templateId === templateId && q.target === target) return q;
      if (q.templateId === "T12") engine.answer({ realization: "componentType", componentType: q.target === "c-join" ? "form" : "list" });
      else if (q.templateId === "T11") engine.answer({ species: "drill-down", open: false });
      else if (q.templateId === "T20") engine.answer({ decision: "split", views: [] });
      else if (q.templateId === "T14") engine.answer({ collaborate: false }); // Support is written and read beyond self (declared) — each record distinct
      else throw new Error(`unexpected ${q.templateId}:${q.target ?? ""} while draining`);
    }
    throw new Error(`never reached ${templateId}:${target}`);
  };
  const base = {
    readId: "m-get-supporters", name: "getSupporters",
    returns: { dataTypeId: "dt-support", list: true }, inputs: [{ name: "request", type: { dataTypeId: "dt-request" } }],
    answeredBy: { contract: "declared" },
  };
  const follow = { field: "mergedFrom", transitive: true, reciprocal: "mergedInto", dedupeBy: "author" };

  it("A: writes the follow as its own slot beside scope on a declared-contract network read, static (no extra queue)", () => {
    const { engine } = declare({ ...base, inputFollows: follow });
    expect(engine.doc.reads).toEqual([
      {
        id: "m-get-supporters", name: "getSupporters",
        returns: { dataTypeId: "dt-support", list: true }, inputs: [{ name: "request", type: { dataTypeId: "dt-request" } }],
        from: "network", answeredBy: { contract: "declared" }, inputFollows: follow,
      },
    ]);
    // The follow queues nothing the same read without it would not queue (T11 for the input, both ways).
    const plain = declare(base).engine;
    expect(engine.pending.map((i) => `${i.templateId}:${i.target}`)).toEqual(plain.pending.map((i) => `${i.templateId}:${i.target}`));
    // The typing admits the list kind as the followed link and the single reference as the back-pointer — or the other way round.
    const swapped = declare({ ...base, inputFollows: { field: "mergedInto", transitive: false, reciprocal: "mergedFrom" } }).engine;
    expect(swapped.doc.reads?.[0]?.inputFollows).toEqual({ field: "mergedInto", transitive: false, reciprocal: "mergedFrom" });
    // A one-sided follow (no reciprocal) and a field dedupe are expressible too.
    const oneSided = declare({ ...base, inputFollows: { field: "mergedFrom", transitive: true, dedupeBy: { field: "request" } } }).engine;
    expect(oneSided.doc.reads?.[0]?.inputFollows).toEqual({ field: "mergedFrom", transitive: true, dedupeBy: { field: "request" } });
  });

  it("A: refuses every mis-declaration by name — the DQ-68 model, re-based to the read declaration", () => {
    // Not a declared contract: a derived read, or someone else's API.
    expect(() => declare({ ...base, derived: true, derivesFrom: [{ dataTypeId: "dt-support", from: "network" }], inputFollows: follow })).toThrow(/derived read names its corpora/);
    expect(() => declare({ ...base, answeredBy: { contract: "external", servedBy: "did:web:example.org" }, inputFollows: follow })).toThrow(/needs a contract this spec declares/);
    // No input, nothing to follow from; an input naming no modeled type.
    expect(() => declare({ ...base, inputs: undefined, inputFollows: follow })).toThrow(/relative to a record-typed caller parameter/);
    expect(() => declare({ ...base, inputs: [{ name: "request", type: { dataTypeId: "dt-nope" } }], inputFollows: follow })).toThrow(/names no data type dt-nope/);
    // The followed field: missing, not a reference, or leaving the input's type.
    expect(() => declare({ ...base, inputFollows: { ...follow, field: "absorbed" } })).toThrow(/has no field absorbed/);
    expect(() => declare({ ...base, inputFollows: { ...follow, field: "title" } })).toThrow(/must be a reference or a list of references/);
    expect(() => declare({ ...base, inputFollows: { ...follow, field: "firstSupport" } })).toThrow(/must link the input's own type to itself/);
    // The reciprocal, typed the same way — and the ruling's added refusal: it must differ from the followed link.
    expect(() => declare({ ...base, inputFollows: { ...follow, reciprocal: "absorbedBy" } })).toThrow(/reciprocal: dt-request has no field absorbedBy/);
    expect(() => declare({ ...base, inputFollows: { ...follow, reciprocal: "title" } })).toThrow(/reciprocal must be a reference/);
    expect(() => declare({ ...base, inputFollows: { ...follow, reciprocal: "firstSupport" } })).toThrow(/reciprocal must reference dt-request/);
    expect(() => declare({ ...base, inputFollows: { ...follow, reciprocal: "mergedFrom" } })).toThrow(/must be a different field from the one followed/);
    // A dedupe field must be one the RETURNED type carries.
    expect(() => declare({ ...base, inputFollows: { ...follow, dedupeBy: { field: "supporter" } } })).toThrow(/returned type dt-support has no field supporter/);
    // Nothing was written by any refusal.
    expect(Engine.load(demandSnapshot).doc.reads).toBeUndefined();
  });

  it("D: offers every self-referencing link under BOTH role headers — the same links, a sort never a filter", () => {
    const { q } = declare(base);
    const followGroup = q.groups!.find((g) => g.label.startsWith("The link to follow"))!;
    const backGroup = q.groups!.find((g) => g.label.startsWith("The link they must point back with"))!;
    expect(followGroup.choices).toEqual(["input follows: dt-request.mergedInto", "input follows: dt-request.mergedFrom"]);
    expect(backGroup.choices).toEqual(["points back with: dt-request.mergedInto", "points back with: dt-request.mergedFrom"]);
    // Every grouped entry is in the flat choices; a link to ANOTHER type is offered in neither role.
    for (const c of [...followGroup.choices, ...backGroup.choices]) expect(q.choices!.map((x) => x.label)).toContain(c);
    const roleEntries = q.choices!.map((x) => x.label).filter((c) => c.startsWith("input follows:") || c.startsWith("points back with:"));
    expect(roleEntries.some((c) => c.includes("dt-request.firstSupport"))).toBe(false);
    expect(roleEntries.some((c) => c.includes("dt-support.request"))).toBe(false);
    expect(roleEntries).toHaveLength(4);
    // No single "Links between records of one kind" header survives from the trial.
    expect(q.groups!.some((g) => g.label.startsWith("Links between records"))).toBe(false);
  });

  it("C: the widened revisit door sets an absent follow and rewords the description on the EXISTING read; nothing else", () => {
    // #24's sequence: bind the existing supporters read for the crossing requirement, then revise it.
    const { engine } = declare({ ...base, description: "The Support records pointing at the given request." });
    engine.revisitRead("m-get-supporters");
    // The event's item takes no cuts — the chain's queued component questions lead.
    const revisit = drainUntil(engine, "T16", "m-get-supporters");
    // The door's screen says what it can do, and still offers the role headers to pick from.
    expect(revisit.prompt).toMatch(/Revisiting the declared read getSupporters/);
    expect(revisit.groups!.some((g) => g.label.startsWith("The link to follow"))).toBe(true);
    // A scope is not this door's business.
    expect(() => engine.answer({ arm: "fill", scope: { by: "author", in: { dataTypeId: "dt-request", field: "title" } } })).toThrow(/does not edit a read's scope/);
    // The follow is typed at the door exactly as at authoring.
    expect(() => engine.answer({ arm: "fill", inputFollows: { ...follow, field: "title" } })).toThrow(/must be a reference or a list of references/);
    const pendingBefore = engine.pending.map((i) => `${i.templateId}:${i.target}`);
    engine.answer({ arm: "fill", inputFollows: follow, description: "The Support records for the given request and for every request merged into it (mergedFrom, through chains, both sides recorded), one per supporter." });
    expect(engine.doc.reads).toHaveLength(1);
    expect(engine.doc.reads?.[0]?.inputFollows).toEqual(follow);
    expect(engine.doc.reads?.[0]?.description).toMatch(/every request merged into it/);
    expect(engine.doc.reads?.[0]?.inputs).toEqual([{ name: "request", type: { dataTypeId: "dt-request" } }]); // untouched
    // A follow-only fill queues nothing (no input was filled).
    expect(engine.pending.map((i) => `${i.templateId}:${i.target}`)).toEqual(pendingBefore);
    // Fill-empty-only still governs the follow: a second set is refused, not silently ignored.
    engine.revisitRead("m-get-supporters");
    drainUntil(engine, "T16", "m-get-supporters");
    expect(() => engine.answer({ arm: "fill", inputFollows: { ...follow, transitive: false } })).toThrow(/already carries a follow/);
    // A description-only reword is still legal at that same seat.
    engine.answer({ arm: "fill", description: "reworded again" });
    expect(engine.doc.reads?.[0]?.description).toBe("reworded again");
    expect(engine.doc.reads?.[0]?.inputFollows).toEqual(follow);
  });

  it("C: the door's original fill (an empty input) still works, and a follow may ride the same fill once the input is known", () => {
    const { engine } = declare({ readId: "m-get-supporters", name: "getSupporters", returns: { dataTypeId: "dt-support", list: true }, answeredBy: { contract: "declared" } });
    engine.revisitRead("m-get-supporters");
    drainUntil(engine, "T16", "m-get-supporters");
    // Without a record input the follow has nothing to start from — refused even at the door.
    expect(() => engine.answer({ arm: "fill", inputFollows: follow })).toThrow(/relative to a record-typed caller parameter/);
    engine.answer({ arm: "fill", inputs: [{ name: "request", type: { dataTypeId: "dt-request" } }], inputFollows: follow });
    expect(engine.doc.reads?.[0]?.inputs).toEqual([{ name: "request", type: { dataTypeId: "dt-request" } }]);
    expect(engine.doc.reads?.[0]?.inputFollows).toEqual(follow);
  });

  it("B: T9 offers a reference and a list of references to EVERY type, the one being edited included, and writes the list kind", () => {
    const t9Snapshot: EngineSnapshot = JSON.parse(JSON.stringify(demandSnapshot)) as EngineSnapshot;
    t9Snapshot.doc.dataTypes![0]!.fields = [{ name: "title", type: "text", required: true }];
    t9Snapshot.worklist = { items: [{ templateId: "T9", target: "dt-request", answerId: "a1", seq: 0 }], seqCounter: 1, chain: "a1" };
    const engine = Engine.load(t9Snapshot);
    const q = expectAsk(engine, "T9", "dt-request");
    // The menu is ten fixed rows; which type is the which-type card's, listing every type.
    expect(q.choices!.map((x) => x.label)).toContain("A reference to another data type");
    expect(q.choices!.map((x) => x.label)).toContain("A list of references to another data type");
    const which = q.run!([{ fieldName: "mergedFrom" }, { fieldType: "list-of-reference" }]);
    if (!("card" in which)) throw new Error("the run finished before the which-type card");
    const rows = which.card.controls.flatMap((c) => (c.kind === "choice" ? c.sections.flatMap((s) => s.options) : []));
    expect(rows.map((o) => [o.label, o.value])).toEqual(
      expect.arrayContaining([["Request", "dt-request"], ["Support", "dt-support"]]),
    );
    expect(rows.find((o) => o.value === "dt-request")?.secondLine).toBe("another one of these");
    engine.answer({ fieldName: "mergedFrom", required: false, fieldType: "list-of-reference", refTarget: "dt-request" });
    expect(engine.doc.dataTypes?.[0]?.fields.at(-1)).toEqual({ name: "mergedFrom", type: "list-of-reference", refTarget: "dt-request", required: false });
    // No sub-flow: the loop simply re-offers (like a reference), nothing else queued.
    expectAsk(engine, "T9", "dt-request");
  });

  it("E(1): a written type whose only beyond-self read an EXTERNAL contract answers is exempt from T14 and from the emission hole", () => {
    const external = declare({
      readId: "read-timeline", returns: { dataTypeId: "dt-support", list: true },
      answeredBy: { contract: "external", servedBy: "did:web:api.example", method: "com.example.getSupports" },
    }).engine;
    expect(external.pending.some((i) => i.templateId === "T14")).toBe(false);
    expect(external.holes().some((h) => h.path.includes("mergeIdentity"))).toBe(false);
    // The same read under a DECLARED contract still asks the identity question and holds the hole open.
    const declared = declare({ readId: "m-supports", returns: { dataTypeId: "dt-support", list: true }, answeredBy: { contract: "declared" } }).engine;
    expect(declared.pending.some((i) => i.templateId === "T14" && i.target === "dt-support")).toBe(true);
    expect(declared.holes()).toContainEqual(
      expect.objectContaining({
        path: ["dataTypes", declared.doc.dataTypes!.findIndex((t) => t.id === "dt-support"), "mergeIdentity"],
        sentence: "This data type is shared with other people, and it does not say yet how their copies of a record are told apart.",
      }),
    );
  });
});

describe("typed inputs (DQ-69 + DQ-70, ruled together 2026-09-04): two sources, the multi-type return, the per-row facet, the declared sort", () => {
  /**
   * #25 in miniature: Resource and Idea (each with a division and a createdAt), Helped
   * pointing at both, a Settings singleton with the default division; one gathered feed
   * read (r1), the two post forms (r2, r5), the mark (r6), a division picker (r3, do-ui)
   * and the settings form (r4). r2/r4/r5/r6 arrive attached so the read's chain leads.
   */
  const division = () => ({ name: "division", type: "enum" as const, required: true, values: ["anxiety", "grief", "general"] });
  const communitySnapshot: EngineSnapshot = {
    doc: {
      appspec: "0",
      app: { name: "Community" },
      archetype: "mixed",
      answers: [{ id: "a1", text: "browse a division" }],
      requirements: [
        { id: "r1", type: "read", answerIds: ["a1"], description: "browse a division's resources and ideas, newest first, with helped counts" },
        { id: "r2", type: "do-data", answerIds: ["a1"], description: "post a resource", dataTypeIds: ["dt-resource"] },
        { id: "r3", type: "do-ui", answerIds: ["a1"], description: "pick a division to browse" },
        { id: "r4", type: "do-data", answerIds: ["a1"], description: "set my default division", dataTypeIds: ["dt-settings"] },
        { id: "r5", type: "do-data", answerIds: ["a1"], description: "post an idea", dataTypeIds: ["dt-idea"] },
        { id: "r6", type: "do-data", answerIds: ["a1"], description: "mark a post helped", dataTypeIds: ["dt-helped"] },
      ],
      dataTypes: [
        { id: "dt-resource", name: "Resource", cardinality: "collection", source: "new",
          fields: [{ name: "title", type: "text", required: true }, { name: "type", type: "enum", required: true, values: ["book", "app"] }, division(), { name: "createdAt", type: "date", required: true }] },
        { id: "dt-idea", name: "Idea", cardinality: "collection", source: "new",
          fields: [{ name: "body", type: "text", required: true }, division(), { name: "createdAt", type: "date", required: true }] },
        { id: "dt-helped", name: "Helped", cardinality: "collection", source: "new",
          fields: [{ name: "resource", type: "reference", required: false, refTarget: "dt-resource" }, { name: "idea", type: "reference", required: false, refTarget: "dt-idea" }] },
        { id: "dt-settings", name: "Settings", cardinality: "singleton", source: "new",
          fields: [{ name: "defaultDivision", type: "enum", required: true, values: ["anxiety", "grief", "general"] }, { name: "nickname", type: "text", required: false }, { name: "mood", type: "enum", required: false, values: ["up", "down"] }] },
      ],
      components: [],
      views: [],
    },
    session: {
      pendingClassifications: [],
      answerZero: [],
      skippedData: [],
      asked: ["T5:r1", "T4:r2", "T4:r3", "T4:r4", "T4:r5", "T4:r6", "T17:dt-resource", "T17:dt-idea", "T17:dt-helped", "T17:dt-settings"],
      generationRequested: false,
    },
    worklist: { items: [{ templateId: "T6", target: "r1", answerId: "a1", seq: 0 }], seqCounter: 1, chain: "a1" },
  };
  const groups = [
    { componentId: "c-feed", name: "division feed", requirementIds: ["r1"] },
    { componentId: "c-resource-form", name: "post a resource", requirementIds: ["r2"] },
    { componentId: "c-picker", name: "division picker", requirementIds: ["r3"] },
    { componentId: "c-settings", name: "settings", requirementIds: ["r4"] },
    { componentId: "c-idea-form", name: "post an idea", requirementIds: ["r5"] },
    { componentId: "c-mark", name: "mark helped", requirementIds: ["r6"] },
  ];
  /** Drive to the read question, then answer it; returns the engine and the question as presented. */
  const declare = (payload: unknown, t15: unknown = { groups }) => {
    const engine = Engine.load(communitySnapshot);
    expectAsk(engine, "T6", "r1");
    engine.answer({ choice: "existing", dataTypeId: "dt-resource" });
    expectAsk(engine, "T6", "r1");
    engine.answer({ choice: "existing", dataTypeId: "dt-idea" });
    expectAsk(engine, "T6", "r1");
    engine.answer({ choice: "existing", dataTypeId: "dt-helped" });
    expectAsk(engine, "T6", "r1");
    engine.answer({ choice: "nothing-else", readFrom: "network" });
    expectAsk(engine, "T15", "r1");
    engine.answer(t15);
    const q = expectAsk(engine, "T16", "r1");
    engine.answer(payload);
    return { engine, q };
  };
  /** Answer the chain's remaining questions generically until the named one is on the floor. */
  const drainUntil = (engine: Engine, templateId: string, target: string, t12Inputs?: Record<string, unknown>) => {
    for (let n = 0; n < 30; n++) {
      const q = engine.nextQuestion();
      if (q === undefined) throw new Error(`quiescent before ${templateId}:${target}`);
      if (q.templateId === templateId && q.target === target) return q;
      if (q.templateId === "T14") engine.answer({ collaborate: false });
      else if (q.templateId === "T12") {
        const extra = t12Inputs?.[q.target!] !== undefined ? { inputs: t12Inputs[q.target!] } : {};
        if (q.target === "c-picker") engine.answer({ realization: "open", description: "a division picker", acceptAsTerminal: true, ...extra });
        else engine.answer({ realization: "componentType", componentType: q.target === "c-feed" ? "list" : "form", ...extra });
      } else if (q.templateId === "T11") engine.answer({ species: "drill-down", open: false });
      else if (q.templateId === "T20") engine.answer({ decision: "split", views: [] });
      else throw new Error(`unexpected ${q.templateId}:${q.target ?? ""} while draining`);
    }
    throw new Error(`never reached ${templateId}:${target}`);
  };
  const returns = { dataTypeIds: ["dt-resource", "dt-idea"], list: true };
  const divisionInput = { name: "division", type: { field: { dataTypeId: "dt-resource", field: "division" } } };
  const startsFromSettings = { dataTypeId: "dt-settings", field: "defaultDivision" };
  const base = { readId: "m-feed", name: "getDivisionFeed", returns, answeredBy: { contract: "declared" } };
  const feed = {
    ...base,
    inputs: [{ ...divisionInput, startsFrom: startsFromSettings }],
    rowFacet: { dataTypeId: "dt-helped", count: true, authors: true },
    orderBy: { field: "createdAt", direction: "desc" },
  };

  it("declares the whole #25 feed in one answer: a typed input with its starting source, a multi-type return, a per-row facet and a sort; the render needs no bindings.union", () => {
    const { engine, q } = declare(feed);
    expect(engine.doc.reads).toEqual([{ id: "m-feed", name: "getDivisionFeed", returns, inputs: feed.inputs, rowFacet: feed.rowFacet, orderBy: feed.orderBy, from: "network", answeredBy: { contract: "declared" } }]);
    expect(engine.doc.components.find((c) => c.id === "c-feed")?.bindings.readIds).toEqual(["m-feed"]);
    expect(engine.doc.components.find((c) => c.id === "c-feed")?.bindings.union).toBeUndefined();
    // T14 fires for EVERY written returned type (same rule, plural) — and not for the facet's type.
    const t14s = engine.pending.filter((i) => i.templateId === "T14").map((i) => i.target);
    expect(t14s).toEqual(expect.arrayContaining(["dt-resource", "dt-idea"]));
    expect(t14s).not.toContain("dt-helped");
    // The screen: the ruling's groups precede the scope's; the parameter candidates are FIXED-VALUE fields only (point 8).
    const labels = q.groups!.map((g) => g.label.split(" ")[0]);
    expect(labels.slice(0, 4)).toEqual(["Returns", "Per-row", "Caller", "Starting"]);
    const params = q.groups!.find((g) => g.label.startsWith("Caller parameters"))!.choices;
    expect(params).toContain("input field: dt-resource.division");
    expect(params).toContain("input field: dt-resource.type");
    expect(params).toContain("input field: dt-helped.resource");
    expect(params).toContain("input record: dt-resource");
    expect(params.some((c) => c.endsWith(".title") || c.endsWith(".body") || c.endsWith(".createdAt") || c.endsWith(".nickname"))).toBe(false);
    // Starting sources: the singleton's fixed-value fields only.
    expect(q.groups!.find((g) => g.label.startsWith("Starting sources"))!.choices).toEqual(["starts from: dt-settings.defaultDivision", "starts from: dt-settings.mood"]);
    expect(q.groups!.find((g) => g.label.startsWith("Per-row"))!.choices).toEqual(["row facet: dt-helped pointing at dt-resource / dt-idea (count / authors)"]);
    for (const g of q.groups!) for (const c of g.choices) expect(q.choices!.map((x) => x.label)).toContain(c);
  });

  it("accepts every input type and both starting-source forms where they fit, and the old single `input` key is refused by name", () => {
    const accepted = (inputs: unknown) => declare({ ...base, inputs }).engine.doc.reads![0]!.inputs;
    expect(accepted([{ name: "post", type: { dataTypeId: "dt-resource" } }])).toHaveLength(1);
    expect(accepted([{ name: "size", type: { enum: ["sm", "md", "lg"] }, startsFrom: { constant: "md" } }])).toHaveLength(1);
    expect(accepted([{ ...divisionInput, startsFrom: { constant: "general" } }])).toHaveLength(1);
    expect(accepted([{ name: "mood", type: { enum: ["up", "down", "flat"] }, startsFrom: { dataTypeId: "dt-settings", field: "mood" } }])).toHaveLength(1);
    // A read may declare several, each named once.
    expect(accepted([{ name: "post", type: { dataTypeId: "dt-resource" } }, divisionInput])).toHaveLength(2);
    expect(() => declare({ ...base, input: { dataTypeId: "dt-resource" } })).toThrow(/single `input` slot is gone/);
    expect(() => declare({ ...base, inputs: [divisionInput, divisionInput] })).toThrow(/declared twice/);
    expect(() => declare({ ...base, inputs: [{ name: "", type: { dataTypeId: "dt-resource" } }] })).toThrow(/needs a name/);
    expect(Engine.load(communitySnapshot).doc.reads).toBeUndefined();
  });

  it("refuses a free-text field as a parameter (point 8), an unmodeled type, and an empty or repeating fixed list", () => {
    expect(() => declare({ ...base, inputs: [{ name: "why", type: { field: { dataTypeId: "dt-resource", field: "why" } } }] })).toThrow(/has no field why/);
    expect(() => declare({ ...base, inputs: [{ name: "title", type: { field: { dataTypeId: "dt-resource", field: "title" } } }] })).toThrow(/FIXED-VALUE field.*free text is not a parameter/);
    expect(() => declare({ ...base, inputs: [{ name: "when", type: { field: { dataTypeId: "dt-resource", field: "createdAt" } } }] })).toThrow(/is date/);
    expect(() => declare({ ...base, inputs: [{ name: "place", type: { dataTypeId: "dt-place" } }] })).toThrow(/names no data type dt-place/);
    expect(() => declare({ ...base, inputs: [{ name: "size", type: { enum: [] } }] })).toThrow(/at least one value/);
    expect(() => declare({ ...base, inputs: [{ name: "size", type: { enum: ["sm", "sm"] } }] })).toThrow(/distinct/);
  });

  it("type-checks the starting source against the input's type and refuses every mismatch by name", () => {
    const withStart = (input: unknown) => declare({ ...base, inputs: [input] });
    // A constant must be a legal value; a record is never a constant.
    expect(() => withStart({ ...divisionInput, startsFrom: { constant: "cooking" } })).toThrow(/not one of its legal values \[anxiety \| grief \| general\]/);
    expect(() => withStart({ name: "post", type: { dataTypeId: "dt-resource" }, startsFrom: { constant: "x" } })).toThrow(/record identity, not a value/);
    // A saved field: singleton only; must exist; kind and value set must fit.
    expect(() => withStart({ ...divisionInput, startsFrom: { dataTypeId: "dt-idea", field: "division" } })).toThrow(/must name a field of a SINGLETON type .* dt-idea is a collection/);
    expect(() => withStart({ ...divisionInput, startsFrom: { dataTypeId: "dt-settings", field: "defaultKind" } })).toThrow(/dt-settings has no field defaultKind/);
    expect(() => withStart({ ...divisionInput, startsFrom: { dataTypeId: "dt-settings", field: "nickname" } })).toThrow(/must be an enum field.*nickname is text/);
    expect(() => withStart({ ...divisionInput, startsFrom: { dataTypeId: "dt-settings", field: "mood" } })).toThrow(/can hold \[up \| down\], which dt-resource.division cannot/);
    expect(() => withStart({ name: "size", type: { enum: ["sm", "md"] }, startsFrom: { dataTypeId: "dt-settings", field: "mood" } })).toThrow(/can hold \[up \| down\], which the input's list does not include/);
    expect(() => withStart({ name: "post", type: { dataTypeId: "dt-resource" }, startsFrom: startsFromSettings })).toThrow(/must be a reference field to dt-resource/);
    expect(() => withStart({ ...divisionInput, startsFrom: { dataTypeId: "dt-nope", field: "x" } })).toThrow(/startsFrom names no data type dt-nope/);
  });

  it("refuses the ill-formed multi-type return, facet and sort by name", () => {
    // (a) one id, an unmodeled id, list:false.
    expect(() => declare({ ...base, returns: { dataTypeIds: ["dt-resource"], list: true } })).toThrow(/at least two distinct types/);
    expect(() => declare({ ...base, returns: { dataTypeIds: ["dt-resource", "dt-nope"], list: true } })).toThrow(/no data type dt-nope/);
    expect(() => declare({ ...base, returns: { dataTypeIds: ["dt-resource", "dt-idea"], list: false } })).toThrow(/always a list/);
    // (b) the facet: on a derived read; without a returns; a singleton; a type that points at only ONE returned type; nothing carried.
    const facet = feed.rowFacet;
    expect(() => declare({ ...base, derived: true, derivesFrom: [{ dataTypeId: "dt-resource", from: "network" }], rowFacet: facet })).toThrow(/collect's slot/);
    expect(() => declare({ ...base, returns: undefined, rowFacet: facet })).toThrow(/needs a declared returns/);
    expect(() => declare({ ...base, rowFacet: { dataTypeId: "dt-settings", count: true } })).toThrow(/is a singleton/);
    expect(() => declare({ ...base, returns: { dataTypeIds: ["dt-resource", "dt-settings"], list: true }, rowFacet: facet })).toThrow(/no reference .* pointing at returned type dt-settings/);
    expect(() => declare({ ...base, rowFacet: { dataTypeId: "dt-helped" } })).toThrow(/count and\/or authors/);
    // (c) the sort: a field one returned type lacks; a bad direction; on a derived read.
    expect(() => declare({ ...base, orderBy: { field: "title", direction: "desc" } })).toThrow(/returned type dt-idea has no field title/);
    expect(() => declare({ ...base, orderBy: { field: "createdAt", direction: "newest" } })).toThrow(/direction must be/);
    expect(() => declare({ ...base, derived: true, derivesFrom: [{ dataTypeId: "dt-resource", from: "network" }], orderBy: feed.orderBy })).toThrow(/orderBy rides a collect/);
    // The single-type forms are untouched, and a sort on one type checks that type alone.
    const single = declare({ ...base, returns: { dataTypeId: "dt-resource", list: true }, orderBy: { field: "title", direction: "asc" } }).engine;
    expect(single.doc.reads![0]!.orderBy).toEqual({ field: "title", direction: "asc" });
  });

  it("the live source (T11 species B) names the input it fills, leaves a bare edge where it names none, and type-checks a control's own input", () => {
    // The picker's own input starts from the same saved field (setting → picker's start → feed's live value).
    const pickerInputs = [{ ...divisionInput, startsFrom: startsFromSettings }];
    const { engine } = declare(feed);
    const t11 = drainUntil(engine, "T11", "c-picker", { "c-picker": pickerInputs });
    expect(t11.note).toBeUndefined(); // species B, routed at the do-ui group (DQ-58(b))
    expect(engine.doc.components.find((c) => c.id === "c-picker")?.inputs).toEqual(pickerInputs);
    expect(() => engine.answer({ species: "input-to-read", readComponentId: "c-feed", input: "kind" })).toThrow(/declares no input kind \(it declares division\)/);
    expect(() => engine.answer({ species: "input-to-read", readComponentId: "c-nope", input: "division" })).toThrow(/no component c-nope/);
    engine.answer({ species: "input-to-read", readComponentId: "c-feed", input: "division" });
    expect(engine.doc.components.find((c) => c.id === "c-picker")?.parameterizes).toEqual({ target: "c-feed", input: "division" });
    // Naming none leaves the bare edge, a narrowing on screen, though the target declares an input (ruled 2026-12-11).
    const bare = declare(feed).engine;
    drainUntil(bare, "T11", "c-picker", { "c-picker": pickerInputs });
    bare.answer({ species: "input-to-read", readComponentId: "c-feed" });
    expect(bare.doc.components.find((c) => c.id === "c-picker")?.parameterizes).toBe("c-feed");
    // A control whose own input is a DIFFERENT type cannot fill this one.
    const other = declare(feed).engine;
    drainUntil(other, "T11", "c-picker", { "c-picker": [{ name: "division", type: { field: { dataTypeId: "dt-idea", field: "division" } } }] });
    expect(() => other.answer({ species: "input-to-read", readComponentId: "c-feed", input: "division" })).toThrow(/not the type of c-feed's input division/);
    // A component's own input may not shadow an input of a read it binds.
    const clash = declare(feed).engine;
    expect(() => drainUntil(clash, "T11", "c-picker", { "c-feed": [divisionInput] })).toThrow(/already an input of a read this component binds/);
    // A view may declare typed inputs too, with the same checks.
    const viewed = declare(feed).engine;
    drainUntil(viewed, "T20", "c-feed");
    expect(() => viewed.answer({ decision: "split", views: [{ id: "v-division", name: "division", componentIds: ["c-feed"], inputs: [{ name: "division", type: { field: { dataTypeId: "dt-resource", field: "title" } } }] }] })).toThrow(/view v-division: input division: a field-value input/);
    viewed.answer({ decision: "split", views: [{ id: "v-division", name: "division", componentIds: ["c-feed"], inputs: [divisionInput] }] });
    expect(viewed.doc.views[0]?.inputs).toEqual([divisionInput]);
  });

  it("refuses a form that stores something as a live source — at T15's wire arm and at T11 (DQ-70's bug, fixed)", () => {
    // The settings form as the wire's input end: the DQ-70 reproduction, now refused by name.
    expect(() => declare(feed, { groups, wire: { inputComponentId: "c-settings" } })).toThrow(/T15 wire .*: c-settings stores something \(it realizes do-data r4\) — a live source is a control the reader operates .* startsFrom/);
    expect(() => declare(feed, { groups, wire: { inputComponentId: "c-ghost" } })).toThrow(/no component c-ghost/);
    // A wire whose input end IS a do-ui piece is accepted, as before.
    const wired = declare(feed, { groups, wire: { inputComponentId: "c-picker" } }).engine;
    expect(wired.pending.some((i) => i.templateId === "T11" && i.target === "c-picker")).toBe(true);
    // At T11 itself: a species-B question that somehow reaches a do-data piece is refused too.
    const { engine } = declare(feed);
    drainUntil(engine, "T11", "c-picker");
    engine.answer({ species: "drill-down", open: false });
    const snap = engine.save();
    snap.worklist.items.unshift({ templateId: "T11", target: "c-settings", routed: true, answerId: "a1", seq: -1 });
    const seeded = Engine.load(snap);
    expectAsk(seeded, "T11", "c-settings");
    expect(() => seeded.answer({ species: "input-to-read", readComponentId: "c-feed", input: "division" })).toThrow(/c-settings stores something/);
    // A component with no do-ui requirement at all is refused as well.
    const bare: EngineSnapshot = JSON.parse(JSON.stringify(snap)) as EngineSnapshot;
    bare.worklist.items[0] = { templateId: "T11", target: "c-feed", routed: true, answerId: "a1", seq: -1 };
    const bareEngine = Engine.load(bare);
    expectAsk(bareEngine, "T11", "c-feed");
    expect(() => bareEngine.answer({ species: "input-to-read", readComponentId: "c-feed", input: "division" })).toThrow(/realizes no do-ui requirement/);
  });

  it("the revisit door adds an input the read lacks (with its starting source) and sets an absent starting source on a declared one — never an edit", () => {
    // #24's shape: the board read declared its kind input before the Settings singleton existed.
    const { engine } = declare({ ...base, inputs: [divisionInput], description: "the feed" });
    engine.revisitRead("m-feed");
    const door = drainUntil(engine, "T16", "m-feed");
    expect(door.prompt).toMatch(/add a caller input it does not declare yet .* set a starting source on an input that has none/);
    // Editing the other slots is not this door's business.
    expect(() => engine.answer({ arm: "fill", returns: { dataTypeId: "dt-idea", list: true } })).toThrow(/does not edit a read's returns/);
    expect(() => engine.answer({ arm: "fill", rowFacet: feed.rowFacet })).toThrow(/does not edit a read's rowFacet/);
    expect(() => engine.answer({ arm: "fill", orderBy: feed.orderBy })).toThrow(/does not edit a read's orderBy/);
    // A starting source on an unknown input, or a mistyped one, is refused at the door as at authoring.
    expect(() => engine.answer({ arm: "fill", starts: [{ input: "kind", startsFrom: startsFromSettings }] })).toThrow(/declares no input kind/);
    expect(() => engine.answer({ arm: "fill", starts: [{ input: "division", startsFrom: { dataTypeId: "dt-settings", field: "nickname" } }] })).toThrow(/must be an enum field/);
    const pendingBefore = engine.pending.map((i) => `${i.templateId}:${i.target}`);
    engine.answer({ arm: "fill", starts: [{ input: "division", startsFrom: startsFromSettings }], description: "the feed, opening on my default division" });
    expect(engine.doc.reads![0]!.inputs).toEqual([{ ...divisionInput, startsFrom: startsFromSettings }]);
    expect(engine.doc.reads![0]!.description).toBe("the feed, opening on my default division");
    // Setting a starting source queues nothing (no live source is implied).
    expect(engine.pending.map((i) => `${i.templateId}:${i.target}`)).toEqual(pendingBefore);
    // Set-when-absent: a second starting source on the same input is refused; so is re-declaring the input.
    engine.revisitRead("m-feed");
    drainUntil(engine, "T16", "m-feed");
    expect(() => engine.answer({ arm: "fill", starts: [{ input: "division", startsFrom: { constant: "general" } }] })).toThrow(/already starts from/);
    expect(() => engine.answer({ arm: "fill", inputs: [divisionInput] })).toThrow(/already declares an input division/);
    // A NEW input may still be added beside the declared one, with its starting source in the same entry.
    engine.answer({ arm: "fill", inputs: [{ name: "size", type: { enum: ["sm", "lg"] }, startsFrom: { constant: "sm" } }] });
    expect(engine.doc.reads![0]!.inputs!.map((i) => i.name)).toEqual(["division", "size"]);
  });

  it("a follow names which record input it is relative to when the read declares several", () => {
    const supportSnapshot: EngineSnapshot = JSON.parse(JSON.stringify(communitySnapshot)) as EngineSnapshot;
    supportSnapshot.doc.dataTypes![0]!.fields.push({ name: "mergedInto", type: "reference", required: false, refTarget: "dt-resource" }, { name: "mergedFrom", type: "list-of-reference", required: false, refTarget: "dt-resource" });
    const two = [{ name: "post", type: { dataTypeId: "dt-resource" } }, { name: "other", type: { dataTypeId: "dt-idea" } }];
    const follow = { field: "mergedFrom", transitive: true, reciprocal: "mergedInto" };
    const engineOf = (payload: unknown) => {
      const engine = Engine.load(supportSnapshot);
      expectAsk(engine, "T6", "r1");
      engine.answer({ choice: "existing", dataTypeId: "dt-resource" });
      expectAsk(engine, "T6", "r1");
      engine.answer({ choice: "nothing-else", readFrom: "network" });
      expectAsk(engine, "T15", "r1");
      engine.answer({ groups });
      expectAsk(engine, "T16", "r1");
      engine.answer(payload);
      return engine;
    };
    const single = { readId: "m-related", returns: { dataTypeId: "dt-resource", list: true }, answeredBy: { contract: "declared" } };
    expect(() => engineOf({ ...single, inputs: two, inputFollows: follow })).toThrow(/several record-typed inputs \(post, other\) — name which one/);
    expect(() => engineOf({ ...single, inputs: two, inputFollows: { ...follow, input: "other" } })).toThrow(/dt-idea has no field mergedFrom/);
    expect(() => engineOf({ ...single, inputs: [divisionInput], inputFollows: { ...follow, input: "division" } })).toThrow(/not a record — only a record-typed input has links to follow/);
    const ok = engineOf({ ...single, inputs: two, inputFollows: { ...follow, input: "post" } });
    expect(ok.doc.reads![0]!.inputFollows).toEqual({ ...follow, input: "post" });
    // The one-record case still needs no name.
    expect(engineOf({ ...single, inputs: [two[0]], inputFollows: follow }).doc.reads![0]!.inputFollows).toEqual(follow);
  });
});
