/**
 * Where the engine refuses a skip (`notes/wizard-flow.md`, "Skip for now"; decisions.md
 * 2026-11-28, third, in appspec-design).
 *
 * Three cards show no Skip for now: T13 and T16 when the whose-records answer routed them
 * (T6's decline), and T11's input-to-read question when T15's two-linked or wire answer
 * routed it. Each finishes an answer held only in the session, so a skip would leave a legal
 * document with nothing to show what is missing; the engine refuses it whoever sends it. The
 * explicit route is what marks the situation: elsewhere T13 and T11 are not routed, and T16
 * reached from the revisit-read event is enqueued directly, so it keeps its skip. T1 shows no
 * Skip either, but the ruling names only these three, and the engine takes a skip there
 * (`notes/experiment-log.md` entry 16).
 */

import type { TemplateId } from "../templates";
import type { Problem } from "./problems";
import type { WorklistItem } from "./worklist";

/** The questions whose skip is refused when an explicit route queued them. */
const NO_SKIP_WHEN_ROUTED: ReadonlySet<TemplateId> = new Set(["T13", "T16", "T11"]);

/** The records refusing a skip of `item`; empty when the skip is taken. */
export function skipRefusals(item: WorklistItem): Problem[] {
  if (item.routed !== true || !NO_SKIP_WHEN_ROUTED.has(item.templateId)) return [];
  return [
    {
      where: "answer",
      path: [],
      sentence:
        item.templateId === "T11"
          ? "This question finishes the answer that keeps the two pieces separate, so it cannot be skipped; go back to change that answer."
          : "This question finishes the answer about whose records are shown, so it cannot be skipped; go back to change that answer.",
    },
  ];
}

