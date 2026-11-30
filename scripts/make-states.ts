/**
 * Makes the browser tests' saved states (`builder/ui-spec.md` § 5 item 8 point 2): each list of
 * card answers in `e2e/states/*.answers.json` is run through the real engine, through the same
 * card runs the UI walks, and the engine's snapshot is written beside it as `*.state.json`.
 * Never write a state by hand; run `npm run states` again whenever the engine changes.
 *
 * An answers file is `{ "questions": Entry[] }`, one entry per question in the order the engine
 * asks them: a list of card answers, walked through the question's run as the UI does, or
 * `{ "answer": ... }`, a whole answer handed to the engine, for a question with no cards yet; or
 * `{ "event": ... }`, a user event such as `{ "event": "new-line-of-thought" }`, which asks
 * nothing and takes the place of no question.
 */

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DriverSession, type DriverEvent } from "../src/driver/driver";
import type { CardAnswer } from "../src/templates/cards";

type Entry = CardAnswer[] | { answer: unknown } | { event: DriverEvent };

const dir = join(import.meta.dirname, "..", "e2e", "states");
for (const file of readdirSync(dir).filter((f) => f.endsWith(".answers.json")).sort()) {
  const { questions } = JSON.parse(readFileSync(join(dir, file), "utf8")) as { questions: Entry[] };
  const session = DriverSession.start();
  questions.forEach((cards, i) => {
    if (!Array.isArray(cards) && "event" in cards) {
      const result = session.event(cards.event);
      if (result.accepted !== true) throw new Error(`${file}: entry ${i + 1}, the event was not accepted: ${JSON.stringify(result)}`);
      return;
    }
    const asked = session.question();
    const result = Array.isArray(cards) ? session.answerCards(cards) : session.answer(cards.answer);
    if (!("accepted" in result) || result.accepted !== true) {
      throw new Error(`${file}: question ${i + 1} (${asked?.templateId ?? "none"}) was not accepted: ${JSON.stringify(result)}`);
    }
  });
  const out = file.replace(/\.answers\.json$/, ".state.json");
  writeFileSync(join(dir, out), JSON.stringify(session.state().snapshot, null, 2) + "\n");
  console.log(`${out}: next question ${session.question()?.templateId ?? "none"}`);
}
