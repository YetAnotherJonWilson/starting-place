/**
 * Reading a file for Open a file and writing one for Export (`builder/ui-spec.md` § 1 items 9
 * and 13, in appspec-design), apart from the page so it can be tested without one.
 *
 * Export is the working document alone, as JSON, named after the app: lower case, joined by
 * hyphens, with `.appspec.json` (`notes/build-log.md` entry 19), or `untitled-app` while it
 * has no name. A file opened is either such a document, started through the engine's door
 * (`openDocument`: what it settles counts as answered, so a finished one opens finished), or a
 * saved record with its version (`loadRecord`), told apart by the record's `version` and
 * `bookkeeping` fields. A file that will not open gives the reasons as sentences, and nothing
 * of the app open now changes. A document the check passes but the engine cannot walk is
 * refused as damaged.
 */

import type { WorkingAppSpec } from "../templates";
import { FILE_WORDS } from "../templates/file-words";
import { openDocument } from "../engine/door";
import type { Engine } from "../engine/engine";
import { Refusal } from "../engine/problems";
import { dropTextKind, loadRecord } from "../engine/record";
import { slugOf as fileName } from "./slug";

/** A file read: the engine it starts, or the reasons it will not open. */
export type OpenFileResult = { opened: true; engine: Engine } | { opened: false; reasons: string[] };

/** The export's file name for a document. */
export function exportName(doc: WorkingAppSpec): string {
  const name = doc.app?.name;
  return `${name === undefined || name.trim() === "" ? FILE_WORDS.untitledFile : fileName(name)}.appspec.json`;
}

/** The export's text: the document alone. */
export function exportText(doc: WorkingAppSpec): string {
  return JSON.stringify(doc, null, 2) + "\n";
}

/** Whether a parsed file is a saved record rather than a document. */
function isRecord(value: unknown): boolean {
  return typeof value === "object" && value !== null && !Array.isArray(value) && ("bookkeeping" in value || "version" in value);
}

/** Reads a file's text: a document or a saved record, or the reasons it will not open. */
export function openFileText(text: string): OpenFileResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { opened: false, reasons: [FILE_WORDS.notJson] };
  }
  if (isRecord(parsed)) {
    const result = loadRecord(parsed);
    return result.opened ? { opened: true, engine: result.engine } : { opened: false, reasons: unique(result.problems.map((p) => p.sentence)) };
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed) || !("appspec" in parsed)) {
    return { opened: false, reasons: [FILE_WORDS.notAppSpec] };
  }
  // A document written before "text" left the built-in kinds opens with those pieces' kind unchosen.
  dropTextKind(parsed);
  try {
    return { opened: true, engine: openDocument(parsed) };
  } catch (e) {
    if (e instanceof Refusal) return { opened: false, reasons: unique(e.problems.map((p) => p.sentence)) };
    // The check passed but the engine could not walk the document: nothing known does this now.
    return { opened: false, reasons: [FILE_WORDS.damaged] };
  }
}

/** Whether an app is in progress, so opening a file would replace something. */
export function inProgress(doc: WorkingAppSpec): boolean {
  return doc.app !== undefined || doc.answers.length > 0 || doc.requirements.length > 0;
}

function unique(sentences: string[]): string[] {
  return [...new Set(sentences)];
}
