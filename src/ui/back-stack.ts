/**
 * Back across questions (`builder/ui-spec.md` § 3 item 2, *Back*, in appspec-design): a stack
 * of the engine's snapshots through the current run of cards.
 *
 * Before a question is answered or skipped, the session takes the engine's snapshot; once the
 * engine has taken the step, the snapshot goes on the stack with the card answers given on the
 * question's cards. Back takes the top entry off, and the session loads its snapshot, which puts
 * the question back on the floor; the card shows the last answer given. A skip is a step like an
 * answer, so Back lands on the card the skip was sent from.
 *
 * A question that ran silent (its run finished before any card, `notes/experiment-log.md`
 * entries 4 and 16) was never on screen, so Back steps over it to the last card shown: its
 * entry is taken off with the one under it.
 *
 * The stack lives in memory only and is no part of what is saved. A run ends at anything done
 * outside a card (an edit, a deletion, an event raised from the map, a reload); the session
 * empties the stack then. A pause alone does not.
 */

import type { EngineSnapshot } from "../engine/engine";
import type { CardAnswer } from "../templates";

/** One step taken on a question: the engine as it stood before, and what was given on its cards. */
export interface BackEntry {
  before: EngineSnapshot;
  /** The card answers given on the question's cards, in order. */
  given: CardAnswer[];
  /** The step was a skip, sent from the card after the ones in `given`. */
  skipped: boolean;
}

/** Where Back lands: the engine to load, and the question's cards to show again. */
export interface BackLanding {
  before: EngineSnapshot;
  given: CardAnswer[];
  skipped: boolean;
}

/** A step that showed no card: an answer whose run finished before any card. */
function silent(entry: BackEntry): boolean {
  return !entry.skipped && entry.given.length === 0;
}

export class BackStack {
  private readonly entries: BackEntry[] = [];

  /** Puts a step taken on the stack. The entry is copied, so later changes to it never reach the stack. */
  push(entry: BackEntry): void {
    this.entries.push({ before: entry.before, given: [...entry.given], skipped: entry.skipped });
  }

  /** Whether Back has a card to land on: some step under the top showed one. */
  canGoBack(): boolean {
    return this.entries.some((entry) => !silent(entry));
  }

  /**
   * Takes the steps back to the last one that showed a card, silent ones above it with it, and
   * says where to land. When no step showed a card, nothing is taken and `undefined` comes back.
   */
  back(): BackLanding | undefined {
    if (!this.canGoBack()) return undefined;
    for (;;) {
      const entry = this.entries.pop()!;
      if (!silent(entry)) return { before: entry.before, given: [...entry.given], skipped: entry.skipped };
    }
  }

  /** Ends the run: Back reaches nothing before this point. */
  clear(): void {
    this.entries.length = 0;
  }

  /** How many steps are on the stack, silent ones counted. */
  get size(): number {
    return this.entries.length;
  }
}
