/**
 * The dialog running out of questions on an app with no answers (T0 and T1 answered, the first
 * T2 skipped): the engine asks nothing, the app is not finished, and the incomplete list holds
 * one record about the app as a whole, whose fix queues T2 again.
 */

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { Engine, type EngineSnapshot } from "./engine";
import { incomplete } from "./door";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const atT2 = (): Engine =>
  Engine.load(JSON.parse(readFileSync(resolve(root, "e2e/states/x-at-t2.state.json"), "utf8")) as EngineSnapshot);

describe("an app with no answers", () => {
  it("after the first T2 is skipped, nothing is asked and the list says the app has no answers", () => {
    const engine = atT2();
    expect(engine.nextQuestion()?.templateId).toBe("T2");
    engine.skip();
    expect(engine.nextQuestion()).toBeUndefined();
    expect(incomplete(engine)).toEqual([
      {
        where: "document",
        path: ["answers"],
        sentence: "The app has no answers yet.",
        item: { kind: "app" },
        name: "Reading log",
        case: "no-answers",
        fix: "Tell the wizard one thing a person should be able to do in it.",
        soon: "will have no answers",
      },
    ]);
  });

  it("the gate has nothing to ask about it, and a new line of thought asks T2 again", () => {
    const engine = atT2();
    engine.nextQuestion();
    engine.skip();
    engine.requestGeneration();
    expect(engine.nextQuestion()).toBeUndefined();
    engine.newLineOfThought();
    expect(engine.nextQuestion()?.templateId).toBe("T2");
  });
});
