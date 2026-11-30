/**
 * The worklist — C4 step 3, milestone 1 (`builder/README.md` in appspec-design).
 *
 * A queue of pending template invocations plus the dispatcher that decides which question
 * the user is asked next. The dispatch policy is ratified (DQ-50, decisions.md 2026-07-31,
 * + the 2026-08-01 addendum; restated in `notes/wizard-flow.md` *Two layers*):
 *
 * - **Depth-first per answer.** Every queued invocation carries a provenance tag naming the
 *   Answer node it transitively descends from (a T9 queued by a T8 queued by a T4 belongs
 *   to that T4's answer). The dispatcher prefers items whose tag matches the chain in
 *   progress; another answer's chain starts only when the current one is drained.
 * - **Within a chain, queued order** — first queued, first asked (the addendum) — with the
 *   seven ratified invariants as overrides of that order, not instances of it:
 *     1. **T0 before T1** — a pending T0 defers T1 (both fire on the empty document).
 *     2. **T7 then T8, sequential** — a pending T8 dispatches ahead of everything else in
 *        its pool (the draft type's naming immediately follows its cardinality).
 *     3. *(retired by the reads refactor, 2026-09-01)* — was "T13 before T9-enum's second
 *        beat": with the per-type topology question gone, the tombstone gate reads the
 *        reads[] layer at answer time and no ordering constraint remains.
 *     4. **T15 after its requirements' T6 attachments** — any pending T6 defers T15
 *        (component formation materializes the requirement→dataType edges).
 *     5. **The data-modeling sub-flow holds the floor within its chain** (addendum 2,
 *        decisions.md 2026-08-01 — finding 19): while any data-modeling-family invocation
 *        (T7, T8, T9 + its sub-templates, T13, T14, T17, T18) is pending in a chain, every
 *        non-family invocation of that same chain defers. The family's interior keeps
 *        queued order under invariants 2 and 3; chainless items and other chains are
 *        untouched, with one exception for T6: a pending T7 or T8 defers every T6, and a
 *        chainless T6 (queued by a change to the document) defers while a chainless family
 *        item is pending. Keeps a sibling T6 from overwriting the one-at-a-time draft slot.
 *     6. **T15 waits while any T2 is pending** (DQ-58(a), decisions.md 2026-08-16 — the
 *        mirror of invariant 4): the builder defers component grouping simply by opening
 *        the next line of thought before the chain reaches T15, so one T15 can group
 *        requirements from several intents. Deadlock-free: T2 is never deferred.
 *     7. **T10 waits while any T20 is pending** (DQ-66, decisions.md 2026-08-27):
 *        placement precedes navigation. A triggered T10 (its ≥2-views hit typically
 *        tripped by drill-down-minted detail views, T11 species A) defers until every
 *        pending placement item has drained, so the menu it proposes is over the views
 *        the placement pass actually minted, not only the detail pages. Deadlock-free: T20
 *        is global/untagged and never deferred. Cuts across the chain preference: T20 is
 *        chainless while the T11-queued T10 carries the chain tag, so without this rule
 *        depth-first-per-answer hands the floor to T10 first (#22's wall).
 *     8. **A page's order question waits for everything but the menu question**
 *        (`notes/experiment-log.md` entry 32): T20's order card is asked once every part is
 *        made and placed, and before the menu question (which invariant 7 holds behind it).
 * - Chains take their turns in enqueue order too, so answers are worked through in the
 *   order the user gave them. **T2 is the chain source** (DQ-50's own definition), so
 *   answering a T2 hands the dispatch floor to the chain it begins — `beginChain` — and
 *   an invariant-6-deferred T15 cannot jump in ahead of the new intent's first follow-up.
 *   Dispatching a T2 leaves no chain in progress, so after the "that's everything" exit
 *   (DQ-61) the chains' remaining items — the T15s invariant 6 held back, and what each
 *   queues — dispatch oldest answer first: questions about things come in the order the
 *   things were entered.
 *
 * The worklist knows nothing of the catalog's semantics beyond template ids and targets;
 * assigning provenance to trigger hits and keeping the queue in sync with the document
 * after each mutation is the engine's job (milestone 2).
 */

import type { TemplateId } from "../templates/support";
import { ORDER_NOTE } from "../templates/t20-views";

/**
 * The data-modeling sub-flow's members (invariant 5 — the floor; addendum 2, finding 19).
 * TRIAL (reads refactor): T13 left the family — it is a read-declaration question at the
 * attach loop's end now, like T16, not a type-modeling one. T14 stays: it is still a
 * TYPE question (identity), structurally re-triggered.
 */
