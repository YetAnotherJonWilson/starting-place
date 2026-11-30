/**
 * The generate run (`builder/ui-spec.md` § 1 items 11 and 13, § 3 item 7 *The steps* and
 * *Progress and a failure partway*, in appspec-design), with no DOM of its own: the steps one
 * at a time in the list's order, each under its time limit, the lexicons one by one under the
 * first. A failed step stops the ones after it; a step past its limit fails with that as its
 * reason; Stop gives up the step in hand at once and runs none after it. Retry and Continue
 * re-call the step that failed or was given up and go on; nothing done is redone or undone.
 * The run keeps each finished step's result, the published names, the built files and the
 * address. The dialog (`./generate-dialog.ts`) draws it after every change.
 *
 * Stage 4 runs publish, build, deploy and download (`notes/experiment-log.md` entry 40 point
 * 1); the time limits are entry 40 point 8's.
 */

import type { Deployer, Publisher } from "../net/generate";
import type { GeneratedFile } from "../generator/files";

export type StepKind = "publish" | "build" | "deploy" | "download";
export type StepState = "todo" | "run" | "done" | "fail" | "stop";

/** Why a step failed: the reason as returned, or the time limit. */
export interface Failure { slow: boolean; reason: string; nsid?: string }

export interface Step { kind: StepKind; state: StepState; failure?: Failure }
export interface Lexicon { nsid: string; doc: object; state: StepState }

/** Entry 40 point 8: 30 seconds for each lexicon, 60 for the build, 120 for the deploy; the download as the build. */
export const LIMITS = { lexicon: 30_000, build: 60_000, deploy: 120_000, download: 60_000 } as const;
export type Limits = { [K in keyof typeof LIMITS]: number };

export interface RunPlan {
  lexicons: { nsid: string; doc: object }[];
  deploy: boolean;
  download: boolean;
}

export interface Built { source: GeneratedFile[]; deployed: GeneratedFile[] }

export interface RunDeps {
  publisher: Publisher;
  deployer: Deployer;
  /** The source project, which the download packs, and the copy the deploy sends. */
  build(): Built | Promise<Built>;
  download(files: GeneratedFile[]): Promise<void>;
  /** The app's id for the deploy: its working record's key. */
  appId(): string;
  slug: string;
  scope: string;
  limits?: Limits;
  /** A lexicon went up. */
  published?(nsid: string, doc: object): void;
  /** The build step finished: the button reads Update from here (§ 1 item 11). */
  built?(): void;
  deployed?(address: string): void;
}

export type Phase = "running" | "done" | "failed" | "stopped";

type Raced<T> = { kind: "ok"; value: T } | { kind: "slow" } | { kind: "stopped" } | { kind: "threw"; reason: string };

export class GenerateRun {
  readonly steps: Step[];
  readonly lexicons: Lexicon[];
  phase: Phase = "running";
  files: Built | undefined;
  address: string | undefined;
  /** Resolves the call in hand as given up; set while a step runs. */
  private giveUp: (() => void) | undefined;
  private readonly limits: Limits;

  constructor(
    plan: RunPlan,
    private readonly deps: RunDeps,
    private readonly changed: () => void = () => {},
  ) {
    this.limits = deps.limits ?? LIMITS;
    this.lexicons = plan.lexicons.map((l) => ({ ...l, state: "todo" }));
    const kinds: StepKind[] = [
      ...(plan.lexicons.length > 0 ? (["publish"] as const) : []),
      "build",
      ...(plan.deploy ? (["deploy"] as const) : []),
      ...(plan.download ? (["download"] as const) : []),
    ];
    this.steps = kinds.map((kind) => ({ kind, state: "todo" }));
  }

  /** The step of a kind, when the run has one. */
  step(kind: StepKind): Step | undefined {
    return this.steps.find((s) => s.kind === kind);
  }

  /** Whether the build step has finished: the app is built. */
  get isBuilt(): boolean {
    return this.step("build")?.state === "done";
  }

