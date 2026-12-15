/**
 * The saved record (`builder/ui-spec.md` § 3 item 5, ruled 2026-11-07, in appspec-design):
 * the engine's whole snapshot as one record, the document under one field and the engine's
 * bookkeeping (the session ledger, the worklist, the outstanding question) under another, so
 * a reader that wants only the app takes `document` and never learns the bookkeeping's shape.
 *
 * The record carries its own version number, `version` (`notes/build-log.md` entry 16);
 * the document's `appspec` stays the schema's own number. Every change to the record's shape
 * ships with a step in `UPGRADES` that rewrites the previous version, so the chain of steps is
 * the migration: an older record is upgraded on open, step by step, and only a newer one, which
 * this build cannot read, is refused. The record type's name in the lexicon is the build's
 * (stage 3); nothing here names it. Export is the document alone (§ 1 item 9), not this.
 */

import type { WorkingAppSpec } from "../templates";
import type { AppSpec } from "../types/appspec";
import { Engine, type EngineSnapshot, type SerializedSession } from "./engine";
import type { Problem } from "./problems";
import { validate } from "./validate";
import type { WorklistItem, WorklistSnapshot } from "./worklist";

/** The version this build writes and reads. */
export const RECORD_VERSION = 3;

/** The engine's bookkeeping: everything of the snapshot but the document. */
export interface Bookkeeping {
  session: SerializedSession;
  worklist: WorklistSnapshot;
  current?: WorklistItem;
}

/**
 * The last build (§ 3 item 7 *The comparison*): the AppSpec generated, the deployed address
 * when the app was deployed, the time, and the lexicons published. Written when a build
 * succeeds; the comparison's baseline, and where the finished card reads the address.
 * `naming` is what the build named its new types from (the handle, or the placeholder), so
 * the comparison can tell a renamed type.
 */
export interface Generated {
  spec: AppSpec;
  address?: string;
  at: string;
  published: string[];
  naming?: { handle?: string; placeholder?: string };
}

/** One saved app: the document, the bookkeeping, the last build if any, and the record's version. */
export interface SavedRecord {
  version: number;
  document: WorkingAppSpec;
  bookkeeping: Bookkeeping;
  generated?: Generated;
}

/**
 * One upgrade step: a record of version `n` in, the same app as a record of version `n + 1`
 * out. A step that needs information the older record does not hold maps what it can and
 * leaves the rest missing, for the incomplete list to report (§ 3 item 5).
 */
export type UpgradeStep = (older: Record<string, unknown>) => Record<string, unknown>;

/**
 * The chain, keyed by the version each step upgrades from. Version 2 adds `generated`, the
 * last build; a version-1 record was never generated, so the step leaves it out. Version 3
 * drops the built-in kind "text" (build-log entry 73): a piece saved with it held no words,
 * so it loses its kind; the incomplete list then says how it shows is not chosen, and its
 * fix asks the question again. The last build keeps it, as it was built.
 */
export const UPGRADES: Readonly<Record<number, UpgradeStep>> = {
  1: (older) => ({ ...older }),
  2: (older) => withoutTextKind(older),
};

/** A version-2 record with the kind "text" taken off each piece that has it. */
function withoutTextKind(older: Record<string, unknown>): Record<string, unknown> {
  const record = structuredClone(older);
  dropTextKind(record.document);
  return record;
}

/**
 * Takes the kind "text" off each piece of a document that has it, in place: such a piece
 * held no words, so it is left with no kind (build-log entry 73). For a
 * saved record's upgrade and for a document opened from a file written before the change.
 */
export function dropTextKind(document: unknown): void {
  const components = (document as { components?: unknown } | undefined)?.components;
  if (!Array.isArray(components)) return;
  for (const c of components as Record<string, unknown>[]) {
    if (c?.componentType !== "text") continue;
    delete c.componentType;
    delete c.origin;
  }
}

/** The version a build reads and the steps that bring an older record up to it. */
export interface Chain {
  version: number;
  steps: Readonly<Record<number, UpgradeStep>>;
}

/** This build's chain; a test hands its own to `openRecord` to run steps that do not exist yet. */
export const CHAIN: Chain = { version: RECORD_VERSION, steps: UPGRADES };

/** Why a record would not open: one record per reason, each a sentence for a person. */
export type OpenResult =
  | { opened: true; record: SavedRecord; upgradedFrom?: number }
  | { opened: false; reason: "newer" | "malformed"; problems: Problem[] };

/** The engine's state as a saved record (a fresh copy: changing it changes nothing). */
export function saveRecord(engine: Engine, generated?: Generated): SavedRecord {
  return recordOf(engine.save(), generated);
}

