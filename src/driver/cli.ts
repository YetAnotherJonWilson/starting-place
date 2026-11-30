/**
 * The session CLI — the headless driver across processes (C4 step 4).
 *
 * One session = one JSON file (`DriverState`); every command loads it, applies one
 * step, and writes it back — so the `wizard-interviewer` agent (or a person in a
 * terminal) can drive a new app one invocation at a time, with nothing held in
 * memory between steps. Run through vite-node:
 *
 *     npm run wizard -- start   session.json
 *     npm run wizard -- question session.json
 *     npm run wizard -- answer  session.json '{"fit":"core"}'
 *     npm run wizard -- event   session.json '{"event":"new-line-of-thought"}'
 *     npm run wizard -- wall    session.json "what the app needs that no option expresses"
 *     npm run wizard -- abandon session.json "why the builder walked away"
 *     npm run wizard -- finish  session.json [authorDid]
 *     npm run wizard -- status  session.json
 *
 * Output is a single JSON object on stdout (agent-friendly): `ok: true` with the
 * step's result and — while the session is active — the question now on the floor, with
 * one `title` and its `choices`, one list: each choice `{ "value"?, "label",
 * "secondLine"? }`, where `value` is the piece of the answer the choice settles, as the
 * answer's own keys (`{"fit":"core"}`). Build an answer by taking the picked choice's
 * `value` and adding what the question asks to be typed. A choice with no `value` is one
 * whose piece of the answer is not settled yet; answer it from its label and the answer
 * shapes. `ok: false` + `error` (exit 1) for misuse (bad JSON, missing file, closed
 * session). A REJECTED answer or event is `ok: true, accepted: false`, with `problems`
 * (the list of records: `where`, `path`, `sentence`): an expected outcome the supplier
 * reads and retries, per the driver's restore-on-refusal rule. `finish` writes the emitted
 * AppSpec next to the session file (`<name>.appspec.json`).
 */

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { DriverSession, type DriverEvent, type DriverState } from "./driver";

export interface CliResult {
  exitCode: number;
  /** A single JSON object, pretty-printed. */
  output: string;
}

const USAGE =
  "usage: wizard <start|question|answer|event|wall|abandon|finish|status> <session.json> [payload...]";

function fail(error: string): CliResult {
  return { exitCode: 1, output: JSON.stringify({ ok: false, error }, null, 2) };
}

function ok(body: Record<string, unknown>): CliResult {
  return { exitCode: 0, output: JSON.stringify({ ok: true, ...body }, null, 2) };
}

function loadSession(file: string): DriverSession {
  if (!existsSync(file)) throw new Error(`no session file ${file} — run: wizard start ${file}`);
  return DriverSession.load(JSON.parse(readFileSync(file, "utf8")) as DriverState);
}

function saveSession(file: string, session: DriverSession): DriverState {
  const state = session.state();
  writeFileSync(file, JSON.stringify(state, null, 2) + "\n");
  return state;
}

/**
 * The floor + queue view appended to every active-session result. The question is printed
 * whole, so each choice shows as `{ "value": …, "label": … }` in `choices`.
 */
function floor(session: DriverSession): Record<string, unknown> {
  const question = session.question();
  const { pending, holes } = session.peek();
  return {
    ...(question !== undefined ? { question } : { quiescent: true, readyToFinish: holes.length === 0, holes }),
    pending,
  };
}

export function runCli(argv: readonly string[]): CliResult {
  const [command, file, ...rest] = argv;
  if (command === undefined || file === undefined) return fail(USAGE);
  try {
    switch (command) {
      case "start": {
        if (existsSync(file)) return fail(`${file} already exists — pick a fresh session file`);
        const session = DriverSession.start();
        saveSession(file, session);
        return ok({ status: "active", ...floor(session) });
      }
      case "question": {
        const session = loadSession(file);
        const view = floor(session);
        saveSession(file, session); // question() may have dispatched — persist the floor
        return ok({ status: "active", ...view });
      }
      case "answer":
      case "event": {
        const payloadText = rest.join(" ");
        if (payloadText.trim() === "") return fail(`${command} needs a JSON payload argument`);
        let payload: unknown;
        try {
          payload = JSON.parse(payloadText);
        } catch {
          return fail(`payload is not valid JSON: ${payloadText}`);
        }
        const session = loadSession(file);
        const result =
          command === "answer" ? session.answer(payload) : session.event(payload as DriverEvent);
        saveSession(file, session);
        return ok({ status: "active", ...result, ...floor(session) });
      }
      case "wall":
      case "abandon": {
        const text = rest.join(" ").trim();
        if (text === "")
          return fail(
            command === "wall"
              ? "wall needs the need stated in prose (what the app requires that the flow cannot express)"
              : "abandon needs a reason",
          );
        const session = loadSession(file);
        const outcome = command === "wall" ? session.declareWall(text) : session.abandon(text);
        const state = saveSession(file, session);
        return ok({ status: state.status, outcome });
      }
      case "finish": {
        const session = loadSession(file);
        const outcome = session.finish(rest[0]);
        const state = saveSession(file, session);
        if (outcome.outcome === "emitted") {
          const specFile = file.replace(/\.json$/, "") + ".appspec.json";
          writeFileSync(specFile, JSON.stringify(outcome.appspec, null, 2) + "\n");
          return ok({ status: state.status, outcome, wrote: specFile });
        }
        return ok({ status: state.status, outcome });
      }
      case "status": {
        const state = JSON.parse(readFileSync(file, "utf8")) as DriverState;
        const doc = state.snapshot.doc;
        const summary = {
          answers: doc.answers.length,
          requirements: doc.requirements.length,
          dataTypes: (doc.dataTypes ?? []).length,
          reads: (doc.reads ?? []).length,
          components: doc.components.length,
          views: doc.views.length,
        };
        const body: Record<string, unknown> = {
          status: state.status,
          steps: state.transcript.length,
          document: summary,
        };
        if (state.status === "active") {
          const session = DriverSession.load(state);
          Object.assign(body, floor(session));
          saveSession(file, session);
        }
        if (state.wall !== undefined) body.wall = state.wall;
        if (state.reason !== undefined) body.reason = state.reason;
        return ok(body);
      }
      default:
        return fail(`unknown command ${command} — ${USAGE}`);
    }
  } catch (e) {
    return fail(e instanceof Error ? e.message : String(e));
  }
}