  /** Runs from the first step not done to the end, or until one fails or is stopped; Retry and Continue call this again. */
  async run(): Promise<Phase> {
    this.phase = "running";
    for (const step of this.steps) {
      if (step.state === "done") continue;
      delete step.failure;
      step.state = "run";
      this.changed();
      const end = await this.take(step);
      if (end !== "done") {
        step.state = end;
        this.phase = end === "fail" ? "failed" : "stopped";
        this.changed();
        return this.phase;
      }
      step.state = "done";
      this.changed();
      if (step.kind === "build") this.deps.built?.();
    }
    this.phase = "done";
    this.changed();
    return this.phase;
  }

  /** Stop: the step in hand is given up at once, and none after it runs. */
  stop(): void {
    this.giveUp?.();
  }

  private async take(step: Step): Promise<"done" | "fail" | "stop"> {
    switch (step.kind) {
      case "publish":
        for (const lexicon of this.lexicons) {
          if (lexicon.state === "done") continue;
          lexicon.state = "run";
          this.changed();
          const got = await this.race(() => this.deps.publisher.publish(lexicon.nsid, lexicon.doc), this.limits.lexicon);
          const end = this.settle(step, got, lexicon.nsid);
          lexicon.state = end;
          if (end !== "done") return end;
          this.deps.published?.(lexicon.nsid, lexicon.doc);
          this.changed();
        }
        return "done";
      case "build": {
        const got = await this.race(async () => ({ ok: true as const, value: await this.deps.build() }), this.limits.build);
        const end = this.settle(step, got);
        if (end === "done" && got.kind === "ok" && got.value.ok) this.files = got.value.value;
        return end;
      }
      case "deploy": {
        const files = this.files?.deployed ?? [];
        const got = await this.race(() => this.deps.deployer.deploy(this.deps.appId(), this.deps.slug, files, this.deps.scope), this.limits.deploy);
        const end = this.settle(step, got);
        if (end === "done" && got.kind === "ok" && got.value.ok) {
          this.address = got.value.value.address;
          this.deps.deployed?.(this.address);
        }
        return end;
      }
      case "download": {
        const files = this.files?.source ?? [];
        const got = await this.race(async () => {
          await this.deps.download(files);
          return { ok: true as const, value: undefined };
        }, this.limits.download);
        return this.settle(step, got);
      }
    }
  }

  /** A call's outcome as the step's end, its failure recorded on the step. */
  private settle(step: Step, got: Raced<{ ok: true; value: unknown } | { ok: false; reason: string }>, nsid?: string): "done" | "fail" | "stop" {
    const at = nsid !== undefined ? { nsid } : {};
    if (got.kind === "stopped") return "stop";
    if (got.kind === "slow") {
      step.failure = { slow: true, reason: "", ...at };
      return "fail";
    }
    if (got.kind === "threw") {
      step.failure = { slow: false, reason: got.reason, ...at };
      return "fail";
    }
    if (!got.value.ok) {
      step.failure = { slow: false, reason: got.value.reason, ...at };
      return "fail";
    }
    return "done";
  }

  /** One call against its time limit and against Stop; a late answer to a call given up is dropped. */
  private race<T>(call: () => Promise<T>, ms: number): Promise<Raced<T>> {
    return new Promise((resolve) => {
      let over = false;
      const end = (r: Raced<T>): void => {
        if (over) return;
        over = true;
        clearTimeout(timer);
        this.giveUp = undefined;
        resolve(r);
      };
      const timer = setTimeout(() => end({ kind: "slow" }), ms);
      this.giveUp = () => end({ kind: "stopped" });
      let pending: Promise<T>;
      try {
        pending = call();
      } catch (e) {
        end({ kind: "threw", reason: e instanceof Error ? e.message : String(e) });
        return;
      }
      pending.then(
        (value) => end({ kind: "ok", value }),
        (e: unknown) => end({ kind: "threw", reason: e instanceof Error ? e.message : String(e) }),
      );
    });
  }
}