/** A snapshot, and the last build if any, as a saved record. */
export function recordOf(snapshot: EngineSnapshot, generated?: Generated): SavedRecord {
  const { doc, session, worklist, current } = structuredClone(snapshot);
  return {
    version: RECORD_VERSION,
    document: doc,
    bookkeeping: { session, worklist, ...(current !== undefined ? { current } : {}) },
    ...(generated !== undefined ? { generated: structuredClone(generated) } : {}),
  };
}

/** A saved record as the snapshot the engine loads. */
export function snapshotOf(record: SavedRecord): EngineSnapshot {
  const { document, bookkeeping } = structuredClone(record);
  return {
    doc: document,
    session: bookkeeping.session,
    worklist: bookkeeping.worklist,
    ...(bookkeeping.current !== undefined ? { current: bookkeeping.current } : {}),
  };
}

const sentence = (path: (string | number)[], words: string): Problem => ({ where: "document", path, sentence: words });

/**
 * Read a record as it came back from storage: check its version, upgrade it step by step to
 * the chain's version, then check its shape and its document. Never throws; a record that
 * will not open says why, for the UI to show.
 */
export function openRecord(input: unknown, chain: Chain = CHAIN): OpenResult {
  const malformed = (problems: Problem[]): OpenResult => ({ opened: false, reason: "malformed", problems });
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return malformed([sentence([], "This is not a saved app.")]);
  }
  const version = (input as { version?: unknown }).version;
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1) {
    return malformed([sentence(["version"], "This saved app has no version number this builder can read.")]);
  }
  if (version > chain.version) {
    return {
      opened: false,
      reason: "newer",
      problems: [
        sentence(
          ["version"],
          "This app was saved by a newer version of the builder, which this one cannot open.",
        ),
      ],
    };
  }
  let upgraded = structuredClone(input) as Record<string, unknown>;
  for (let v = version; v < chain.version; v++) {
    const step = chain.steps[v];
    if (step === undefined) {
      return malformed([sentence(["version"], `This builder has no way to upgrade a saved app from version ${v}.`)]);
    }
    upgraded = { ...step(upgraded), version: v + 1 };
  }
  const shape = shapeProblems(upgraded);
  if (shape.length > 0) return malformed(shape);
  const record = upgraded as unknown as SavedRecord;
  const inlays = new Map(record.bookkeeping.session.inlayDefinitions ?? []);
  const wrong = validate(record.document, { inlayDefinitions: inlays }).map((p) => ({
    ...p,
    path: ["document", ...p.path],
  }));
  if (wrong.length > 0) return malformed(wrong);
  return { opened: true, record, ...(version < chain.version ? { upgradedFrom: version } : {}) };
}

/** Open a record and start the engine on it, with the last build beside it; the result says why when it will not open. */
export function loadRecord(input: unknown, chain: Chain = CHAIN):
  | { opened: true; engine: Engine; generated?: Generated; upgradedFrom?: number }
  | { opened: false; reason: "newer" | "malformed"; problems: Problem[] } {
  const result = openRecord(input, chain);
  if (!result.opened) return result;
  return {
    opened: true,
    engine: Engine.load(snapshotOf(result.record)),
    ...(result.record.generated !== undefined ? { generated: result.record.generated } : {}),
    ...(result.upgradedFrom !== undefined ? { upgradedFrom: result.upgradedFrom } : {}),
  };
}

/** The bookkeeping's shape, as far as loading needs it: the lists it reads are lists. */
function shapeProblems(r: Record<string, unknown>): Problem[] {
  const out: Problem[] = [];
  const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
  if (!isObject(r.document)) out.push(sentence(["document"], "This saved app has no document."));
  else {
    // The lists the engine walks; the schema's own check (`validate`) reads past a missing one.
    for (const key of ["answers", "requirements", "components", "views"] as const) {
      if (!Array.isArray(r.document[key])) out.push(sentence(["document", key], "This saved app’s document is damaged."));
    }
  }
  const b = r.bookkeeping;
  if (!isObject(b)) {
    out.push(sentence(["bookkeeping"], "This saved app has no record of the questions asked."));
    return out;
  }
  const s = b.session;
  if (!isObject(s)) {
    out.push(sentence(["bookkeeping", "session"], "This saved app has no record of the questions asked."));
  } else {
    for (const key of ["pendingClassifications", "answerZero", "asked"] as const) {
      if (!Array.isArray(s[key])) {
        out.push(sentence(["bookkeeping", "session", key], "This saved app’s record of the questions asked is damaged."));
      }
    }
  }
  if (!isObject(b.worklist) || !Array.isArray(b.worklist.items)) {
    out.push(sentence(["bookkeeping", "worklist"], "This saved app’s list of questions still to ask is damaged."));
  }
  const g = r.generated;
  if (g !== undefined && (!isObject(g) || !isObject(g.spec) || typeof g.at !== "string" || !Array.isArray(g.published))) {
    out.push(sentence(["generated"], "This saved app’s record of its last build is damaged."));
  }
  return out;
}
