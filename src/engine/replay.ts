/**
 * The replay harness — C4 step 3, milestone 3 (`builder/README.md` in appspec-design).
 *
 * A completed example's session, reconstructed as a script of answers, is run through the
 * real engine; the harness asserts at every step that the engine asks exactly the expected
 * question, and hands back the emitted document next to the committed fixture for the
 * final comparison. The three scaffolding concerns the plan names:
 *
 * - **Answer scripts asserting the expected question at each step.** A script is a flat
 *   list of steps: each `ask` step names the invocation it expects (`templateId` +
 *   `target`) and carries the answer to give; `event` steps replay the user events the
 *   engine models outside the ask/answer loop (a new line of thought, the generation
 *   request, the DQ-52 revisit of a type's fields, the DQ-57 combine of two placed
 *   components, the DQ-60 revisit of a declared read's empty input). A step that meets the
 *   wrong question
 *   — or a quiescent engine — fails with
 *   the step number, both invocations, and the pending queue, so an ordering drift reads
 *   directly against the DQ-50 invariants.
 * - **Id injection.** Needs no machinery: the engine makes the id of every new item whose
 *   answer or event carries none (`schema/v0.md` § Validity, *Ids*), and uses the id when
 *   one is given. A script gives the fixture's hand-chosen ids in the answer payloads (T2's
 *   answer id, T3.5's requirement ids, T8's type id, T15's component ids, …) and on the
 *   DQ-57 combine event (its optional `id`), so DQ-51's pair-by-id comparison holds
 *   against the committed fixture.
 * - **Structural compare, not byte-equal.** Committed fixtures carry hand-authored
 *   annotation keys (`"//"`-prefixed — transcription note 3) the engine can't reproduce;
 *   `stripAnnotations` removes them at every depth. Key order is ignored by object
 *   equality itself. Top-level node-array order is non-normative (DQ-51, 2026-08-02):
 *   committed fixtures are hand-arranged for readability while a session emits creation
 *   order, so `sortNodeArrays` pairs those nodes by id on both sides — `answers` excepted
 *   (the chronological capture record), and every nested array kept (render order,
 *   `fields[]`, contentNodes, nav lists are declared order). `replayFixture` returns
 *   `{ emitted, expected }` for the caller's deep-equal (vitest's `toEqual` gives the
 *   diff), after enforcing the per-step assertions and end-of-script quiescence itself.
 *
 * The fixtures have no `app.author` (it is driver-supplied at emission, never asked), so
 * emission is compared authorless.
 */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { AppSpec, DataType, Field } from "../types/appspec";
import type { TemplateId } from "../templates";
import { Engine, type AskedQuestion } from "./engine";

// ---------------------------------------------------------------------------
// Script shape
// ---------------------------------------------------------------------------

/** The invocation an `ask` step expects the engine to dispatch. */
export interface ExpectedQuestion {
  templateId: TemplateId;
  target?: string;
}

export type ReplayStep =
  /** Expect this exact question, then answer it. */
  | { expect: ExpectedQuestion; answer: unknown }
  /** Expect this exact question, then skip it (`Engine.skip`). */
  | { expect: ExpectedQuestion; skip: true }
  /** Replay a user event (the engine's out-of-loop entry points). */
  | { event: "new-line-of-thought" | "request-generation" }
  /** The DQ-52 evolution event: re-open an existing type's field loop. */
  | { event: "revisit-fields"; dataTypeId: string }
  /** The DQ-57 evolution event: wrap two placed components in a first-party group. */
  | { event: "combine-components"; firstId: string; secondId: string; name?: string; id?: string }
  /** The DQ-60 evolution event (was revisit-method): re-open a declared read to fill its empty input slot. */
  | { event: "revisit-read"; readId: string };

/** A step-level failure: the wrong question, or quiescence where a question was due. */
export class ReplayError extends Error {
  /** 1-based index of the failing step. */
  readonly step: number;

  constructor(step: number, message: string) {
    super(`step ${step}: ${message}`);
    this.name = "ReplayError";
    this.step = step;
  }
}

// ---------------------------------------------------------------------------
// Running a script
// ---------------------------------------------------------------------------

function describeInvocation(templateId: string, target?: string): string {
  return `${templateId}:${target ?? ""}`;
}

function describeState(engine: Engine, q: AskedQuestion): string {
  const pending = engine.pending.map((i) => describeInvocation(i.templateId, i.target));
  return `the engine asks ${describeInvocation(q.templateId, q.target)} ("${q.title}") — pending: [${pending.join(", ")}]`;
}

/**
 * Run a script against an engine (a fresh session by default; pass an `Engine.load`ed one
 * to replay from mid-state). Every `ask` step must meet exactly its expected question.
 */
export function runScript(steps: readonly ReplayStep[], engine: Engine = Engine.start()): Engine {
  steps.forEach((step, i) => {
    if ("event" in step) {
      if (step.event === "new-line-of-thought") engine.newLineOfThought();
      else if (step.event === "revisit-fields") engine.revisitFields(step.dataTypeId);
      else if (step.event === "combine-components")
        engine.combineComponents(step.firstId, step.secondId, step.name, step.id);
      else if (step.event === "revisit-read") engine.revisitRead(step.readId);
      else engine.requestGeneration();
      return;
    }
    const q = engine.nextQuestion();
    const expected = describeInvocation(step.expect.templateId, step.expect.target);
    if (q === undefined) {
      throw new ReplayError(i + 1, `expected ${expected} but the engine is quiescent`);
    }
    if (q.templateId !== step.expect.templateId || q.target !== step.expect.target) {
      throw new ReplayError(i + 1, `expected ${expected} but ${describeState(engine, q)}`);
    }
    if ("skip" in step) engine.skip();
    else engine.answer(step.answer);
  });
  return engine;
}