const DATA_MODELING_FAMILY: ReadonlySet<TemplateId> = new Set([
  "T7", "T8", "T9", "T9-enum", "T9-media", "T9-object", "T9-external-id", "T14", "T17", "T18",
]);

/** A template invocation awaiting dispatch, as the engine enqueues it. */
export interface Invocation {
  templateId: TemplateId;
  /** The node the invocation is about (an answer id, requirement id, `${typeId}.${field}`, …). */
  target?: string;
  /** Disambiguates multi-species templates (T11) or names the gate item kind (T19). */
  note?: string;
  /**
   * The DQ-50 provenance tag: the Answer node this invocation transitively descends from.
   * Absent = intake/global (T0/T1/T2, the T19/T20 gates) — such items belong to no chain.
   */
  answerId?: string;
  /**
   * Explicitly routed (an EXPLICIT_ROUTES enqueue): the item is justified by the routing
   * answer, not by current graph state, so the engine's stale-removal sweep leaves it
   * alone — the item-level face of the ROUTE_JUSTIFIED exemption (needed by DQ-58(b):
   * the T15-routed species-B T11 has no trigger hit of its own).
   */
  routed?: boolean;
}

/** A queued invocation; `seq` is its enqueue order — FIFO within a chain (the addendum). */
export interface WorklistItem extends Invocation {
  seq: number;
}

/** Serializable worklist state — session save/load (milestone 2). */
export interface WorklistSnapshot {
  items: WorklistItem[];
  seqCounter: number;
  chain?: string;
}

/** Pending-invocation identity — one pending question per (template, target), whatever queued it. */
export function invocationKey(templateId: TemplateId, target?: string): string {
  return `${templateId}:${target ?? ""}`;
}

export class Worklist {
  private items: WorklistItem[] = [];
  private seqCounter = 0;
  private chain: string | undefined;

  /** The chain in progress — the provenance tag of the last dispatched item. */
  get chainInProgress(): string | undefined {
    return this.chain;
  }

  /**
   * Hand the dispatch floor to a chain directly — the answered-T2 hand-off (T2 is the
   * chain source, DQ-50; ratified with DQ-58(a)): the new answer's chain is the chain in
   * progress from the moment the answer exists, so a deferred older item cannot dispatch
   * ahead of the new intent's first follow-up.
   */
  beginChain(answerId: string | undefined): void {
    this.chain = answerId;
  }

  /** Read-only view of the pending items, in enqueue order. */
  get pending(): readonly WorklistItem[] {
    return this.items;
  }

  get size(): number {
    return this.items.length;
  }

  has(templateId: TemplateId, target?: string): boolean {
    return this.items.some((i) => invocationKey(i.templateId, i.target) === invocationKey(templateId, target));
  }

  /**
   * Queue an invocation. Deduplicates on (template, target): re-queueing a pending question
   * returns the existing item unchanged (first provenance wins — the engine re-evaluates
   * triggers after every mutation, and a still-unanswered question must not multiply or
   * lose its place in line).
   */
  enqueue(inv: Invocation): WorklistItem {
    const existing = this.items.find(
      (i) => invocationKey(i.templateId, i.target) === invocationKey(inv.templateId, inv.target),
    );
    if (existing) return existing;
    const item: WorklistItem = { ...inv, seq: this.seqCounter++ };
    this.items.push(item);
    return item;
  }

  /** Drop a pending invocation (engine sync: its trigger no longer fires). */
  remove(templateId: TemplateId, target?: string): boolean {
    const idx = this.items.findIndex(
      (i) => invocationKey(i.templateId, i.target) === invocationKey(templateId, target),
    );
    if (idx === -1) return false;
    this.items.splice(idx, 1);
    return true;
  }

  /**
   * Dispatch: remove and return the next invocation to ask, under the ratified policy.
   * Whenever the list is nonempty this returns an item — every deferral names a pending
   * blocker, and every blocker chain grounds out in an undeferred item (T0, the
   * data-modeling family, and a placement T20 are never deferred), so eligibility cannot be empty.
   */
  next(): WorklistItem | undefined {
    const eligible = this.items.filter((i) => !this.deferred(i));
    if (eligible.length === 0) return undefined;
    const inChain = this.chain === undefined ? [] : eligible.filter((i) => i.answerId === this.chain);
    const pool = inChain.length > 0 ? inChain : eligible;
    // Invariant 2: a pending T8 dispatches ahead of everything else in its pool.
    const t8 = pool.filter((i) => i.templateId === "T8");
    const pick = (t8.length > 0 ? t8 : pool).reduce((a, b) => (a.seq <= b.seq ? a : b));
    this.items.splice(this.items.indexOf(pick), 1);
    // The floor follows the dispatched item. A T2 belongs to no chain, so asking one leaves
    // no chain in progress: answered with an intent, `beginChain` hands the floor to the
    // chain it begins; closed with "that's everything" (or skipped), the floor stays empty,
    // so the chains' held-back items — the invariant-6-deferred T15s — dispatch oldest
    // answer first, in the order the answers were given.
    this.chain = pick.answerId;
    return pick;
  }

