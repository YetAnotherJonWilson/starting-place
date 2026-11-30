/**
 * The headless driver — C4 step 4 (`builder/README.md` in appspec-design).
 *
 * The engine driven by a NEW app's session — no fixture, no expected-question
 * assertions. Where the replay harness (step 3) checks the engine against a known
 * destination, the driver is the instrument for apps with no destination yet: the
 * engine leads with its next question, the supplier (a script, the `wizard-interviewer`
 * agent, eventually a person) answers, and the session ends in exactly one of three
 * structured outcomes:
 *
 * - **`emitted`** — the engine drained and the document is a self-contained AppSpec.
 * - **`wall`** — the Red analog, reported as data instead of a crash (the step-4
 *   charter). Three kinds:
 *   - `no-legal-answer`: a question is on the floor and none of its options can
 *     express what the app needs (supplier-declared, the need stated in prose);
 *   - `no-question-applies`: the engine is quiescent, part of the app's intent is
 *     still uncaptured, and no user event opens a door to express it
 *     (supplier-declared);
 *   - `incomplete-document`: the engine is quiescent but emission refuses — the flow
 *     ran out of questions before the document was whole (engine-computed holes).
 * - **`abandoned`** — the builder walks away (e.g. the T0 fit framing was honest and
 *   the app is a poor fit). A legitimate finding for the app-list phase, not an error.
 *
 * A wall ends the session. Under the standing block-on-Red discipline it goes to the
 * design repo's `notes/decisions-queue.md` for ratification; the driver's transcript
 * (every question as presented, every answer, every rejection and event) is the
 * context that report needs.
 *
 * Two driver-layer rules:
 *
 * - **A rejected answer never corrupts the session.** The catalog's mutate functions
 *   throw on ruled-out payloads (e.g. a T15 group narrowing outside its requirement's
 *   type set — DQ-64), and the engine has no transaction — so the driver snapshots
 *   before applying and restores on a throw. The rejection lands in the transcript and
 *   the session stays live: the supplier fixes the payload (a harness-mismatch-style
 *   iteration) or declares a wall. User events get the same guard.
 * - **The whole session round-trips through plain JSON** (`state()` / `load()`), so a
 *   session can span processes — the CLI (`cli.ts`) drives one step per invocation.
 */

import type { AppSpec } from "../types/appspec";
import { Engine, type AskedQuestion, type EngineSnapshot } from "../engine/engine";
import { Refusal, type Problem } from "../engine/problems";
import { walkRun } from "../engine/walk-run";
import type { CardAnswer } from "../templates";

// ---------------------------------------------------------------------------
// Events, walls, outcomes, transcript
// ---------------------------------------------------------------------------

/** The engine's out-of-loop user events, as data (the replay harness's event shapes). */
export type DriverEvent =
  | { event: "new-line-of-thought" }
  | { event: "request-generation" }
  | { event: "revisit-fields"; dataTypeId: string }
  /** `id` is the group's id; without one the engine makes it (`schema/v0.md` § Validity, *Ids*). */
  | { event: "combine-components"; firstId: string; secondId: string; name?: string; id?: string }
  | { event: "revisit-read"; readId: string };

export type Wall =
  | { kind: "no-legal-answer"; question: AskedQuestion; need: string }
  | { kind: "no-question-applies"; need: string }
  | { kind: "incomplete-document"; holes: Problem[] };

export type SessionOutcome =
  | { outcome: "emitted"; appspec: AppSpec }
  | { outcome: "wall"; wall: Wall }
  | { outcome: "abandoned"; reason: string };

/** One applied (or refused) step, in order — the session's evidence record. */
export type TranscriptEntry =
  | { step: number; kind: "question"; question: AskedQuestion; answer: unknown }
  | { step: number; kind: "rejected"; question: AskedQuestion; answer: unknown; problems: Problem[] }
  | { step: number; kind: "event"; event: DriverEvent; result?: string }
  | { step: number; kind: "event-rejected"; event: DriverEvent; problems: Problem[] }
  | { step: number; kind: "wall"; wall: Wall }
  | { step: number; kind: "abandoned"; reason: string };

