/**
 * Answer checks (`builder/ui-spec.md` § 3 item 8, "Answer checks", in appspec-design). Each
 * question declares the checks its answer's values must pass, and the engine runs them
 * before the question writes anything. A check that fails gives a record about the answer:
 * `where: "answer"`, the path of the value inside the answer, and one sentence.
 *
 * The kinds the ruling names: a name is a non-empty string after trimming; a choice is one
 * of the choices offered; an id names an item that exists; a missing key fails. Beside them
 * sit the plain shape checks a value needs before a question can read it (text, true or
 * false, a number, a list, a set of named values).
 *
 * This file holds the helpers a question's `checks` is written with. It reads nothing but
 * the answer handed in; what exists in the document is passed to `existing` by the question.
 */

import { sameName } from "./names";
import type { Problem } from "./problems";

type Path = (string | number)[];

const quote = (text: unknown): string => `“${String(text)}”`;

function isNamedValues(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The sentence for a name with nothing in it (`notes/wizard-flow.md`, T1, "Name already in use"). */
const EMPTY_NAME = "A name needs at least one letter or digit.";

/** The field names the wizard keeps for itself (`notes/wizard-flow.md`, T9, "Names the wizard keeps"). */
const KEPT_FIELD_NAMES = ["createdAt", "id", "importedFrom", "userEdited"] as const;

/** One set of named values inside an answer (the answer itself, or an entry of one of its lists), being checked. */
export class Checked {
  constructor(
    private readonly values: Record<string, unknown>,
    private readonly path: Path,
    private readonly problems: Problem[],
  ) {}

  /** The value of a key, unexamined. */
  value(key: string): unknown {
    return this.values[key];
  }

  /** Whether the key is there. A key holding nothing (`null`) counts as missing. */
  has(key: string): boolean {
    return this.values[key] !== undefined && this.values[key] !== null;
  }

  private bad(key: string, sentence: string, more: Path = []): undefined {
    this.problems.push({ where: "answer", path: [...this.path, key, ...more], sentence });
    return undefined;
  }

  /** A missing key fails. Says whether the key is there to be checked further. */
  private there(key: string, optional: boolean): boolean {
    if (this.has(key)) return true;
    if (!optional) this.bad(key, `The answer is missing ${quote(key)}.`);
    return false;
  }

  /** The key must be there; its value is not examined. */
  present(key: string): boolean {
    return this.there(key, false);
  }

  /** Text: a string. */
  text(key: string, optional = false): string | undefined {
    if (!this.there(key, optional)) return undefined;
    const v = this.values[key];
    return typeof v === "string" ? v : this.bad(key, `${quote(key)} must be text.`);
  }

  /** A name: a non-empty string after trimming. */
  name(key: string, optional = false): string | undefined {
    const v = this.text(key, optional);
    if (v === undefined) return undefined;
    return v.trim().length > 0 ? v : this.bad(key, EMPTY_NAME);
  }

  /** A field's name: a name, and not one the wizard keeps for a field of its own. */
  fieldName(key: string): string | undefined {
    const v = this.name(key);
    if (v === undefined) return undefined;
    return KEPT_FIELD_NAMES.some((kept) => sameName(v, kept))
      ? this.bad(key, `The app builder uses the name ${quote(v)} for a field of its own. Choose another.`)
      : v;
  }

  /** An id for a new item: a non-empty string. */
  id(key: string, optional = false): string | undefined {
    const v = this.text(key, optional);
    if (v === undefined) return undefined;
    return v.length > 0 ? v : this.bad(key, `${quote(key)} must not be empty.`);
  }

  /** An id that names an item that exists; `kind` is how a person calls the item ("data type"). */
  existing(key: string, ids: Iterable<string>, kind: string, optional = false): string | undefined {
    const v = this.text(key, optional);
    if (v === undefined) return undefined;
    return new Set(ids).has(v) ? v : this.bad(key, `There is no ${kind} with the id ${quote(v)}.`);
  }

  /** A choice: one of the choices offered. */
  oneOf(key: string, choices: readonly string[], optional = false): string | undefined {
    if (!this.there(key, optional)) return undefined;
    const v = this.values[key];
    return typeof v === "string" && choices.includes(v)
      ? v
      : this.bad(key, `${quote(key)} must be one of: ${choices.join(", ")}.`);
  }

  /** True or false. */
  yesNo(key: string, optional = false): boolean | undefined {
    if (!this.there(key, optional)) return undefined;
    const v = this.values[key];
    return typeof v === "boolean" ? v : this.bad(key, `${quote(key)} must be true or false.`);
  }

  /** A number. */
  number(key: string, optional = false): number | undefined {
    if (!this.there(key, optional)) return undefined;
    const v = this.values[key];
    return typeof v === "number" && Number.isFinite(v) ? v : this.bad(key, `${quote(key)} must be a number.`);
  }

  /** A set of named values; what is inside is left to the question's own checks. */
  namedValues(key: string, optional = false): Checked | undefined {
    if (!this.there(key, optional)) return undefined;
    const v = this.values[key];
    return isNamedValues(v)
      ? new Checked(v, [...this.path, key], this.problems)
      : this.bad(key, `${quote(key)} must be a set of named values.`);
  }

  /** A list; what its entries are is left to the caller. */
  list(key: string, optional = false): unknown[] | undefined {
    if (!this.there(key, optional)) return undefined;
    const v = this.values[key];
    return Array.isArray(v) ? v : this.bad(key, `${quote(key)} must be a list.`);
  }

  /** A list of text values. */
  texts(key: string, optional = false): string[] | undefined {
    const list = this.list(key, optional);
    if (list === undefined) return undefined;
    let ok = true;
    list.forEach((entry, i) => {
      if (typeof entry === "string") return;
      ok = false;
      this.bad(key, `Each entry of ${quote(key)} must be text.`, [i]);
    });
    return ok ? (list as string[]) : undefined;
  }

  /** A list of ids, each naming an item that exists. */
  allExisting(key: string, ids: Iterable<string>, kind: string, optional = false): void {
    const list = this.texts(key, optional);
    if (list === undefined) return;
    const known = new Set(ids);
    list.forEach((entry, i) => {
      if (!known.has(entry)) this.bad(key, `There is no ${kind} with the id ${quote(entry)}.`, [i]);
    });
  }

  /** A list whose entries are each a set of named values, each checked by `declare`. */
  each(key: string, declare: (entry: Checked) => void, optional = false): void {
    const list = this.list(key, optional);
    if (list === undefined) return;
    list.forEach((entry, i) => {
      if (!isNamedValues(entry)) {
        this.bad(key, `Each entry of ${quote(key)} must be a set of named values.`, [i]);
        return;
      }
      declare(new Checked(entry, [...this.path, key, i], this.problems));
    });
  }
}

/**
 * Run a question's declared checks over an answer and give back the records, none when the
 * answer passes. An answer that is not a set of named values fails before any check runs.
 */
export function checkAnswer(answer: unknown, declare: (answer: Checked) => void): Problem[] {
  if (!isNamedValues(answer)) {
    return [{ where: "answer", path: [], sentence: "The answer must be a set of named values." }];
  }
  const problems: Problem[] = [];
  declare(new Checked(answer, [], problems));
  return problems;
}