  /**
   * Dispatch one named invocation ahead of its turn (a person's "go to it", experiment-log
   * entry 36): removed and returned, the floor following it, unless an invariant defers it
   * now; then `undefined`, with nothing changed.
   */
  take(templateId: TemplateId, target?: string): WorklistItem | undefined {
    const item = this.items.find((i) => invocationKey(i.templateId, i.target) === invocationKey(templateId, target));
    if (item === undefined || this.deferred(item)) return undefined;
    this.items.splice(this.items.indexOf(item), 1);
    this.chain = item.answerId;
    return item;
  }

  /** Put a dispatched item back in its place in line (its `seq` kept). */
  putBack(item: WorklistItem): void {
    if (this.has(item.templateId, item.target)) return;
    const at = this.items.findIndex((i) => i.seq > item.seq);
    if (at === -1) this.items.push({ ...item });
    else this.items.splice(at, 0, { ...item });
  }

  /** Serialize for session save; dispatch state (`chain`) is part of the session by design. */
  snapshot(): WorklistSnapshot {
    return {
      items: this.items.map((i) => ({ ...i })),
      seqCounter: this.seqCounter,
      ...(this.chain !== undefined ? { chain: this.chain } : {}),
    };
  }

  static restore(snap: WorklistSnapshot): Worklist {
    const wl = new Worklist();
    wl.items = snap.items.map((i) => ({ ...i }));
    wl.seqCounter = snap.seqCounter;
    wl.chain = snap.chain;
    return wl;
  }

  /** Invariants 1, 3, 4, 5 (with its T6 clause), 6, 7, 8 — deferrals: the item must wait while its named blocker is pending. */
  private deferred(item: WorklistItem): boolean {
    // Invariant 5: the data-modeling sub-flow holds the floor within its chain — a chain's
    // pending family item defers that chain's non-family items. Deadlock-free: family items
    // are never deferred by this clause.
    if (
      item.answerId !== undefined &&
      !DATA_MODELING_FAMILY.has(item.templateId) &&
      this.items.some((i) => i.answerId === item.answerId && DATA_MODELING_FAMILY.has(i.templateId))
    ) {
      return true;
    }
    switch (item.templateId) {
      case "T1":
        return this.items.some((i) => i.templateId === "T0");
      // (Invariant 3 retired — reads refactor: no T13-before-T9-enum ordering remains.)
      case "T6":
        // Invariant 5's one-draft guard, beyond a chain: the session holds one type being
        // drafted, so while its T7 or T8 is pending no T6 is asked, whatever its chain; and
        // a chainless T6 (one a change to the document queued) waits for the chainless
        // data-modeling questions, as a chain's T6 waits for its own. Two requirements left
        // with no data at once would otherwise trade the draft back and forth forever.
        return this.items.some(
          (i) =>
            i.templateId === "T7" ||
            i.templateId === "T8" ||
            (item.answerId === undefined && i.answerId === undefined && DATA_MODELING_FAMILY.has(i.templateId)),
        );
      case "T15":
        // Invariant 4 (a pending T6) + invariant 6 (a pending T2 — DQ-58(a)).
        return this.items.some((i) => i.templateId === "T6" || i.templateId === "T2");
      case "T10":
        // Invariant 7 (DQ-66): placement precedes navigation — any pending T20 defers
        // T10, whatever chain either belongs to. A page's order question is a T20 too, so
        // the menu question also waits for the order cards.
        return this.items.some((i) => i.templateId === "T20");
      case "T20":
        // Invariant 8 (the order card, experiment-log entry 32): a page's order is asked
        // once every part is made and placed — any pending question but the menu's and
        // another order question defers it. Deadlock-free: only T10 waits on a T20, and an
        // order question never waits on a T10. A placement T20 is never deferred.
        return (
          item.note === ORDER_NOTE &&
          this.items.some((i) => i.templateId !== "T10" && !(i.templateId === "T20" && i.note === ORDER_NOTE))
        );
      default:
        return false;
    }
  }
}
