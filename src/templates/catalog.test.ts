/**
 * Step 2's done-when (builder/README.md): all templates compile against the step-1 types
 * and each trigger predicate can be evaluated against the emitted example AppSpecs without
 * error. The fixtures are the 18 committed `.appspec.json` documents, copied as frozen
 * snapshots into `fixtures/`.
 *
 * Beyond no-throw, the gate-clean invariants are asserted: every fixture passed its
 * generation gate (DQ-47/48) with the coverage matrix at zero debt, so the triggers that
 * detect UNFINISHED graph state (unmaterialized classifications, unrealized components,
 * missing topology/mergeIdentity, unbound requirements, unplaced components, an unresolved
 * ask-user origin) must find nothing in them. Triggers whose outcome lives only in the
 * asked/answered session ledger (T4/T5 confirmation, T10's declinable default, T11's
 * "nothing", T17's manual default, T20's order question) legitimately fire on complete documents and are exempt.
 */

import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { AppSpec } from "../types/appspec";
import { catalog, catalogById, emptySession, evaluateTriggers, type WorkingAppSpec } from "./index";

const FIXTURE_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "fixtures");

/** Emitted docs carry `"//"`-prefixed annotation keys — non-normative; strip before use. */
function stripAnnotations(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripAnnotations);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([k]) => !k.startsWith("//"))
        .map(([k, v]) => [k, stripAnnotations(v)]),
    );
  }
  return value;
}

const fixtures: Array<{ name: string; doc: AppSpec }> = readdirSync(FIXTURE_DIR)
  .filter((f) => f.endsWith(".appspec.json"))
  .map((name) => ({
    name,
    doc: stripAnnotations(JSON.parse(readFileSync(join(FIXTURE_DIR, name), "utf8"))) as AppSpec,
  }));

describe("catalog shape", () => {
  it("carries all 26 templates (T0–T20 incl. T3.5 and the four T9 sub-templates)", () => {
    expect(catalog).toHaveLength(26);
    expect(new Set(catalog.map((t) => t.id)).size).toBe(26);
  });

  it("every queued template id resolves in the catalog", () => {
    for (const t of catalog) {
      for (const id of t.mayQueue) {
        expect(catalogById.has(id), `${t.id} queues unknown ${id}`).toBe(true);
      }
    }
  });

  it("queued-only templates have inert triggers", () => {
    for (const t of catalog.filter((tpl) => tpl.queuedOnly)) {
      for (const { doc } of fixtures) {
        expect(t.trigger(doc as WorkingAppSpec, emptySession())).toEqual([]);
      }
    }
  });
});

describe("trigger evaluation over the emitted fixtures", () => {
  it("loads all 18 fixture documents", () => {
    expect(fixtures).toHaveLength(18);
  });

  for (const { name, doc } of fixtures) {
    describe(name, () => {
      it("every trigger evaluates without error", () => {
        expect(() => evaluateTriggers(doc as WorkingAppSpec, emptySession())).not.toThrow();
      });

      it("gate-clean invariants: no unfinished-state trigger fires", () => {
        const session = emptySession();
        const workingDoc = doc as WorkingAppSpec;
        for (const id of ["T3.5", "T6", "T12", "T13", "T14", "T15", "T18", "T20"] as const) {
          // T20's order question lives in the ledger, like T10's default (experiment-log entry 32).
          const hits = (catalogById.get(id)?.trigger(workingDoc, session) ?? []).filter((h) => h.note !== "order");
          expect(hits, `${id} fired on complete ${name}: ${JSON.stringify(hits)}`).toEqual([]);
        }
      });

      it("T19's gate finds nothing once generation is requested", () => {
        const session = emptySession();
        session.generationRequested = true;
        // An answer the finished document says from no requirement was left as a note
        // (experiment-log entry 16); the gate asks about one only when it was not.
        const said = new Set((doc as WorkingAppSpec).requirements.flatMap((r) => r.answerIds));
        for (const a of (doc as WorkingAppSpec).answers) if (!said.has(a.id)) session.answerZero.add(a.id);
        expect(catalogById.get("T19")?.trigger(doc as WorkingAppSpec, session)).toEqual([]);
      });
    });
  }
});
