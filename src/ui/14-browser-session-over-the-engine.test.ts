/**
 * Task 14's finish line. The browser session: the UI's wrapper around the engine, which
 * copies the engine's state before each answer and puts the copy back when the answer is
 * refused or throws (`builder/ui-spec.md` § 3 items 2 and 4, in appspec-design).
 *
 * The rest of the Done check, `npm run check` exiting 0, is the reviewer's to run.
 *
 * The session's name and place. The task asks for new files in the UI's folder and leaves
 * their names open. These tests name them: `BrowserSession`, exported from
 * `src/ui/session.ts`, with
 *
 * - `BrowserSession.start()`, a session on a new, empty app on the real engine;
 * - `question()`, the question now asked as the engine presents it (`AskedQuestion`), or
 *   `undefined` when the engine has none;
 * - `answer(answer)`, returning `{ accepted: true }` when the engine accepts, and
 *   `{ accepted: false, problems }` when it refuses or throws, `problems` being the
 *   refusal's records (`Problem`), or one record holding the message of a throw that
 *   carries none;
 * - `snapshot()`, the engine's snapshot (`EngineSnapshot`), a fresh copy each call.
 *
 * How the engine is made to throw (`builder/ui-spec.md` § 5 item 8 point 3). The engine's
 * own `answer` is wrapped for one call: it runs as written, so the document is changed,
 * then throws a plain `Error`, which carries no records. A guard that did not put its copy
 * back would leave that change in the snapshot.
 */

import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DriverSession } from "../driver/driver";
import { Engine, type AskedQuestion, type EngineSnapshot, type Problem } from "../engine/engine";

type StepResult = { accepted: true } | { accepted: false; problems: Problem[] };

interface BrowserSession {
  question(): AskedQuestion | undefined;
  answer(answer: unknown): StepResult;
  snapshot(): EngineSnapshot;
}

interface BrowserSessionClass {
  start(): BrowserSession;
}

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const SESSION_FILE = join(ROOT, "src", "ui", "session.ts");
const UI_FOLDER = join(ROOT, "src", "ui");
const DRIVER_FOLDER = join(ROOT, "src", "driver");

/**
 * The session, loaded when a test runs, so the file is read before the session exists. The
 * type check is told to pass over the import line only so that the suite's type-check tests
 * (tasks 16 and 21) pass before the file exists; what it returns is held to
 * `BrowserSessionClass` once it does.
 */
async function loadSession(): Promise<BrowserSessionClass> {
  // @ts-ignore -- `./session` is the file the task adds.
  const mod: { BrowserSession: BrowserSessionClass } = await import("./session");
  return mod.BrowserSession;
}

/** The first three questions' answers: the third is `{ text }` with no id; the engine makes it. */
const FIRST_THREE: { templateId: string; answer: unknown }[] = [
  { templateId: "T0", answer: { fit: "core" } },
  { templateId: "T1", answer: { archetype: "do-led", name: "Reading Log" } },
  { templateId: "T2", answer: { text: "I want to record each book I finish" } },
];

/** An answer the engine refuses at the second question: a name with no letter or digit. */
const REFUSED_NAME = { archetype: "do-led", name: "" };
const CORRECT_NAME = { archetype: "do-led", name: "Reading Log" };

