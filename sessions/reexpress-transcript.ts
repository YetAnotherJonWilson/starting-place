/**
 * Re-express a saved session transcript on the reads-refactor shape and replay it into a
 * fresh session, checking the floor (templateId + target) before every answer — drive.sh's
 * discipline, in-process via the CLI's own runCli so the session file is exactly what the
 * CLI writes. The generic replay-from-transcript.ts plus the branch's MECHANICAL rules for
 * a v0-shaped transcript (the reads refactor's old→new map, notes/reads-refactor.md):
 *
 *   - per-type T13 topology answers are DELETED (types carry no topology);
 *   - T6's `readServing:"aggregated"` → `readFrom:"network"`, `"direct"` → `readFrom:"self"`;
 *   - a T16 method answer `{methodId, name, kind:"query", served:"appview", returns, input?,
 *     scope?, description}` → a read declaration `{readId, name, returns, input?, scope?,
 *     description, answeredBy:{contract:"declared"}}` (ids kept — translated methods keep
 *     their m-* ids, as the fixtures' translations did); `served:"computed"` → `derived:true`;
 *   - the `revisit-method` event → `revisit-read`;
 *   - (typed inputs, 2026-09-04) a read's single `input:{dataTypeId}` — on a T13/T16 authoring
 *     answer or a fill — → `inputs:[{name, type:{dataTypeId}}]`, the name being the type id
 *     minus its `dt-` prefix (the fixtures' translation rule).
 *
 * Plus an optional edits file (JSON): `{ "skip": [steps], "insertAfter": { "<step>": [entries] },
 * "whenOnFloor": { "<templateId>": answer }, "stopBefore": step }` — a deliberate content
 * change is an INSERTION, never a rewrite of an accepted answer, so it stays visible.
 * `whenOnFloor` answers a question the SOURCE never met because the new shape asks it —
 * the structural T14 that now follows every declared read returning a written type
 * (the trial report's translation row: "each record distinct" → `{collaborate:false}`);
 * each such answer is logged as an insertion.
 *
 *   npx vite-node sessions/reexpress-transcript.ts <source.json> <target.json> [edits.json]
 */
import { readFileSync } from "node:fs";
import { runCli } from "../src/driver/cli";

const [src, dst, editsFile] = process.argv.slice(2);
if (src === undefined || dst === undefined) throw new Error("usage: reexpress-transcript.ts <source-session.json> <target-session.json> [edits.json]");
const source = JSON.parse(readFileSync(src, "utf8")) as { transcript: Array<Record<string, unknown>> };
const edits = (editsFile === undefined ? {} : JSON.parse(readFileSync(editsFile, "utf8"))) as {
  skip?: number[];
  insertAfter?: Record<string, Array<Record<string, unknown>>>;
  whenOnFloor?: Record<string, unknown>;
  stopBefore?: number;
};
const skip = new Set(edits.skip ?? []);

type Q = { templateId: string; target?: string };

/** The mechanical rules, one transcript entry in → zero or one entries out. */
function reexpress(e: Record<string, unknown>): Record<string, unknown> | undefined {
  if (e.kind === "event") {
    const ev = e.event as Record<string, unknown>;
    if (ev.event === "revisit-method") return { ...e, event: { event: "revisit-read", readId: ev.methodId } };
    return e;
  }
  if (e.kind !== "question") return e;
  const q = e.question as Q;
  const a = e.answer as Record<string, unknown>;
  if (q.templateId === "T13" && "topology" in a) return undefined; // the deleted per-type question
  if (q.templateId === "T6" && "readServing" in a) {
    const { readServing, ...rest } = a;
    const readFrom = readServing === "aggregated" ? "network" : readServing === "computed" ? "derived" : "self";
    return { ...e, answer: { ...rest, readFrom } };
  }
  if (q.templateId === "T16" && "methodId" in a) {
    const { methodId, kind, served, servedBy, derivesFrom, ...rest } = a;
    if (kind !== "query") throw new Error(`step ${String(e.step)}: no mechanical rule for a ${String(kind)} method`);
    const answeredBy = { contract: "declared", ...(servedBy !== undefined ? { servedBy } : {}) };
    const answer =
      served === "computed"
        ? { readId: methodId, ...rest, derived: true, derivesFrom, answeredBy }
        : { readId: methodId, ...rest, answeredBy };
    return { ...e, answer };
  }
  if ((q.templateId === "T16" || q.templateId === "T13") && a.input !== undefined && a.inputs === undefined) {
    const { input, ...rest } = a as { input: { dataTypeId: string } } & Record<string, unknown>;
    return { ...e, answer: { ...rest, inputs: [{ name: input.dataTypeId.replace(/^dt-/, ""), type: { dataTypeId: input.dataTypeId } }] } };
  }
  return e;
}