/**
 * An answer/event application result: refusal is an outcome to read, not a crash. A refusal
 * carries `problems`, the list of records (each: about the document or the answer, a path,
 * one sentence).
 */
export type StepResult =
  | { accepted: true; result?: string }
  | { accepted: false; problems: Problem[] };

export type DriverStatus = "active" | "emitted" | "wall" | "abandoned";

/** A transcript entry minus its `step` (distributed over the union; `record` numbers it). */
type EntryBody = TranscriptEntry extends infer T ? (T extends TranscriptEntry ? Omit<T, "step"> : never) : never;

/** The whole session as plain JSON — `DriverSession.load` resumes from it. */
export interface DriverState {
  status: DriverStatus;
  snapshot: EngineSnapshot;
  transcript: TranscriptEntry[];
  wall?: Wall;
  reason?: string;
  appspec?: AppSpec;
}

// ---------------------------------------------------------------------------
// The session
// ---------------------------------------------------------------------------

export class DriverSession {
  private engine: Engine;
  private status: DriverStatus;
  private readonly transcript: TranscriptEntry[];
  private wall: Wall | undefined;
  private reason: string | undefined;
  private appspec: AppSpec | undefined;

  private constructor(engine: Engine, status: DriverStatus, transcript: TranscriptEntry[]) {
    this.engine = engine;
    this.status = status;
    this.transcript = transcript;
  }

  /** A fresh session on the empty document (the engine queues intake: T0, then T1). */
  static start(): DriverSession {
    return new DriverSession(Engine.start(), "active", []);
  }

  /** Resume a session from `state()` output (plain JSON — file, argv, wherever). */
  static load(state: DriverState): DriverSession {
    const session = new DriverSession(Engine.load(state.snapshot), state.status, [...state.transcript]);
    session.wall = state.wall;
    session.reason = state.reason;
    session.appspec = state.appspec;
    return session;
  }

  /** The session as plain JSON (deep-copied; includes the outstanding question). */
  state(): DriverState {
    const state: DriverState = {
      status: this.status,
      snapshot: this.engine.save(),
      transcript: this.transcript,
      ...(this.wall !== undefined ? { wall: this.wall } : {}),
      ...(this.reason !== undefined ? { reason: this.reason } : {}),
      ...(this.appspec !== undefined ? { appspec: this.appspec } : {}),
    };
    return JSON.parse(JSON.stringify(state)) as DriverState;
  }

  /**
   * The question on the floor (dispatching the next one if none is outstanding).
   * Undefined = quiescent — between rounds that is normal (the next move is a user
   * event or `finish`), and never by itself a wall.
   */
  question(): AskedQuestion | undefined {
    this.assertActive();
    return this.engine.nextQuestion();
  }

  /** The engine's pending queue + emission blockers, for status display. */
  peek(): { pending: { templateId: string; target?: string }[]; holes: Problem[] } {
    return {
      pending: this.engine.pending.map((i) => ({
        templateId: i.templateId,
        ...(i.target !== undefined ? { target: i.target } : {}),
      })),
      holes: this.engine.holes(),
    };
  }

  /**
   * Answer the question on the floor. A refusal (a `Refusal`) restores the pre-answer
   * state and returns `accepted: false` — the session stays live either way. Any other
   * error is a bug, not a refusal: the pre-answer state is restored and the error is
   * thrown to the caller, with nothing written to the transcript.
   */
  answer(answer: unknown): StepResult {
    this.assertActive();
    const question = this.engine.nextQuestion();
    if (question === undefined) {
      throw new Error("the engine is quiescent — no question to answer (use an event, or finish)");
    }
    const before = this.engine.save();
    try {
      this.engine.answer(answer);
    } catch (e) {
      this.engine = Engine.load(before);
      if (!(e instanceof Refusal)) throw e;
      const problems = e.problems;
      this.record({ kind: "rejected", question, answer, problems });
      return { accepted: false, problems };
    }
    this.record({ kind: "question", question, answer });
    return { accepted: true };
  }

