/**
 * Task 25's finish line. A record of an engine failure says it is about the engine: the
 * browser session turns a throw that carries no records into one record with
 * `where: "engine"`, and a refusal's records pass through as they are, saying `"answer"` or
 * `"document"` (DQ-80, `notes/decisions.md` 2026-11-27 (sixth), in appspec-design).
 *
 * The rest of the Done check is the reviewer's: `npm run check` exiting 0, and task 14's
 * throw test checking the one record's `where` and its empty path.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { Engine, Refusal, type Problem } from "../engine/engine";
import { BrowserSession } from "./session";

/** An answer the engine refuses at the second question: a name with no letter or digit. */
const REFUSED_NAME = { archetype: "do-led", name: "" };
const CORRECT_NAME = { archetype: "do-led", name: "Reading Log" };
/** An answer the engine refuses at the first question: a fit no choice holds. */
const REFUSED_FIT = { fit: "zzz" };

function refusedProblems(result: ReturnType<BrowserSession["answer"]>): Problem[] {
  expect(result.accepted, "the answer is refused").toBe(false);
  return result.accepted ? [] : result.problems;
}

function atSecondQuestion(): BrowserSession {
  const session = BrowserSession.start();
  expect(session.question()?.templateId).toBe("T0");
  expect(session.answer({ fit: "core" })).toEqual({ accepted: true });
  expect(session.question()?.templateId).toBe("T1");
  return session;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("task 25: a refusal's records through the session never say engine", () => {
  it("an answer the engine refuses at the first question comes back with records that say answer or document, never engine", () => {
    const session = BrowserSession.start();
    expect(session.question()?.templateId).toBe("T0");
    const problems = refusedProblems(session.answer(REFUSED_FIT));
    expect(problems.length).toBeGreaterThanOrEqual(1);
    for (const p of problems) {
      expect(["answer", "document"], `record "${p.sentence}"`).toContain(p.where);
      expect(p.where).not.toBe("engine");
    }
  });

  it("an answer the engine refuses at the second question comes back with records that say answer or document, never engine", () => {
    const session = atSecondQuestion();
    const problems = refusedProblems(session.answer(REFUSED_NAME));
    expect(problems.length).toBeGreaterThanOrEqual(1);
    for (const p of problems) {
      expect(["answer", "document"], `record "${p.sentence}"`).toContain(p.where);
      expect(p.where).not.toBe("engine");
    }
  });

  it("a refusal about the document passes through the session with its records unchanged, still saying document", () => {
    const session = atSecondQuestion();
    const records: Problem[] = [
      { where: "document", path: ["app", "name"], sentence: "A document record made in task 25's test." },
      { where: "answer", path: ["name"], sentence: "An answer record made in task 25's test." },
    ];
    vi.spyOn(Engine.prototype, "answer").mockImplementationOnce(() => {
      throw new Refusal(records);
    });

    const problems = refusedProblems(session.answer(CORRECT_NAME));

    expect(problems).toEqual(records);
    expect(problems.map((p) => p.where)).not.toContain("engine");
  });
});

describe("task 25: a throw with no records says engine", () => {
  it("when the engine throws a plain error inside an answer, the one record says engine, has an empty path, and holds the error's message", () => {
    const session = atSecondQuestion();
    const message = "the engine was made to throw in task 25's test";
    const real = Engine.prototype.answer;
    vi.spyOn(Engine.prototype, "answer").mockImplementationOnce(function (this: Engine, answer: unknown) {
      real.call(this, answer);
      throw new Error(message);
    });

    const problems = refusedProblems(session.answer(CORRECT_NAME));

    expect(problems).toHaveLength(1);
    expect(problems[0]?.where).toBe("engine");
    expect(problems[0]?.path).toEqual([]);
    expect(problems[0]?.sentence).toContain(message);
  });
});
