/**
 * Task 16's finish line. The task removed an unused top-level list and one binding key from
 * the AppSpec types, the engine and the replay comparison. Only the conditions that stay true
 * of the tree are tested here; the two about the task branch's own changes were the
 * reviewer's and are not kept.
 *
 * This file never spells the two removed names in full: the Done check's own search runs over
 * `src`, and this file must not be a hit. They are assembled from halves below.
 */

import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { AppSpec, Bindings } from "../types/appspec";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

/** The Done check's search pattern, assembled so this file does not match it. */
const pattern = ["wid" + "get", "NonData" + "Element"].join("\\|");

// Type-level half of the first condition: `npm run typecheck` fails on these lines until the
// document's list key and the bindings key are gone, and fails if `methods` goes with them.
type Absent<K extends string, T> = K extends keyof T ? false : true;
export const removedListKeyIsGone: Absent<`wid${"gets"}`, AppSpec> = true;
export const removedBindingKeyIsGone: Absent<`wid${"getId"}`, Bindings> = true;
export const methodsKeyStays: Absent<"methods", AppSpec> = false;

function run(cmd: string, args: string[]): { status: number | null; out: string } {
  const r = spawnSync(cmd, args, { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  return { status: r.status, out: `${r.stdout ?? ""}${r.stderr ?? ""}` };
}

describe("task 16: the unused list and its binding key are removed", () => {
  it("the type check passes, with the removed keys absent from the types", () => {
    const r = run(resolve(root, "node_modules/.bin/tsc"), ["--noEmit"]);
    expect(r.out).toBe("");
    expect(r.status).toBe(0);
  }, 180_000);

  it("the search for the two removed names in src, docs and fixtures prints nothing", () => {
    const r = run("grep", ["-rniI", pattern, "src", "docs", "fixtures"]);
    expect(r.out).toBe("");
    expect(r.status).toBe(1);
  });
});