const cli = (...argv: string[]) => {
  const r = runCli(argv);
  return { exitCode: r.exitCode, body: JSON.parse(r.output) as Record<string, unknown> };
};

let r = cli("start", dst);
if (r.exitCode !== 0) throw new Error(`start failed: ${JSON.stringify(r.body)}`);

let applied = 0;
const apply = (e: Record<string, unknown>, label: string) => {
  if (e.kind === "event") {
    r = cli("event", dst, JSON.stringify(e.event));
    if (r.exitCode !== 0 || r.body.accepted === false) throw new Error(`event refused at ${label}: ${JSON.stringify(r.body)}`);
    console.log(`ok ${label} EVENT ${JSON.stringify(e.event)}`);
    applied++;
    return;
  }
  const want = e.question as Q;
  let q = cli("question", dst).body.question as Q | undefined;
  // A question the source never met (the new shape asks it): answer per the declared rule.
  while (q !== undefined && q.templateId !== want.templateId && edits.whenOnFloor?.[q.templateId] !== undefined) {
    r = cli("answer", dst, JSON.stringify(edits.whenOnFloor[q.templateId]));
    if (r.exitCode !== 0 || r.body.accepted === false) throw new Error(`whenOnFloor answer refused at ${q.templateId}/${q.target}: ${JSON.stringify(r.body)}`);
    console.log(`ok ins(whenOnFloor) ${q.templateId}/${q.target ?? "-"} ${JSON.stringify(edits.whenOnFloor[q.templateId])}`);
    applied++;
    q = cli("question", dst).body.question as Q | undefined;
  }
  if (q === undefined || q.templateId !== want.templateId || (q.target ?? "-") !== (want.target ?? "-")) {
    throw new Error(`FLOOR MISMATCH at ${label}: expected ${want.templateId}/${want.target ?? "-"} got ${q?.templateId ?? "QUIESCENT"}/${q?.target ?? "-"}`);
  }
  r = cli("answer", dst, JSON.stringify(e.answer));
  if (r.exitCode !== 0 || r.body.accepted === false) throw new Error(`REJECTED at ${label} ${want.templateId}/${want.target}: ${JSON.stringify(r.body)}`);
  console.log(`ok ${label} ${want.templateId}/${want.target ?? "-"}`);
  applied++;
};

for (const e of source.transcript) {
  const step = e.step as number;
  if (edits.stopBefore !== undefined && step >= edits.stopBefore) { console.log(`stopping before source step ${step}`); break; }
  if (e.kind === "wall") { console.log(`stopping before the source wall (step ${step})`); break; }
  if (e.kind === "rejected" || e.kind === "event-rejected") { console.log(`skipping source step ${step} (${String(e.kind)})`); continue; }
  if (skip.has(step)) { console.log(`skipping source step ${step} (edits.skip)`); continue; }
  const out = reexpress(e);
  if (out === undefined) { console.log(`dropping source step ${step} (${(e.question as Q).templateId} — no such question on this shape)`); continue; }
  apply(out, `src${step}`);
  for (const ins of edits.insertAfter?.[String(step)] ?? []) apply(ins, `ins@${step}`);
}
const status = cli("status", dst).body;
console.log(JSON.stringify({ applied, status: status.status, question: status.question, pending: status.pending }, null, 2));
