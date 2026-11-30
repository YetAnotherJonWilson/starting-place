/**
 * Task 24's finish line: the repo moved to Vitest 4 to clear its high and critical security
 * alerts, and lists vite-node, which runs `npm run wizard`, as a package of its own.
 *
 * Only the conditions that stay true of the tree are tested here. `npm audit` asks the
 * registry and its answer changes as new alerts are published, `npm run check` is the suite
 * this file is part of, and the rest are about the branch's own changes: those are the
 * reviewer's and are not kept.
 */

import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { t0 } from "./templates/t0-fit-framing";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function readJson(path: string): Record<string, any> {
  return JSON.parse(readFileSync(resolve(root, path), "utf8")) as Record<string, any>;
}

function major(version: string): number {
  return Number(/(\d+)/.exec(version)?.[1] ?? NaN);
}

describe("task 24: Vitest 4, and vite-node listed directly", () => {
  it("the installed Vitest is version 4 or later", () => {
    const installed = readJson("node_modules/vitest/package.json").version as string;
    expect(major(installed)).toBeGreaterThanOrEqual(4);
    const locked = readJson("package-lock.json").packages["node_modules/vitest"].version as string;
    expect(major(locked)).toBeGreaterThanOrEqual(4);
  });

  it("the wizard runs through a vite-node the project lists itself, and start prints the T0 question", () => {
    const pkg = readJson("package.json");
    expect(pkg.scripts.wizard).toMatch(/^vite-node\b/);
    expect(Object.keys(pkg.devDependencies ?? {})).toContain("vite-node");
    expect(Object.keys(readJson("package-lock.json").packages[""].devDependencies ?? {})).toContain("vite-node");

    const dir = mkdtempSync(join(tmpdir(), "task-24-"));
    try {
      const r = spawnSync("npm", ["run", "--silent", "wizard", "--", "start", join(dir, "session.json")], {
        cwd: root,
        encoding: "utf8",
        maxBuffer: 64 * 1024 * 1024,
      });
      expect(r.stderr ?? "").not.toMatch(/not found|ERR!/);
      expect(r.status).toBe(0);
      const out = JSON.parse(r.stdout) as { ok: boolean; question?: { templateId: string; prompt: string } };
      expect(out.ok).toBe(true);
      expect(out.question?.templateId).toBe("T0");
      expect(out.question?.prompt).toBe(t0.prompt);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 120_000);
});