function copy<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/** A session past the first question, with the second asked. */
async function atSecondQuestion(): Promise<BrowserSession> {
  const BrowserSession = await loadSession();
  const session = BrowserSession.start();
  expect(session.question()?.templateId).toBe("T0");
  expect(session.answer({ fit: "core" })).toEqual({ accepted: true });
  expect(session.question()?.templateId).toBe("T1");
  return session;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("task 14: the browser session", () => {
  it("a new session's first question is the engine's first question on an empty document", async () => {
    const BrowserSession = await loadSession();
    const session = BrowserSession.start();
    const expected = Engine.start().nextQuestion();
    expect(expected, "the engine asks a first question on an empty document").toBeDefined();
    expect(session.question()).toEqual(expected);
  });

  it("after the first three answers, the snapshot's document equals the document a DriverSession holds after the same three", async () => {
    const BrowserSession = await loadSession();
    const session = BrowserSession.start();
    const driver = DriverSession.start();
    for (const { templateId, answer } of FIRST_THREE) {
      expect(session.question()?.templateId).toBe(templateId);
      expect(session.answer(answer), `the answer to ${templateId}`).toEqual({ accepted: true });
      expect(driver.question()?.templateId).toBe(templateId);
      expect(driver.answer(answer)).toEqual({ accepted: true });
    }
    const doc = session.snapshot().doc;
    expect(doc).toEqual(driver.state().snapshot.doc);
    expect(doc.answers, "the third answer is in the document, with the id the engine made").toHaveLength(1);
  });

  it("an answer the engine refuses leaves the snapshot as it was, returns records with a path and a sentence, and leaves the same question asked", async () => {
    const session = await atSecondQuestion();
    const before = session.snapshot();
    const asked = session.question();

    const result = session.answer(REFUSED_NAME);

    expect(result.accepted).toBe(false);
    const problems = result.accepted ? [] : result.problems;
    expect(problems.length).toBeGreaterThanOrEqual(1);
    expect(
      problems.some((p) => Array.isArray(p.path) && typeof p.sentence === "string" && p.sentence.trim() !== ""),
      "at least one record has a path and a sentence",
    ).toBe(true);
    expect(session.snapshot()).toEqual(before);
    expect(session.question()).toEqual(asked);
  });

  it("when the engine is made to throw inside an answer, the snapshot is unchanged and one record holding the error's message is returned", async () => {
    const session = await atSecondQuestion();
    const before = session.snapshot();
    const asked = session.question();

    const real = Engine.prototype.answer;
    const message = "the engine was made to throw in task 14's test";
    const spy = vi.spyOn(Engine.prototype, "answer").mockImplementationOnce(function (this: Engine, answer: unknown) {
      real.call(this, answer);
      throw new Error(message);
    });

    const result = session.answer(CORRECT_NAME);

    expect(spy, "the session hands the answer to the real engine").toHaveBeenCalledTimes(1);
    expect(result.accepted).toBe(false);
    const problems = result.accepted ? [] : result.problems;
    expect(problems).toHaveLength(1);
    expect(problems[0]?.where).toBe("engine");
    expect(problems[0]?.path).toEqual([]);
    expect(problems[0]?.sentence).toContain(message);
    expect(session.snapshot()).toEqual(before);
    expect(session.question()).toEqual(asked);
  });

  it("after a refusal, a correct answer to the same question is accepted", async () => {
    const session = await atSecondQuestion();
    expect(session.answer(REFUSED_NAME).accepted).toBe(false);
    expect(session.question()?.templateId).toBe("T1");

    expect(session.answer(CORRECT_NAME)).toEqual({ accepted: true });
    expect(session.snapshot().doc.app?.name).toBe("Reading Log");
    expect(session.question()?.templateId).toBe("T2");
  });

  it("changing an object the snapshot call returned does not change the next snapshot", async () => {
    const BrowserSession = await loadSession();
    const session = BrowserSession.start();
    for (const { templateId, answer } of FIRST_THREE) {
      expect(session.question()?.templateId).toBe(templateId);
      expect(session.answer(answer)).toEqual({ accepted: true });
    }

    const handedOut = session.snapshot();
    const kept = copy(handedOut);

    handedOut.doc.archetype = "know-led";
    handedOut.doc.app!.name = "Changed outside";
    handedOut.doc.answers.push({ id: "a99", text: "an answer added outside the session" });
    handedOut.doc.answers[0]!.text = "changed outside";
    handedOut.session.asked.push("T99");
    handedOut.session.asked.splice(0, 1);
    delete (handedOut as Partial<EngineSnapshot>).worklist;

    expect(session.snapshot()).toEqual(kept);
  });
});

/** The file and every file under the UI's folder it imports, by relative path, at any depth. */
function sessionFiles(): string[] {
  const seen = new Set<string>();
  const queue = [SESSION_FILE];
  while (queue.length > 0) {
    const file = queue.shift() as string;
    if (seen.has(file)) continue;
    seen.add(file);
    for (const target of relativeImports(file)) {
      const found = resolveSource(target);
      if (found !== undefined && found.startsWith(UI_FOLDER + sep)) queue.push(found);
    }
  }
  return [...seen];
}

/** Every relative `import`, `export ... from`, `import()` and `require()` in a file, resolved. */
function relativeImports(file: string): string[] {
  const { importedFiles } = ts.preProcessFile(readFileSync(file, "utf8"), true, true);
  return importedFiles
    .map(({ fileName }) => fileName)
    .filter((name) => name.startsWith("."))
    .map((name) => resolve(dirname(file), name));
}

function resolveSource(path: string): string | undefined {
  const bare = path.replace(/\.(js|mjs|cjs)$/, "");
  for (const candidate of [path, `${bare}.ts`, `${bare}.tsx`, `${bare}.mts`, join(bare, "index.ts")]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return undefined;
}

describe("task 14: the session stands apart from the driver", () => {
  it("no file of the session imports from src/driver/", () => {
    expect(existsSync(SESSION_FILE), "src/ui/session.ts exists").toBe(true);
    const findings: string[] = [];
    for (const file of sessionFiles()) {
      for (const target of relativeImports(file)) {
        if (target === DRIVER_FOLDER || target.startsWith(DRIVER_FOLDER + sep)) {
          findings.push(`${relative(ROOT, file)} imports ${relative(ROOT, target)}`);
        }
      }
    }
    expect(findings).toEqual([]);
  });
});