  /**
   * Answer the question on the floor card by card, as the browser UI does: walks the
   * question's run with the card answers given, in order, and hands the finished answer to
   * `answer`. Throws when the question has no run, or when the card answers given do not
   * finish it exactly.
   */
  answerCards(cardAnswers: readonly CardAnswer[]): StepResult {
    this.assertActive();
    const question = this.engine.nextQuestion();
    if (question === undefined) {
      throw new Error("the engine is quiescent — no question to answer (use an event, or finish)");
    }
    if (question.run === undefined) throw new Error(`${question.templateId} has no cards yet`);
    return this.answer(walkRun(question.run, cardAnswers));
  }

  /** Apply a user event, with the same guard as `answer`: a refusal is returned, any other error thrown, the state restored either way. */
  event(event: DriverEvent): StepResult {
    this.assertActive();
    const before = this.engine.save();
    let result: string | undefined;
    try {
      if (event.event === "new-line-of-thought") this.engine.newLineOfThought();
      else if (event.event === "request-generation") this.engine.requestGeneration();
      else if (event.event === "revisit-fields") this.engine.revisitFields(event.dataTypeId);
      else if (event.event === "revisit-read") this.engine.revisitRead(event.readId);
      else result = this.engine.combineComponents(event.firstId, event.secondId, event.name, event.id);
    } catch (e) {
      this.engine = Engine.load(before);
      if (!(e instanceof Refusal)) throw e;
      const problems = e.problems;
      this.record({ kind: "event-rejected", event, problems });
      return { accepted: false, problems };
    }
    this.record({ kind: "event", event, ...(result !== undefined ? { result } : {}) });
    return { accepted: true, ...(result !== undefined ? { result } : {}) };
  }

  /**
   * Declare a wall (terminal): with a question on the floor it is `no-legal-answer`
   * against that question; at quiescence it is `no-question-applies`. `need` states, in
   * prose, what the app requires that the flow cannot express — the future DQ's seed.
   */
  declareWall(need: string): SessionOutcome {
    this.assertActive();
    const question = this.engine.nextQuestion();
    const wall: Wall =
      question !== undefined ? { kind: "no-legal-answer", question, need } : { kind: "no-question-applies", need };
    this.status = "wall";
    this.wall = wall;
    this.record({ kind: "wall", wall });
    return { outcome: "wall", wall };
  }

  /** End the session without a document (terminal) — the builder's own call, e.g. a failed fit test. */
  abandon(reason: string): SessionOutcome {
    this.assertActive();
    this.status = "abandoned";
    this.reason = reason;
    this.record({ kind: "abandoned", reason });
    return { outcome: "abandoned", reason };
  }

  /**
   * Close a drained session (terminal): emit the AppSpec, or — when the engine went
   * quiescent with the document still incomplete — report the `incomplete-document`
   * wall. Throws if questions are still pending (answer them, or declare a wall).
   */
  finish(author?: string): SessionOutcome {
    this.assertActive();
    if (this.engine.nextQuestion() !== undefined) {
      const pending = this.engine.pending.map((i) => `${i.templateId}:${i.target ?? ""}`);
      throw new Error(`questions are still pending — cannot finish: [${pending.join(", ")}]`);
    }
    const holes = this.engine.holes();
    if (holes.length > 0) {
      const wall: Wall = { kind: "incomplete-document", holes };
      this.status = "wall";
      this.wall = wall;
      this.record({ kind: "wall", wall });
      return { outcome: "wall", wall };
    }
    this.appspec = this.engine.emit(author);
    this.status = "emitted";
    return { outcome: "emitted", appspec: this.appspec };
  }

  private assertActive(): void {
    if (this.status !== "active") {
      throw new Error(`session is closed (${this.status}) — no further steps`);
    }
  }

  private record(entry: EntryBody): void {
    this.transcript.push(
      JSON.parse(JSON.stringify({ step: this.transcript.length + 1, ...entry })) as TranscriptEntry,
    );
  }
}
