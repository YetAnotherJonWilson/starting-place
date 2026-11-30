/**
 * The words of the left box's text cards (`mockups/ui-04-layout-d.html`, the Answers and
 * Requirements lists): the line under each answer and each requirement.
 */

import type { EngineSnapshot } from "../engine/engine";
import type { Requirement, RequirementType } from "../types/appspec";

/** One text card: the item's id, its words, and the line under them. */
export interface TextCard {
  id: string;
  text: string;
  line: string;
}

type Doc = EngineSnapshot["doc"];

/**
 * The kind of a requirement, in the line under it: "write" and "read" as ui-04 draws them,
 * "show" as ui-09 scenarios I and J draw it, and "use" for something the person does on the
 * screen with nothing saved (the pieces card's "the person uses it on the screen").
 */
const KIND_WORDS: Record<RequirementType, string> = {
  "do-data": "write",
  read: "read",
  show: "show",
  "do-ui": "use",
};

/** "answer · 2 requirements", "answer · not yet a requirement", or, kept as a note, "answer · kept as a note". */
export function answerLine(doc: Doc, session: EngineSnapshot["session"], answerId: string): string {
  const n = doc.requirements.filter((r) => r.answerIds.includes(answerId)).length;
  if (n > 0) return `answer · ${n} ${n === 1 ? "requirement" : "requirements"}`;
  if (session.answerZero.includes(answerId)) return "answer · kept as a note";
  return "answer · not yet a requirement";
}

/** "write · from answer 1", or "read · from answers 1 and 3" for a requirement several answers name. */
export function requirementLine(doc: Doc, requirement: Requirement): string {
  const numbers = requirement.answerIds
    .map((id) => doc.answers.findIndex((a) => a.id === id) + 1)
    .filter((n) => n > 0)
    .map(String);
  const kind = KIND_WORDS[requirement.type];
  if (numbers.length === 0) return kind;
  if (numbers.length === 1) return `${kind} · from answer ${numbers[0]!}`;
  return `${kind} · from answers ${numbers.slice(0, -1).join(", ")} and ${numbers[numbers.length - 1]!}`;
}
