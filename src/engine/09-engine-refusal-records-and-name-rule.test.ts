/**
 * Task 09's finish line. A refused answer comes back from the driver as a list of records,
 * each saying whether it is about the document or the answer, where, and one sentence for a
 * person. The engine can fold a name and say whether two names are the same. The old
 * wizard's two name-collision functions are carried in with their test, without the renames.
 * The data-attach question (T6) refuses a second adoption of one published lexicon.
 *
 * Only the conditions that stay true of the tree are tested here. The conditions about the
 * task branch's own changes ("none edited") and the counts of tests are the reviewer's.
 *
 * Two things the task leaves open are fixed here, and the work follows them: the name rule
 * lives in `src/engine/names.ts`, and its two functions are `foldName(name)`, which returns
 * the folded string, and `sameName(a, b)`, which returns a boolean. The module is loaded by
 * path at run time so that the type check stays clean before the file exists.
 */

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { DriverSession } from "../driver/driver";
import { catalogById } from "../templates";
import { Engine } from "./engine";

const here = dirname(fileURLToPath(import.meta.url));
const src = resolve(here, "..");
const thisFile = basename(fileURLToPath(import.meta.url));

/** What a refusal holds, read loosely so this file compiles before the work exists. */
interface Refusal {
  accepted: boolean;
  error?: unknown;
  problems?: { where?: unknown; path?: unknown; sentence?: unknown }[];
}

interface Step {
  expect: { templateId: string; target?: string };
  answer: unknown;
}

/** The driver test's reading log, as far as the first data-attach question. */
const TO_ATTACH: Step[] = [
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
];

/** The rest of the reading log, as far as the grouping question (T15). */
const TO_GROUP: Step[] = [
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
];

function drive(session: DriverSession, steps: readonly Step[]): void {
  for (const step of steps) {
    const q = session.question();
    expect({ templateId: q?.templateId, target: q?.target }).toEqual({
      templateId: step.expect.templateId,
      target: step.expect.target,
    });
    expect(session.answer(step.answer).accepted).toBe(true);
  }
}

/** The name rule's module, loaded by path (see the note at the top of the file). */
async function nameRule(): Promise<{
  foldName: (name: string) => string;
  sameName: (a: string, b: string) => boolean;
}> {
  const file = resolve(here, "names.ts");
  expect(existsSync(file), "src/engine/names.ts exists").toBe(true);
  const mod = (await import(/* @vite-ignore */ pathToFileURL(file).href)) as Record<string, unknown>;
  expect(typeof mod.foldName, "names.ts exports foldName").toBe("function");
  expect(typeof mod.sameName, "names.ts exports sameName").toBe("function");
  return mod as never;
}

/** Every test file under `src` but this one, as path and text. */
function otherTestFiles(dir: string = src): { file: string; text: string }[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return otherTestFiles(path);
    if (!entry.name.endsWith(".test.ts") || entry.name === thisFile) return [];
    return [{ file: path, text: readFileSync(path, "utf8") }];
  });
}