/** A finished session must be drained — anything still asking is named, not swallowed. */
export function assertQuiescent(engine: Engine): void {
  const q = engine.nextQuestion();
  if (q !== undefined) {
    throw new Error(`expected quiescence after the last step, but ${describeState(engine, q)}`);
  }
}

// ---------------------------------------------------------------------------
// Fixtures + structural compare
// ---------------------------------------------------------------------------

/** Read a committed fixture by basename (e.g. `"01-grocery-list-single-user"`), verbatim. */
export function loadFixture(name: string): AppSpec {
  const path = fileURLToPath(new URL(`../../fixtures/${name}.appspec.json`, import.meta.url));
  return JSON.parse(readFileSync(path, "utf8")) as AppSpec;
}

/**
 * Deep-copy `value` with every `"//"`-prefixed annotation key removed (transcription
 * note 3: hand-authored, the engine never emits them). The input is not touched.
 */
export function stripAnnotations<T>(value: T): T {
  if (Array.isArray(value)) return value.map(stripAnnotations) as T;
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => !key.startsWith("//"))
        .map(([key, v]) => [key, stripAnnotations(v)]),
    ) as T;
  }
  return value;
}

/**
 * Copy `spec` with the top-level node arrays sorted by id — the DQ-51 comparison rule
 * (node-array order is non-normative; nodes pair by id) — every data type's field
 * definitions sorted by name at both levels — the DQ-54 rule (field-definition order is
 * authoring order only; fields map to lexicon named properties, so comparison pairs them
 * by name; DQ-15's "positional" is about STORED sub-object instances, never present
 * here) — and every id-reference array sorted — the DQ-55 rule (a component's `bindings`
 * arrays and a requirement's edge arrays are SETS; a session emits formation order with
 * DQ-53 joins appended, fixtures hand-arrange, so comparison pairs members by id).
 * `answers` keeps capture order; the genuinely consumed nested arrays (a view's
 * `componentIds`, nav lists, contentNodes, ordered slot fills) keep theirs.
 */
export function sortNodeArrays(spec: AppSpec): AppSpec {
  const byId = <T extends { id: string }>(nodes: readonly T[]): T[] =>
    [...nodes].sort((a, b) => a.id.localeCompare(b.id));
  const byName = <T extends { name: string }>(items: readonly T[]): T[] =>
    [...items].sort((a, b) => a.name.localeCompare(b.name));
  const sortedIds = (members: readonly string[]): string[] =>
    [...members].sort((a, b) => a.localeCompare(b));
  const sortFieldDefs = (t: DataType): DataType => ({
    ...t,
    fields: byName(t.fields).map(
      (f): Field => (f.type === "object-list" ? { ...f, fields: byName(f.fields) } : f),
    ),
  });
  return {
    ...spec,
    requirements: byId(spec.requirements).map((r) => ({
      ...r,
      answerIds: sortedIds(r.answerIds),
      ...(r.dataTypeIds !== undefined ? { dataTypeIds: sortedIds(r.dataTypeIds) } : {}),
      ...(r.readIds !== undefined ? { readIds: sortedIds(r.readIds) } : {}),
    })),
    ...(spec.dataTypes !== undefined ? { dataTypes: byId(spec.dataTypes).map(sortFieldDefs) } : {}),
    ...(spec.reads !== undefined ? { reads: byId(spec.reads) } : {}),
    ...(spec.methods !== undefined ? { methods: byId(spec.methods) } : {}),
    components: byId(spec.components).map((c) => ({
      ...c,
      bindings: {
        ...c.bindings,
        ...(c.bindings.requirementIds !== undefined
          ? { requirementIds: sortedIds(c.bindings.requirementIds) }
          : {}),
        ...(c.bindings.dataTypeIds !== undefined
          ? { dataTypeIds: sortedIds(c.bindings.dataTypeIds) }
          : {}),
        ...(c.bindings.readIds !== undefined ? { readIds: sortedIds(c.bindings.readIds) } : {}),
      },
    })),
    views: byId(spec.views),
  };
}

/** What `replayFixture` hands the caller for the final deep-equal. */
export interface ReplayResult {
  engine: Engine;
  /** The engine's emission after the script drained (authorless; node arrays id-sorted). */
  emitted: AppSpec;
  /** The committed fixture — annotations stripped, node arrays id-sorted. */
  expected: AppSpec;
}

/**
 * The whole harness in one call: run the script from a fresh session, require quiescence,
 * emit, and pair the emission with the fixture — both sides under the structural-compare
 * rules (annotations stripped, node arrays id-sorted). Per-step mismatches and leftover
 * questions throw here; the final `emitted` ⇄ `expected` comparison is the caller's, so
 * the test framework's diff does the explaining.
 */
export function replayFixture(fixtureName: string, steps: readonly ReplayStep[]): ReplayResult {
  const engine = runScript(steps);
  assertQuiescent(engine);
  return {
    engine,
    emitted: sortNodeArrays(engine.emit()),
    expected: sortNodeArrays(stripAnnotations(loadFixture(fixtureName))),
  };
}
