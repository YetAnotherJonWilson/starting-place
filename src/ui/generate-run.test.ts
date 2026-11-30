/**
 * The generate run (§ 1 items 11 and 13, § 3 item 7), with no DOM: the steps one at a time in
 * order, the lexicons one by one, a failure stopping the steps after it, Retry and Continue
 * resuming at the step in hand with nothing redone, the time limit counting as a failure, and
 * Stop giving up the step at once. Also the dialog's words that change with a count.
 */

import { describe, expect, it, vi } from "vitest";
import type { Deployer, Publisher, StepResult } from "../net/generate";
import { GENERATE_DIALOG_WORDS as W } from "../templates/generate-words";
import { GenerateRun, type RunDeps } from "./generate-run";

const LEX = [
  { nsid: "place.starting.com.example.ana.temp.recipe", doc: { id: "recipe" } },
  { nsid: "place.starting.com.example.ana.temp.night", doc: { id: "night" } },
];

/** A publisher answering from a queue of results; a result `"hang"` never answers. */
function publisher(answers: (StepResult<{ uri: string }> | "hang")[]): Publisher & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    publish: async (nsid) => {
      calls.push(nsid);
      const next = answers.shift() ?? { ok: true, value: { uri: `at://x/${nsid}` } };
      return next === "hang" ? new Promise<never>(() => {}) : next;
    },
  };
}

function deployer(answers: (StepResult<{ address: string }> | "hang")[] = []): Deployer & { calls: number } {
  const d = {
    calls: 0,
    deploy: async () => {
      d.calls += 1;
      const next = answers.shift() ?? { ok: true as const, value: { address: "plans--ana.starting.place" } };
      return next === "hang" ? new Promise<never>(() => {}) : next;
    },
  };
  return d;
}

function deps(over: Partial<RunDeps> = {}): RunDeps {
  return {
    publisher: publisher([]),
    deployer: deployer(),
    build: () => { const files = [{ path: "README.md", content: "# Plans\n" }]; return { source: files, deployed: files }; },
    download: async () => {},
    appId: () => "key1",
    slug: "plans",
    scope: "atproto",
    ...over,
  };
}

describe("the generate run", () => {
  it("runs publish, build, deploy and download in order, the lexicons one by one", async () => {
    const order: string[] = [];
    const pub = publisher([]);
    const run = new GenerateRun({ lexicons: LEX, deploy: true, download: true }, deps({
      publisher: pub,
      published: (nsid) => order.push(`published ${nsid}`),
      built: () => order.push("built"),
      deployed: (a) => order.push(`deployed ${a}`),
      download: async (files) => void order.push(`download ${files.length}`),
    }));
    expect(run.steps.map((s) => s.kind)).toEqual(["publish", "build", "deploy", "download"]);
    expect(await run.run()).toBe("done");
    expect(pub.calls).toEqual(LEX.map((l) => l.nsid));
    expect(order).toEqual([`published ${LEX[0]!.nsid}`, `published ${LEX[1]!.nsid}`, "built", "deployed plans--ana.starting.place", "download 1"]);
    expect(run.steps.every((s) => s.state === "done")).toBe(true);
    expect(run.address).toBe("plans--ana.starting.place");
  });

  it("leaves out the steps not asked for, and the publish step with nothing to publish", () => {
    const run = new GenerateRun({ lexicons: [], deploy: false, download: false }, deps());
    expect(run.steps.map((s) => s.kind)).toEqual(["build"]);
  });

  it("a failed lexicon stops the run there; Retry resumes at it and publishes nothing twice", async () => {
    const pub = publisher([{ ok: true, value: { uri: "a" } }, { ok: false, reason: "503 Service Unavailable" }]);
    const d = deployer();
    const run = new GenerateRun({ lexicons: LEX, deploy: true, download: false }, deps({ publisher: pub, deployer: d }));
    expect(await run.run()).toBe("failed");
    expect(run.lexicons.map((l) => l.state)).toEqual(["done", "fail"]);
    expect(run.steps.map((s) => s.state)).toEqual(["fail", "todo", "todo"]);
    expect(run.step("publish")?.failure).toEqual({ slow: false, reason: "503 Service Unavailable", nsid: LEX[1]!.nsid });
    expect(d.calls).toBe(0);
    expect(await run.run()).toBe("done");
    expect(pub.calls).toEqual([LEX[0]!.nsid, LEX[1]!.nsid, LEX[1]!.nsid]);
  });

  it("a step past its time limit fails with that as its reason", async () => {
    vi.useFakeTimers();
    try {
      const run = new GenerateRun({ lexicons: [], deploy: true, download: false }, deps({ deployer: deployer(["hang"]), limits: { lexicon: 10, build: 10, deploy: 120_000, download: 10 } }));
      const ended = run.run();
      await vi.advanceTimersByTimeAsync(119_999);
      expect(run.step("deploy")?.state).toBe("run");
      await vi.advanceTimersByTimeAsync(1);
      expect(await ended).toBe("failed");
      expect(run.step("deploy")?.failure).toEqual({ slow: true, reason: "" });
      expect(run.isBuilt).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("Stop gives up the step in hand at once and runs none after it; Continue re-calls it", async () => {
    const d = deployer(["hang"]);
    let downloads = 0;
    const run = new GenerateRun({ lexicons: [], deploy: true, download: true }, deps({ deployer: d, download: async () => void downloads++ }));
    const ended = run.run();
    await vi.waitFor(() => expect(run.step("deploy")?.state).toBe("run"));
    run.stop();
    expect(await ended).toBe("stopped");
    expect(run.steps.map((s) => s.state)).toEqual(["done", "stop", "todo"]);
    expect(downloads).toBe(0);
    expect(await run.run()).toBe("done");
    expect(d.calls).toBe(2);
    expect(downloads).toBe(1);
  });

  it("a build that throws fails the build step with the error's message", async () => {
    const run = new GenerateRun({ lexicons: [], deploy: true, download: false }, deps({ build: () => { throw new Error("no view"); } }));
    expect(await run.run()).toBe("failed");
    expect(run.step("build")?.failure).toEqual({ slow: false, reason: "no view" });
    expect(run.isBuilt).toBe(false);
  });
});

describe("the dialog's words that change with a count", () => {
  it("names one lexicon or several", () => {
    expect(W.publishStep(1)).toBe("Publish 1 lexicon");
    expect(W.publishStep(2)).toBe("Publish 2 lexicons");
    expect(W.willPublish(2)).toBe("2 lexicons will be published: ");
  });

  it("says what stands after a failure or a stop", () => {
    expect(W.failBody.beforeBuild(1, true)).toBe(
      "The first lexicon is published and stays published. Nothing after this step has run, and your app is as it was. Retry picks up from here.",
    );
    expect(W.failBody.beforeBuild(0, true)).toBe("Nothing after this step has run, and your app is as it was. Retry picks up from here.");
    expect(W.stoppedNote(2, false)).toBe("Stopped here. The two lexicons are published and stay published. Nothing after this step has run.");
  });
});
