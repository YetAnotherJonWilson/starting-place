/**
 * Task 21's finish line. A checklist component's setting says which field is each row's label
 * and which field the checkbox reads and writes, and, for a fixed-value field, which value
 * means checked and which unchecked. The task renames one key and adds the two values in the
 * two fixtures, the three test files and the `ComponentConfig` type.
 *
 * Only the conditions that stay true of the tree are tested here. The conditions about the
 * task branch's own changes, and the count of replay tests, are the reviewer's.
 *
 * This file never spells the renamed key in full: the Done check's own search runs over
 * `src`, and this file must not be a hit. It is assembled from halves below.
 */

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { ComponentConfig } from "../types/appspec";
import { loadFixture } from "./replay";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../..");

/** The Done check's search pattern, assembled so this file does not match it. */
const oldKey = "lifecycle" + "Field";

// Type-level half of the first condition: `npm run typecheck` fails on these lines until
// `ComponentConfig` declares the four keys as optional strings, and fails if `mode`,
// `snapshotField` or the open record type goes.
type OptionalString<K extends string> = [ComponentConfig[K]] extends [string | undefined]
  ? [string] extends [ComponentConfig[K]]
    ? true
    : false
  : false;
export const labelFieldIsAnOptionalString: OptionalString<"labelField"> = true;
export const checkedFieldIsAnOptionalString: OptionalString<"checkedField"> = true;
export const checkedValueIsAnOptionalString: OptionalString<"checkedValue"> = true;
export const uncheckedValueIsAnOptionalString: OptionalString<"uncheckedValue"> = true;
export const snapshotFieldStays: OptionalString<"snapshotField"> = true;
export const modeStays: [ComponentConfig["mode"]] extends ["reconcile" | undefined] ? true : false = true;
export const otherKeysStayOpen: unknown extends ComponentConfig["anyOtherKey"] ? true : false = true;

function run(cmd: string, args: string[]): { status: number | null; out: string } {
  const r = spawnSync(cmd, args, { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  return { status: r.status, out: `${r.stdout ?? ""}${r.stderr ?? ""}` };
}

/** The setting each checklist holds, with the values the task's Work gives. */
const grocery02 = { labelField: "name", checkedField: "status", checkedValue: "done", uncheckedValue: "pending" };
const chores20 = { labelField: "name", checkedField: "status", checkedValue: "done", uncheckedValue: "open" };
const groceries20 = { labelField: "name", checkedField: "status", checkedValue: "bought", uncheckedValue: "needed" };

function fixtureSetting(fixture: string, componentId: string): unknown {
  const component = loadFixture(fixture).components.find((c) => c.id === componentId);
  expect(component, `${fixture}: component ${componentId}`).toBeDefined();
  return component?.componentConfig;
}

/** Reads a plain object written in a test file's source, such as `{ a: "b", c: "d" }`. */
function readObject(source: string): unknown {
  return new Function(`return (${source});`)();
}

/**
 * Every setting a replay script gives in answer to the realization question (T12) for one
 * component, read from the script's source in order.
 */
function scriptSettings(file: string, componentId: string): unknown[] {
  const text = readFileSync(resolve(here, file), "utf8");
  const step = new RegExp(
    `templateId:\\s*"T12",\\s*target:\\s*"${componentId}"\\s*,?\\s*\\},\\s*answer:\\s*\\{[^{}]*componentConfig:\\s*(\\{[^{}]*\\})`,
    "g",
  );
  return [...text.matchAll(step)].map((m) => readObject(m[1] as string));
}

describe("task 21: the engine's examples and tests use the ruled checklist setting", () => {
  it("the type check passes, with the four keys declared as optional strings", () => {
    const r = run(resolve(root, "node_modules/.bin/tsc"), ["--noEmit"]);
    expect(r.out).toBe("");
    expect(r.status).toBe(0);
  }, 180_000);

  it("the search for the renamed key in src, docs and fixtures prints nothing", () => {
    const r = run("grep", ["-rn", oldKey, "src", "docs", "fixtures"]);
    expect(r.out).toBe("");
    expect(r.status).toBe(1);
  });

  it("fixture 02's checklist c3 holds exactly the four keys, checked 'done', unchecked 'pending'", () => {
    expect(fixtureSetting("02-grocery-list-shared", "c3")).toEqual(grocery02);
  });

  it("fixture 20's checklist c-chores holds exactly the four keys, checked 'done', unchecked 'open'", () => {
    expect(fixtureSetting("20-tabbed-home-hub", "c-chores")).toEqual(chores20);
  });

  it("fixture 20's checklist c-groceries holds exactly the four keys, checked 'bought', unchecked 'needed'", () => {
    expect(fixtureSetting("20-tabbed-home-hub", "c-groceries")).toEqual(groceries20);
  });

  it("replay 02's two answers that make c3 a checklist each hold the same setting as the fixture", () => {
    const settings = scriptSettings("replay-02.test.ts", "c3");
    expect(settings).toEqual([grocery02, grocery02]);
  });

  it("replay 20's answers that make c-chores and c-groceries checklists hold each fixture component's setting", () => {
    expect(scriptSettings("replay-20.test.ts", "c-chores")).toEqual([chores20]);
    expect(scriptSettings("replay-20.test.ts", "c-groceries")).toEqual([groceries20]);
  });

  it("engine.test.ts's join test gives and expects one setting of exactly the four keys", () => {
    // The task's Work gives no values for this answer (its `item` type has only a `name`
    // field), so the two values are checked for being there and differing, not for what
    // they are.
    const text = readFileSync(resolve(here, "engine.test.ts"), "utf8");
    const start = text.indexOf('it("re-asks T12 for the joined component');
    expect(start, "the join test in engine.test.ts").toBeGreaterThan(-1);
    const rest = text.slice(start + 1);
    const end = rest.search(/\n\s*(it|describe)\(/);
    const block = end === -1 ? rest : rest.slice(0, end);
    const settings = [...block.matchAll(/\{[^{}]*\blabelField\b[^{}]*\}/g)].map((m) => readObject(m[0]));
    expect(settings).toHaveLength(2); // the answer, and the expectation beside it
    const [answer, expectation] = settings as Record<string, unknown>[];
    expect(expectation).toEqual(answer);
    expect(Object.keys(answer ?? {}).sort()).toEqual(["checkedField", "checkedValue", "labelField", "uncheckedValue"]);
    expect(answer?.labelField).toBe("name");
    expect(answer?.checkedField).toBe("status");
    expect(typeof answer?.checkedValue).toBe("string");
    expect(typeof answer?.uncheckedValue).toBe("string");
    expect(answer?.checkedValue).not.toBe("");
    expect(answer?.uncheckedValue).not.toBe("");
    expect(answer?.checkedValue).not.toBe(answer?.uncheckedValue);
  });
});
