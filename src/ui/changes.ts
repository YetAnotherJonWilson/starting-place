/**
 * Changes made outside a card (`builder/ui-spec.md` § 1 items 17 and 18, § 3 items 3 and 4,
 * in appspec-design): every edit and deletion the map's forms and × make reaches the engine
 * through its door (`../engine/door.ts`), never by writing the document here. The UI takes
 * the snapshot, changes a copy of the document, and hands it in; or names one item to delete;
 * or asks first what either would leave incomplete.
 *
 * A change the door takes ends the run of cards (§ 3 item 2): Back reaches nothing before it.
 */

import { handIn, incomplete, previewHandIn, previewRemove, remove, type FieldRename, type Incomplete, type ItemRef, type Preview } from "../engine/door";
import { Refusal, type Problem } from "../engine/engine";
import type { WorkingAppSpec } from "../templates";
import type { BrowserSession, StepResult } from "./session";

export type { FieldRename, Incomplete, ItemRef, Preview } from "../engine/door";

/** A preview, or the records of the refusal the change would meet. */
export type PreviewResult = { preview: Preview } | { problems: Problem[] };

function problemsOf(e: unknown): Problem[] {
  if (e instanceof Refusal && e.problems.length > 0) return e.problems;
  return [{ where: "engine", path: [], sentence: e instanceof Error ? e.message : String(e) }];
}

/** The door, as the UI uses it: refusals come back as records, never as throws. */
export class Changes {
  constructor(private readonly session: BrowserSession) {}

  /** Hands in the document as it now stands; `renamed` lists the fields the data type's form renamed. */
  handIn(doc: WorkingAppSpec, renamed: readonly FieldRename[] = []): StepResult {
    return this.take(() => this.session.throughDoor((engine) => handIn(engine, doc, { renamed })));
  }

  /** Deletes one item, with the two cascade rules (§ 1 item 18). */
  remove(item: ItemRef): StepResult {
    return this.take(() => this.session.throughDoor((engine) => remove(engine, item)));
  }

  /** What deleting the item would remove and leave incomplete. */
  previewRemove(item: ItemRef): PreviewResult {
    try {
      return { preview: this.session.throughDoor((engine) => previewRemove(engine, item)) };
    } catch (e) {
      return { problems: problemsOf(e) };
    }
  }

  /** What handing in the document would remove and leave incomplete. */
  previewHandIn(doc: WorkingAppSpec, renamed: readonly FieldRename[] = []): PreviewResult {
    try {
      return { preview: this.session.throughDoor((engine) => previewHandIn(engine, doc, { renamed })) };
    } catch (e) {
      return { problems: problemsOf(e) };
    }
  }

  /** The engine's one incomplete list: each record its item, what is missing and the fix. */
  incomplete(): Incomplete[] {
    return this.session.throughDoor((engine) => incomplete(engine));
  }

  private take(change: () => unknown): StepResult {
    try {
      change();
    } catch (e) {
      return { accepted: false, problems: problemsOf(e) };
    }
    this.session.endRun();
    return { accepted: true };
  }
}
