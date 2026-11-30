/**
 * A refusal as a list of records (`builder/ui-spec.md` § 3 item 8, "Errors as records", in
 * appspec-design). Each record says whether it is about the document or about the answer,
 * gives a path to the place, and gives one sentence for a person.
 */

/** One record of a refusal. */
export interface Problem {
  /**
   * Whether the record is about the working document or about the answer handed in, or,
   * `"engine"`, that the engine itself failed: an error that carried no records. Only the
   * browser session gives `"engine"`; the engine and the driver never do.
   */
  where: "document" | "answer" | "engine";
  /**
   * The keys and positions from the top, as a list, entries of a list counted from 0
   * (`schema/v0.md` § Validity; DQ-74). Empty when the record is about the whole.
   */
  path: (string | number)[];
  /** One sentence for a person. */
  sentence: string;
}

/** The records' sentences joined, one per line: a `Refusal`'s message. */
export function joinSentences(problems: readonly Problem[]): string {
  return problems.map((p) => p.sentence).join("\n");
}

/**
 * The error a refusal is thrown as. It carries the records; its message is their sentences
 * joined, so a caller that reads only the message sees what it saw before.
 */
export class Refusal extends Error {
  readonly problems: Problem[];

  constructor(problems: readonly Problem[]) {
    super(joinSentences(problems));
    this.name = "Refusal";
    this.problems = problems.map((p) => ({ where: p.where, path: [...p.path], sentence: p.sentence }));
  }
}
