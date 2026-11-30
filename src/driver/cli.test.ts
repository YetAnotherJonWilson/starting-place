/**
 * CLI tests (C4 step 4): the file-backed session — one process-shaped step at a time
 * over `runCli`, state living entirely in the session file between calls.
 */

import { mkdtempSync, existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { runCli } from "./cli";

const dir = mkdtempSync(join(tmpdir(), "wizard-cli-"));

function run(args: string[]): { exitCode: number; body: any } {
  const { exitCode, output } = runCli(args);
  return { exitCode, body: JSON.parse(output) };
}

/** The reading-log answers in dispatch order (asserted in driver.test.ts). */
const ANSWERS: unknown[] = [
  { fit: "core" },
  { archetype: "do-led", name: "Reading Log", description: "A single-user log of finished books." },
  { id: "a1", text: "I want to record each book I finish" },
  { substrate: "data", actor: "user" },
  { mode: "keep-as-one", requirements: [{ id: "r1", description: "record a finished book" }] },
  { description: "record a finished book" },
  { choice: "new" },
  { several: true },
  { id: "dt-book", name: "book" },
  { fieldName: "title", required: true, fieldType: "text" },
  { kind: "manual" },
  { done: true },
  { choice: "nothing-else" },
  { done: true },
  { groups: [{ componentId: "c1", name: "add-book form", requirementIds: ["r1"] }] },
  { realization: "componentType", componentType: "form" },
  { decision: "keep-default", viewId: "v1", viewName: "home" },
];

describe("session CLI", () => {
  it("drives a whole session file-backed: start → answers → finish → emitted AppSpec on disk", () => {
    const file = join(dir, "reading-log.json");
    const started = run(["start", file]);
    expect(started.exitCode).toBe(0);
    expect(started.body.question.templateId).toBe("T0");
    for (const answer of ANSWERS) {
      const stepped = run(["answer", file, JSON.stringify(answer)]);
      expect(stepped.exitCode).toBe(0);
      expect(stepped.body.accepted).toBe(true);
    }
    const status = run(["status", file]);
    expect(status.body.quiescent).toBe(true);
    expect(status.body.readyToFinish).toBe(true);
    expect(status.body.document).toMatchObject({ requirements: 1, dataTypes: 1, components: 1, views: 1 });
    const finished = run(["finish", file]);
    expect(finished.body.outcome.outcome).toBe("emitted");
    const specFile = join(dir, "reading-log.appspec.json");
    expect(finished.body.wrote).toBe(specFile);
    expect(existsSync(specFile)).toBe(true);
    expect(JSON.parse(readFileSync(specFile, "utf8")).app.name).toBe("Reading Log");
    // Terminal: the closed session refuses further steps as a CLI error.
    const after = run(["answer", file, "{}"]);
    expect(after.exitCode).toBe(1);
    expect(after.body.error).toMatch(/closed/);
  });

  it("declares a wall and persists it", () => {
    const file = join(dir, "walled.json");
    run(["start", file]);
    const walled = run(["wall", file, "the flow offers no way to express a background watcher"]);
    expect(walled.exitCode).toBe(0);
    expect(walled.body.outcome.wall.kind).toBe("no-legal-answer");
    expect(run(["status", file]).body.status).toBe("wall");
  });

  it("refuses misuse cleanly", () => {
    expect(run(["start"] as any).exitCode).toBe(1);
    expect(run(["question", join(dir, "missing.json")]).exitCode).toBe(1);
    const file = join(dir, "misuse.json");
    run(["start", file]);
    expect(run(["start", file]).body.error).toMatch(/already exists/);
    expect(run(["answer", file, "not json"]).body.error).toMatch(/not valid JSON/);
    const rejected = run(["event", file, JSON.stringify({ event: "revisit-fields", dataTypeId: "dt-ghost" })]);
    expect(rejected.exitCode).toBe(0);
    expect(rejected.body.accepted).toBe(false);
  });
});