/** The titles of a test file's cases and groups: the first string given to it, test or describe. */
function caseTitles(text: string): string[] {
  const call = /\b(?:it|test|describe)(?:\.\w+)*\(\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|`((?:[^`\\]|\\.)*)`)/g;
  return [...text.matchAll(call)].map((m) => m[1] ?? m[2] ?? m[3] ?? "");
}

describe("task 09: a refusal is a list of records, and the engine can tell when two names are the same", () => {
  it("an answer a template refuses comes back with accepted false, one record about the answer holding the template's sentence, and no error beside it", () => {
    const session = DriverSession.start();
    drive(session, [...TO_ATTACH, ...TO_GROUP]);
    const question = session.question();
    expect(question?.templateId).toBe("T15");
    // The grouping template refuses a narrowing to a data type its requirement does not carry.
    const bad = {
      groups: [{ componentId: "c1", name: "add-book form", requirementIds: ["r1"], dataTypeIds: ["dt-nope"] }],
    };

    // The template's own sentence, taken from the template on a copy of the same state.
    const copy = Engine.load(session.state().snapshot);
    let sentence = "";
    try {
      catalogById.get("T15")?.mutate(copy.doc, copy.session, bad, question?.target);
    } catch (e) {
      sentence = e instanceof Error ? e.message : String(e);
    }
    expect(sentence).toContain("dt-nope");

    const result = session.answer(bad) as unknown as Refusal;
    expect(result.accepted).toBe(false);
    expect(Array.isArray(result.problems), "the refusal carries `problems`, a list").toBe(true);
    expect(result.problems).toHaveLength(1);
    const record = result.problems?.[0];
    expect(record?.where).toBe("answer");
    expect(record?.sentence).toBe(sentence);
    expect(Array.isArray(record?.path), "the record's `path` is a list").toBe(true);
    expect(Object.keys(result)).not.toContain("error");
  });

  it('"Grocery Item", "grocery-item" and "groceryItem" are the same name, and a different name is not', async () => {
    const { foldName, sameName } = await nameRule();
    expect(sameName("Grocery Item", "grocery-item")).toBe(true);
    expect(sameName("grocery-item", "groceryItem")).toBe(true);
    expect(sameName("Grocery Item", "groceryItem")).toBe(true);
    expect(foldName("Grocery Item")).toBe(foldName("grocery-item"));
    expect(foldName("grocery-item")).toBe(foldName("groceryItem"));
    expect(foldName("  Grocery Item  ")).toBe(foldName("groceryItem"));
    expect(sameName("Grocery Item", "Grocery Items")).toBe(false);
  });

  it("a name of punctuation alone folds to nothing", async () => {
    const { foldName } = await nameRule();
    expect(foldName("!?")).toBe("");
    expect(foldName(" -- _ . ")).toBe("");
    expect(foldName("Grocery Item")).not.toBe("");
  });

  it("the carried name-collision test is in the suite, with its duplicate-adoption cases and no rename case left", () => {
    // Passing is the suite's own business: `npm test` runs the carried files with the rest.
    // This checks that the carried test is there and that the rename cases are gone.
    const carried = otherTestFiles().filter((f) => f.text.includes("resolveNameCollision"));
    expect(carried.length, "a test file under src tests resolveNameCollision").toBeGreaterThan(0);
    expect(
      carried.some((f) => f.text.includes("findDuplicateNsidAdoption")),
      "the carried test keeps its findDuplicateNsidAdoption cases",
    ).toBe(true);
    for (const f of carried) {
      const titles = caseTitles(f.text);
      expect(titles.length, `${f.file} holds test cases`).toBeGreaterThan(0);
      expect(titles.filter((t) => /renam/i.test(t)), `${f.file}: cases about renaming`).toEqual([]);
      // `newName` is the key of one rename in the old resolver's result.
      expect(f.text.includes("newName"), `${f.file} expects a rename (newName)`).toBe(false);
    }
  });

  it("a second adoption of one lexicon at the data-attach question (T6) is refused, the sentence naming the type that has it", () => {
    const session = DriverSession.start();
    drive(session, TO_ATTACH);
    expect(session.question()?.templateId).toBe("T6");
    const first = session.answer({
      choice: "already-on-network",
      typeId: "dt-first",
      name: "Timeline entry",
      nsid: "app.bsky.feed.post",
    });
    expect(first.accepted).toBe(true);

    // The attach question comes round again on the same requirement.
    const again = session.question();
    expect({ templateId: again?.templateId, target: again?.target }).toEqual({ templateId: "T6", target: "r1" });
    const before = JSON.stringify(session.state().snapshot);
    const second = session.answer({
      choice: "already-on-network",
      typeId: "dt-second",
      name: "Another one",
      nsid: "app.bsky.feed.post",
    }) as unknown as Refusal;

    expect(second.accepted).toBe(false);
    expect(Array.isArray(second.problems), "the refusal carries `problems`, a list").toBe(true);
    const sentences = (second.problems ?? []).map((p) => String(p.sentence));
    expect(sentences.some((s) => s.includes("Timeline entry")), `a sentence names "Timeline entry": ${sentences.join(" | ")}`).toBe(true);
    expect(Object.keys(second)).not.toContain("error");
    // Refused means nothing was written: still one data type, the first.
    expect(JSON.stringify(session.state().snapshot)).toBe(before);
    expect(session.state().snapshot.doc.dataTypes?.map((t) => t.id)).toEqual(["dt-first"]);
  });
});
