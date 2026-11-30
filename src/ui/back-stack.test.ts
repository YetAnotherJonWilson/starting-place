/**
 * The Back stack (`builder/ui-spec.md` § 3 item 2, *Back*; `notes/experiment-log.md` entry 16,
 * in appspec-design): the stack alone, then the browser session's Back over the real engine,
 * from the saved states the browser tests use.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { EngineSnapshot } from "../engine/engine";
import { walkRun } from "../engine/walk-run";
import type { CardAnswer } from "../templates";
import { BackStack } from "./back-stack";
import { BrowserSession } from "./session";

const STATES = join(import.meta.dirname, "..", "..", "e2e", "states");

function stateOf(name: string): EngineSnapshot {
  return JSON.parse(readFileSync(join(STATES, `${name}.state.json`), "utf8")) as EngineSnapshot;
}

/** A stand-in snapshot, told apart by its app's name. */
function snap(name: string): EngineSnapshot {
  return { doc: { app: { name } } } as unknown as EngineSnapshot;
}

/** Walks the question now asked through its run with `cards`, and hands the answer in with them. */
function answerCards(session: BrowserSession, cards: CardAnswer[]): void {
  const run = session.question()?.run;
  if (run === undefined) throw new Error("no run");
  expect(session.answer(walkRun(run, cards), cards)).toEqual({ accepted: true });
}

/** Answers every question that runs silent, as the workspace does. */
function answerSilent(session: BrowserSession): number {
  let count = 0;
  for (;;) {
    const step = session.question()?.run?.([]);
    if (step === undefined || !("done" in step)) return count;
    expect(session.answer(step.done, [])).toEqual({ accepted: true });
    count++;
  }
}

describe("the Back stack alone", () => {
  it("is empty at first and has nothing to go back to", () => {
    const stack = new BackStack();
    expect(stack.canGoBack()).toBe(false);
    expect(stack.back()).toBeUndefined();
  });

  it("lands on the last step with its card answers, and then on the one before", () => {
    const stack = new BackStack();
    stack.push({ before: snap("a"), given: [{ x: 1 }], skipped: false });
    stack.push({ before: snap("b"), given: [{ y: 1 }, { y: 2 }], skipped: false });
    expect(stack.back()).toEqual({ before: snap("b"), given: [{ y: 1 }, { y: 2 }], skipped: false });
    expect(stack.back()).toEqual({ before: snap("a"), given: [{ x: 1 }], skipped: false });
    expect(stack.canGoBack()).toBe(false);
  });

  it("steps over silent questions to the last card shown", () => {
    const stack = new BackStack();
    stack.push({ before: snap("shown"), given: [{ x: 1 }], skipped: false });
    stack.push({ before: snap("silent 1"), given: [], skipped: false });
    stack.push({ before: snap("silent 2"), given: [], skipped: false });
    expect(stack.back()?.before).toEqual(snap("shown"));
    expect(stack.size).toBe(0);
  });

  it("keeps silent steps when nothing under them was shown, and has no Back", () => {
    const stack = new BackStack();
    stack.push({ before: snap("silent"), given: [], skipped: false });
    expect(stack.canGoBack()).toBe(false);
    expect(stack.back()).toBeUndefined();
    expect(stack.size).toBe(1);
  });

  it("lands on a skip, even one sent from a question's first card", () => {
    const stack = new BackStack();
    stack.push({ before: snap("skipped"), given: [], skipped: true });
    expect(stack.canGoBack()).toBe(true);
    expect(stack.back()).toEqual({ before: snap("skipped"), given: [], skipped: true });
  });

  it("is emptied when the run ends", () => {
    const stack = new BackStack();
    stack.push({ before: snap("a"), given: [{ x: 1 }], skipped: false });
    stack.clear();
    expect(stack.canGoBack()).toBe(false);
    expect(stack.size).toBe(0);
  });

  it("keeps its own copy of the card answers", () => {
    const stack = new BackStack();
    const given: CardAnswer[] = [{ x: 1 }];
    stack.push({ before: snap("a"), given, skipped: false });
    given.push({ x: 2 });
    expect(stack.back()?.given).toEqual([{ x: 1 }]);
  });
});

describe("the session's Back over the real engine", () => {
  it("goes back from T1 to T0 with T0's answer, and the engine stands as it did", () => {
    const session = BrowserSession.start();
    session.question();
    const start = session.snapshot();
    expect(session.canGoBack()).toBe(false);
    answerCards(session, [{ fit: "core" }]);
    expect(session.question()?.templateId).toBe("T1");
    expect(session.canGoBack()).toBe(true);
    const landing = session.back();
    expect(landing).toEqual({ before: start, given: [{ fit: "core" }], skipped: false });
    expect(session.question()?.templateId).toBe("T0");
    expect(session.snapshot()).toEqual(start);
    expect(session.canGoBack()).toBe(false);
  });

  it("steps over the grouping question that ran silent, back to the last card shown", () => {
    // The first grouping question asks whether the two share a component; one each forms the
    // first alone, and the second's runs silent.
    const session = BrowserSession.resume(stateOf("c-before-grouping"));
    answerCards(session, [{ done: true }]);
    answerCards(session, [{ share: "each" }]);
    expect(session.question()?.templateId).toBe("T12");
    const before = session.snapshot();
    const look: CardAnswer[] = [{ realization: { realization: "componentType", componentType: "form" } }, { fit: "fits" }];
    answerCards(session, look);
    expect(session.question()?.templateId).toBe("T15");
    expect(answerSilent(session)).toBe(1);
    expect(session.question()?.templateId).toBe("T12");
    const landing = session.back();
    expect(landing?.given).toEqual(look);
    expect(session.question()?.templateId).toBe("T12");
    expect(session.snapshot()).toEqual(before);
  });

  it("a refused answer goes on no stack", () => {
    const session = BrowserSession.resume(stateOf("c-at-t7"));
    answerCards(session, [{ several: true }]);
    expect(session.question()?.templateId).toBe("T8");
    const run = session.question()!.run!;
    const result = session.answer(walkRun(run, [{ name: "!!!" }]), [{ name: "!!!" }]);
    expect(result.accepted).toBe(false);
    expect(session.back()?.given).toEqual([{ several: true }]);
    expect(session.question()?.templateId).toBe("T7");
  });

  it("a run's end leaves Back nothing", () => {
    const session = BrowserSession.start();
    answerCards(session, [{ fit: "core" }]);
    session.endRun();
    expect(session.canGoBack()).toBe(false);
    expect(session.back()).toBeUndefined();
    expect(session.question()?.templateId).toBe("T1");
  });

  it("a skip goes on the stack, and Back lands on the skipped card", () => {
    const session = BrowserSession.resume(stateOf("c-before-grouping"));
    session.question();
    const before = session.snapshot();
    expect(session.canSkip()).toBe(true);
    expect(session.skip([])).toEqual({ accepted: true });
    expect(session.canGoBack()).toBe(true);
    expect(session.back()).toEqual({ before, given: [], skipped: true });
    expect(session.snapshot()).toEqual(before);
  });
});
