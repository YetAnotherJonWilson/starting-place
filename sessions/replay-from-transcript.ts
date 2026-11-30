/**
 * DQ-68 option-1 trial: replay the walled #24 transcript's answers into a fresh session,
 * checking the floor (templateId + target) before every answer — drive.sh's discipline,
 * in-process via the CLI's own runCli so the session file is exactly what the CLI writes.
 *
 *   npx vite-node sessions/replay-trial-1.ts sessions/24-demand-sites.json sessions/trial-24.json
 */
import { readFileSync } from "node:fs";
import { runCli } from "../src/driver/cli";

const [src, dst] = process.argv.slice(2);
if (src === undefined || dst === undefined) throw new Error("usage: replay-trial-1.ts <source-session.json> <target-session.json>");
const source = JSON.parse(readFileSync(src, "utf8")) as { transcript: Array<Record<string, unknown>> };

const cli = (...argv: string[]) => {
  const r = runCli(argv);
  return { exitCode: r.exitCode, body: JSON.parse(r.output) as Record<string, unknown> };
};

let r = cli("start", dst);
if (r.exitCode !== 0) throw new Error(`start failed: ${JSON.stringify(r.body)}`);

for (const e of source.transcript) {
  if (e.kind === "wall") { console.log(`stopping before the original wall (step ${e.step})`); break; }
  if (e.kind === "event") {
    r = cli("event", dst, JSON.stringify(e.event));
    if (r.exitCode !== 0 || r.body.accepted === false) throw new Error(`event refused at step ${e.step}: ${JSON.stringify(r.body)}`);
    console.log(`ok ${e.step} EVENT ${JSON.stringify(e.event)}`);
    continue;
  }
  if (e.kind !== "question") throw new Error(`unexpected transcript kind ${String(e.kind)} at step ${e.step}`);
  const want = e.question as { templateId: string; target?: string };
  const q = cli("question", dst).body.question as { templateId: string; target?: string } | undefined;
  if (q === undefined || q.templateId !== want.templateId || (q.target ?? "-") !== (want.target ?? "-")) {
    throw new Error(`FLOOR MISMATCH at step ${e.step}: expected ${want.templateId}/${want.target ?? "-"} got ${q?.templateId ?? "QUIESCENT"}/${q?.target ?? "-"}`);
  }
  r = cli("answer", dst, JSON.stringify(e.answer));
  if (r.exitCode !== 0 || r.body.accepted === false) throw new Error(`REJECTED at step ${e.step} ${want.templateId}/${want.target}: ${JSON.stringify(r.body)}`);
  console.log(`ok ${e.step} ${want.templateId}/${want.target ?? "-"}`);
}
const status = cli("status", dst).body;
console.log(JSON.stringify({ status: status.status, question: status.question, pending: status.pending }, null, 2));
