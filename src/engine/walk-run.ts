/**
 * Answering a question card by card without a page: the headless form of a run
 * (`src/templates/cards.ts`), for the driver and the unit tests.
 */

import type { CardAnswer, RunStep } from "../templates";

/**
 * Walks a run with the card answers given, in order, and returns the finished answer.
 * Throws when the run asks for a card no answer was given for, or finishes before every
 * answer was used: the headless form of answering card by card.
 */
export function walkRun(run: (sofar: readonly CardAnswer[]) => RunStep, answers: readonly CardAnswer[]): unknown {
  for (let given = 0; given <= answers.length; given++) {
    const step = run(answers.slice(0, given));
    if ("done" in step) {
      if (given < answers.length) {
        throw new Error(`the run finished after ${given} card answers; ${answers.length} were given`);
      }
      return step.done;
    }
    if (given === answers.length) {
      throw new Error(`the run asks for another card (“${step.card.step}”) after the ${given} card answers given`);
    }
  }
  throw new Error("unreachable");
}

