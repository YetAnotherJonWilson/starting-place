/**
 * The engine shell — C4 step 3, milestone 2 (`builder/README.md` in appspec-design).
 *
 * The ask/answer loop over the template catalog: one interface — next question out, one
 * answer in, document evolves. The engine owns the three pieces of live state the design
 * docs assign it: the working document (`WorkingAppSpec`), the session (`SessionState`,
 * finding 10 — persisted alongside the document, never a document slot), and the worklist
 * (milestone 1). The catalog stays pure data; every rule the engine adds on top of it is a
 * transcription of something ratified, cited inline.
 *
 * ## How the worklist is kept in sync (after every mutation)
 *
 * Two queue sources, in this order:
 *
 * 1. **The answered template's declared `queues` list, in declared order** — the flow doc's
 *    "what it queues next", which the DQ-50 addendum makes the within-chain dispatch order
 *    (first queued, first asked). Most queued templates have doc-computable triggers, so
 *    their concrete targets come from the trigger sweep (matched to the declared list's
 *    order); the handful the sweep cannot discover — queued-only templates (T16,
 *    T9-external-id) and loop continuations whose trigger covers only the initial state
 *    (T9's self-queue) — are materialized by the explicit-route table below, whose target
 *    derivations are the flow doc's own prose (e.g. T6 routes T16 for the requirement it
 *    was attaching).
 * 2. **The full trigger sweep** — every template's trigger over the mutated document
 *    ("when the user creates a node, edges implied by the schema but not yet filled in get
 *    queued as questions"). Hits not consumed by (1) enqueue in catalog order. A hit is
 *    skipped when already pending (dedup keeps its place in line — ratified) or when its
 *    invocation key is in the asked ledger (the ledger's whole purpose, finding 10: a
 *    declined default must not re-fire). Explicitly routed items bypass the ledger — an
 *    elicited routing answer always asks (e.g. T19's "build it" re-queues a T15 the ledger
 *    already carries).
 *
 * The sweep also REMOVES pending items whose trigger no longer fires (the milestone-1
 * `remove` hook: a requirement bound by a sibling's T15 grouping, a node deleted at the
 * T19 gate). Removal applies only to trigger-authoritative templates — exempt are the
 * event/routing-justified ones ({T2, T9, T16, T9-external-id}), whose pending items are
 * justified by a routing answer or user event, not by current graph state, and any item
 * enqueued through an explicit route (`routed` — the item-level face of the same
 * exemption; DQ-58(b)'s species-B T11 has no trigger hit of its own).
 *
 * ## Provenance (DQ-50)
 *
 * Every enqueued item inherits the answered invocation's chain tag — transitive descent,
 * DQ-50's own definition ("a T9 queued by a T8 queued by a T4 belongs to that T4's
 * answer"). T2 is the chain *source*: items enqueued from a T2 answer carry the newly
 * created answer's id. Intake/global templates ({T0, T1, T2, T19, T20}) always enqueue
 * untagged — they belong to no chain (the milestone-1 contract).
 *
 * ## The ledger
 *
 * The engine adds every answered invocation to `session.asked` — the catalog reads the
 * ledger but never writes it; its lifecycle is the engine's by design (finding 10). A
 * template that re-opens itself (T10, DQ-66) has no once-ever key: its trigger is its
 * only re-fire guard.
 *
 * ## Session save/load and emission
 *
 * `save()`/`load()` round-trip the document + session + worklist (+ the outstanding
 * question, if any) through plain JSON. `emit()` produces the final `AppSpec` under the
 * document conventions (absent = empty for `dataTypes`/`methods`; no `"//"`
 * annotations — those are hand-authored, transcription note 3) and refuses an incomplete
 * document, naming the holes. `app.author` is supplied by the driver at emission, never
 * asked (T1's note).
 *
 * The replay harness (answer scripts asserting the expected question at every step) is
 * milestone 3; the wall state as a structured driver outcome is step 4. Here, a drained
 * worklist simply means `nextQuestion()` returns undefined — quiescent.
 */

import { SIZES, reconcileLayouts, renameIn } from "./layout-tree";
import type { AppMeta, AppSpec, DataType, RequirementType } from "../types/appspec";
import {
  askedKey,
  catalogById,
  emptySession,
  evaluateTriggers,
  clientMergedTypeIds,
  findComponent,
  findType,
  type AnyTemplate,
  type Asking,
  type CardAnswer,
  type RunStep,
  type Choice,
  type ChoiceGroup,
  type DraftDataType,
  type PendingField,
  type InlayDefinition,
  type PublishedDefinition,
  type QuestionWords,
  type ResponseMode,
  type SessionState,
  type TemplateId,
  type WorkingAppSpec,
} from "../templates";
import { idsInDocument, newId, retireGone, takenIdProblems } from "./ids";
import { danglingProblems } from "./incomplete";
import { Refusal, type Problem } from "./problems";
import { skipRefusals } from "./skip";
import { validate } from "./validate";
import { invocationKey, Worklist, type WorklistItem, type WorklistSnapshot } from "./worklist";
import { ORDER_NOTE } from "../templates/t20-views";

export { foldName, sameName } from "./names";
export { joinSentences, Refusal, type Problem } from "./problems";

// ---------------------------------------------------------------------------
// The engine's rule tables (each a transcription, per the header)
// ---------------------------------------------------------------------------

/** Intake/global templates — enqueue untagged; they belong to no chain (milestone 1). */
const GLOBAL_TEMPLATES: ReadonlySet<TemplateId> = new Set(["T0", "T1", "T2", "T19", "T20"]);

/**
 * Templates whose pending items are justified by a routing answer or user event rather
 * than current graph state — exempt from stale-removal (T9's trigger covers only the
 * zero-fields state by design; T16/T9-external-id are queued-only; T2 is event-queued).
 */
export const ROUTE_JUSTIFIED: ReadonlySet<TemplateId> = new Set(["T2", "T9", "T13", "T16", "T9-external-id"]);

/** Pre-mutate context the explicit routes need (captured before `mutate` clears it). */
interface RouteContext {
  answered: WorklistItem;
  answer: unknown;
  /** The working document (post-mutate at route time — routes may read node types). */
  doc: WorkingAppSpec;
  /** `session.pendingField.dataTypeId` before T9-media's mutate deletes it. */
  pendingFieldTypeId?: string;
}

/**
 * Explicit queue routes — the queued templates the trigger sweep cannot discover, with
 * their target derivations from the flow doc's prose. Keyed `${from}→${to}`.
 */
const EXPLICIT_ROUTES: Record<string, (ctx: RouteContext) => string | undefined> = {
  // T6's whose-records follow-up routes the read's declaration for the requirement being
  // attached (finding 13 re-shaped by the reads refactor): a set → T13, network/derived → T16.
  "T6→T13": (ctx) => ctx.answered.target,
  "T6→T16": (ctx) => ctx.answered.target,
  // T6's attach loop (DQ-64, decisions.md 2026-08-20): every attaching arm re-offers T6 on
  // the same requirement — the T9-loop pattern (the trigger covers only the empty state, so
  // the continuation is a self-route). The routed item bypasses the asked ledger and
  // survives sweeps; a `new` arm's re-offer rides out the modeling sub-flow under
  // invariant 5 and fires when the family drains. The `nothing-else` decline simply does
  // not re-queue — that ends the loop.
  "T6→T6": (ctx) => ctx.answered.target,
  // T9's field loop: "add another" firings are the self-queue (the trigger covers only the
  // no-fields state); each sub-flow returns to the same type's loop.
  "T9→T9": (ctx) => ctx.answered.target,
  "T9-enum→T9": (ctx) => ctx.answered.target?.split(".")[0],
  "T9-object→T9": (ctx) => ctx.answered.target?.split(".")[0],
  "T9-external-id→T9": (ctx) => ctx.answered.target?.split(".")[0],
  "T9-media→T9": (ctx) => ctx.pendingFieldTypeId,
  "T13→T9": (ctx) => ctx.answered.target,
  // T9's external-catalog pick routes its authorities sub-step (queued-only).
  "T9→T9-external-id": (ctx) => {
    const fieldName = (ctx.answer as { fieldName?: string }).fieldName;
    return fieldName === undefined ? undefined : `${ctx.answered.target}.${fieldName}`;
  },
  // T2's text answer queues the chain-drain re-offer (DQ-61, decisions.md 2026-08-17):
  // wizard-led intake — "is there anything else?" dispatches once the new chain drains.
  // Worklist.enqueue's (template, target) dedup IS the no-double-fire guard: one T2 is
  // pending at a time, whether a re-offer or a "new line of thought".
  "T2→T2": () => undefined,
  // The T19 gate's "build it" / "place it" re-queue work the ledger may already carry.
  "T19→T15": (ctx) => ctx.answered.target,
  "T19→T20": (ctx) => ctx.answered.target,
  // T15's two-linked answer routes T11 species B AT THE INPUT component (DQ-58(b),
  // decisions.md 2026-08-16): the trigger computes species-A (list) targets only, and the
  // mutate writes `parameterizes` on its target — so the queued item must carry the pure
  // `do-ui` group's component, derived from the answer that chose two. The wire arm
  // (DQ-62, decisions.md 2026-08-17) pins the input end explicitly instead — a late
  // arrival's answer has only its own group, which need not be the do-ui one.
  // The group's component id is the one it ended up with, supplied or made: T15 appends
  // one component per group, in the answer's order, so the answer's groups are the last
  // components of the document at route time.
  "T15→T11": (ctx) => {
    const a = ctx.answer as {
      groups?: { requirementIds: string[] }[];
      wire?: { inputComponentId: string };
    };
    if (a.wire !== undefined) return a.wire.inputComponentId;
    const groups = a.groups ?? [];
    const typeOf = (rid: string) => ctx.doc.requirements.find((r) => r.id === rid)?.type;
    const index = groups.findIndex(
      (g) => g.requirementIds.length > 0 && g.requirementIds.every((rid) => typeOf(rid) === "do-ui"),
    );
    if (index < 0) return undefined;
    return ctx.doc.components[ctx.doc.components.length - groups.length + index]?.id;
  },
};

// ---------------------------------------------------------------------------
// Presentation + persistence shapes
// ---------------------------------------------------------------------------

/** A dispatched question, presented: the invocation plus the catalog's asking surface. */
export interface AskedQuestion {
  templateId: TemplateId;
  target?: string;
  note?: string;
  /** The DQ-50 chain tag (absent = intake/global). */
  answerId?: string;
  /** The card's title where the template has finished words (T0, T1, T2); the template's own title otherwise. */
  title: string;
  /** Resolved against the live document/session when the template's prompt is computed. */
  prompt: string;
  /** The template's structural hint (decisions.md 2026-08-14), when it has one. */
  guidance?: string;
  /**
   * The card's finished words, each present only when the template gives it
   * (`QuestionWords` in `src/templates/support.ts`): the explanation under the question, a
   * label for each part of an answer with more than one part (keyed by the answer's key),
   * the button's label, and the label of an exit offered apart from `choices`.
   */
  explanation?: string;
  partLabels?: Record<string, string>;
  buttonLabel?: string;
  exitLabel?: string;
  responseMode: ResponseMode | ResponseMode[];
  /**
   * Resolved option set (computed options evaluated against the live document/session):
   * each choice its `label`, its `secondLine` when it has one, and its `value` (the piece
   * of the answer it settles, as the answer's own keys) when that is settled.
   */
  choices?: Choice[];
  /**
   * Headers over part of `choices`, each naming its choices by label (a sort, never a
   * filter — every grouped entry is also in `choices`).
   */
  groups?: ChoiceGroup[];
  /** The wizard-led default this question proposes, as data (T10's menu — DQ-66). */
  proposal?: unknown;
  /**
   * The question's run of cards, when its template has one (`src/templates/cards.ts`): the
   * answers given on this question's earlier cards in, the next card or the finished answer
   * out. Pure: it reads a copy of the document and session taken when the question was
   * presented. Not enumerable, so it never travels in a saved session or a transcript and
   * a question compares equal to its own presentation after a save and load.
   */
  readonly run?: (sofar: readonly CardAnswer[]) => RunStep;
}

export interface SerializedSession {
  pendingClassifications: [string, RequirementType[]][];
  answerZero: string[];
  /**
   * Older saves only: requirements whose T6 took the retired `skip` choice. Load turns each
   * into T6's ledger key, which is what a skip now writes; save never writes it.
   */
  skippedData?: string[];
  /** Requirements named as pieces of a broken-down answer; absent when none (and in older saves). */
  namedPieces?: string[];
  /** Reads whose records are worked out from other data (T6's whose-records answer); absent when none. */
  derivedReads?: string[];
  /** Published types adopted at T6, with their definitions as consulted; absent when none. */
  publishedTypes?: [string, PublishedDefinition][];
  /** Inlay components' definitions as handed in at T12, by AT-URI; absent when none. */
  inlayDefinitions?: [string, InlayDefinition][];
  draftDataType?: DraftDataType;
  pendingField?: PendingField;
  asked: string[];
  generationRequested: boolean;
  /** The top-level views navigation has been offered over (DQ-66); absent in older saves. */
  navViewSet?: string[];
  /** Ids that have left the document, never made again; absent when none (and in older saves). */
  retiredIds?: string[];
}

/** Plain-JSON session save: document + session + worklist + the outstanding question. */
export interface EngineSnapshot {
  doc: WorkingAppSpec;
  session: SerializedSession;
  worklist: WorklistSnapshot;
  current?: WorklistItem;
}

// ---------------------------------------------------------------------------
// The engine
// ---------------------------------------------------------------------------

export class Engine {
  readonly doc: WorkingAppSpec;
  readonly session: SessionState;
  private readonly worklist: Worklist;
  /** The dispatched-but-unanswered question, if any. */
  private current: WorklistItem | undefined;

  private constructor(doc: WorkingAppSpec, session: SessionState, worklist: Worklist, current?: WorklistItem) {
    this.doc = doc;
    this.session = session;
    this.worklist = worklist;
    this.current = current;
  }

  /** A fresh session on the empty document; the initial sweep queues intake (T0, then T1). */
  static start(): Engine {
    const engine = new Engine(
      { appspec: "0", answers: [], requirements: [], components: [], views: [] },
      emptySession(),
      new Worklist(),
    );
    engine.sync(undefined, []);
    return engine;
  }

  /** Read-only view of the pending queue (for drivers/tests; dispatch stays `nextQuestion`). */
  get pending(): readonly WorklistItem[] {
    return this.worklist.pending;
  }

  /**
   * The next question to ask — dispatching one from the worklist if none is outstanding.
   * Returns the same question until `answer` is called (re-asking is presentation, not
   * dispatch). Undefined = quiescent: nothing pending anywhere.
   */
  nextQuestion(): AskedQuestion | undefined {
    if (this.current === undefined) this.current = this.worklist.next();
    if (this.current === undefined) return undefined;
    return this.present(this.current);
  }

  /**
   * Apply the user's answer to the outstanding question: mutate the document, ledger the
   * invocation, and re-sync the worklist (declared queues first, then the trigger sweep).
   * A refused answer is thrown as a `Refusal`, which carries the list of records
   * (`problems`); its message is the records' sentences joined. An answer is refused by
   * its template's declared checks before anything is written, by the template as it
   * writes, or, once the template has written, by the check of the whole document
   * (`validate`), whose records are about the document. The document may be part written
   * when either of the last two refuses: the caller restores (the driver does).
   */
  answer(answer: unknown): void {
    const answered = this.current;
    if (answered === undefined) throw new Error("no question is outstanding — call nextQuestion() first");
    const template = this.template(answered.templateId);
    const ctx: RouteContext = {
      answered,
      answer,
      doc: this.doc,
      ...(this.session.pendingField !== undefined
        ? { pendingFieldTypeId: this.session.pendingField.dataTypeId }
        : {}),
    };
    // The question's own checks of the answer, before it writes anything
    // (`builder/ui-spec.md` § 3 item 8, "Answer checks"): each record is about the answer.
    const unmet = template.checks(this.doc, this.session, answer, answered.target);
    if (unmet.length > 0) throw new Refusal(unmet);
    // A template refuses as it writes by throwing a `Refusal`, whose records say where; it
    // passes through. Anything else a template throws is a bug, and passes through as the
    // error it is.
    const answersBefore = this.doc.answers.length;
    const idsBefore = idsInDocument(this.doc);
    template.mutate(this.doc, this.session, answer, answered.target);
    // A view laid out by hand keeps holding its components at all three sizes when a
    // template adds or removes one (`./layout-tree.ts`).
    reconcileLayouts(this.doc.views);
    // The check of the whole document, after the template has written
    // (`builder/ui-spec.md` § 3 item 8, "One validator"). Nothing is undone here: the
    // caller's copy and restore puts the document back.
    const wrong = validate(this.doc, { inlayDefinitions: this.session.inlayDefinitions });
    if (wrong.length > 0) throw new Refusal(wrong);
    retireGone(this.session, idsBefore, this.doc);
    this.session.asked.add(askedKey(answered.templateId, answered.target));
    // Re-opened invocations (DQ-53): un-ledger them so the coming sweep can re-ask.
    for (const r of template.reopens?.(this.doc, this.session, answer, answered.target) ?? []) {
      this.session.asked.delete(askedKey(r.templateId, r.target));
    }
    this.current = undefined;
    // Chain tag for everything this answer queues: transitive descent (DQ-50). T2 starts
    // a new chain — its follow-ups belong to the answer it just created, under the id that
    // answer ended up with, supplied or made. The "that's everything" exit creates none.
    const chainId =
      answered.templateId === "T2"
        ? this.doc.answers.length > answersBefore
          ? this.doc.answers[this.doc.answers.length - 1]!.id
          : undefined
        : answered.answerId;
    // T2 is the chain source (DQ-50): answering it with intent text hands the dispatch
    // floor to the chain it begins, so an invariant-6-deferred item (DQ-58(a)) cannot
    // dispatch ahead of the new intent's first follow-up. The DQ-61 "that's everything"
    // exit creates no chain, and asking the T2 left no chain in progress (Worklist.next), so
    // the deferred T15s then dispatch oldest answer first.
    if (answered.templateId === "T2" && chainId !== undefined) this.worklist.beginChain(chainId);
    const queuedIds = template.queues(this.doc, this.session, answer, answered.target);
    this.sync(chainId, queuedIds, ctx);
  }

  /**
   * Skip the outstanding question for now (`builder/ui-spec.md` § 1 item 5;
   * `notes/wizard-flow.md`, "Skip for now", 2026-11-28): one step, the same from every card,
   * never one of a question's choices. Nothing is written to the document; the question is
   * marked asked in the ledger, as an answer marks it, so it does not come back by itself;
   * what the template names to follow a skip (`afterSkip`) is queued, under the skipped
   * question's chain. Refused, writing nothing, on the three questions whose cards offer no
   * Skip (`./skip.ts`, ruled 2026-11-28, third); the question stays outstanding.
   */
  skip(): void {
    const skipped = this.current;
    if (skipped === undefined) throw new Error("no question is outstanding — call nextQuestion() first");
    const refused = skipRefusals(skipped);
    if (refused.length > 0) throw new Refusal(refused);
    const template = this.template(skipped.templateId);
    this.session.asked.add(askedKey(skipped.templateId, skipped.target));
    this.current = undefined;
    this.sync(skipped.answerId, template.afterSkip ?? [], { answered: skipped, answer: undefined, doc: this.doc });
  }

  /** Whether `skip` would take the question now asked: false when none is, or it is one of the three. */
  canSkip(): boolean {
    this.nextQuestion();
    return this.current !== undefined && skipRefusals(this.current).length === 0;
  }

  /**
   * User event: start a new line of thought — the door back into intake after the
   * "that's everything" exit (DQ-61, decisions.md 2026-08-17); the T2→T2 re-offer covers
   * the common path. Queued untagged; the answer it captures starts a new chain. It is
   * not an interruption (decisions.md 2026-11-26, thirteenth): the browser UI withholds
   * its control while a re-offer is waiting. The engine does not refuse it then: the
   * (template, target) dedup in Worklist.enqueue keeps the one waiting T2 in its place,
   * so the event changes nothing (the DQ-61 no-double-fire rule).
   */
  newLineOfThought(): void {
    this.worklist.enqueue({ templateId: "T2" });
  }

  /**
   * User event: revisit an existing data type's fields (DQ-52, decisions.md 2026-08-02 —
   * the ratified field-addition sliver of OQ-flow-4). Re-enqueues the type's normal T9
   * loop; append-only by construction (T9 only adds). Untagged, like every user event;
   * T9 is route/event-justified, so the pending item survives sweeps, and direct enqueue
   * bypasses the asked ledger — an elicited event always asks.
   */
  revisitFields(dataTypeId: string): void {
    if (findType(this.doc, dataTypeId) === undefined) {
      throw new Refusal([
        { where: "answer", path: ["dataTypeId"], sentence: `cannot revisit fields: no data type ${dataTypeId}` },
      ]);
    }
    this.worklist.enqueue({ templateId: "T9", target: dataTypeId });
  }

  /**
   * User event: revisit an existing declared read (DQ-60, decisions.md 2026-08-19 — the
   * DQ-52 mirror, was `revisitMethod` before the reads refactor's mechanical rename;
   * WIDENED by DQ-71, ruled 2026-09-03, and by the typed-inputs ruling, 2026-09-04).
   * Re-enqueues T16 targeted at the READ (elsewhere T16's target is the read requirement).
   * The fill answer may do exactly four things, each set-when-absent: ADD inputs the read
   * does not declare (the original door — an input may not forward-reference an unmodeled
   * type, so a late reference is authored honestly once the type exists), SET a starting
   * source on a declared input that has none (#24's default kind: the Settings singleton is
   * modeled rounds after the board read), SET an absent `inputFollows` (the DQ-71 follow, so
   * the existing read is revised rather than twinned), and REWORD `description`. Nothing
   * else: editing `scope`/`returns`/`rowFacet`/`orderBy`, unbinding, retiring stay
   * OQ-flow-4's open slivers.
   * Untagged, like every user event; T16 is route/event-justified, so the pending item
   * survives sweeps, and direct enqueue bypasses the asked ledger.
   */
  revisitRead(readId: string): void {
    if (!(this.doc.reads ?? []).some((r) => r.id === readId)) {
      throw new Refusal([{ where: "answer", path: ["readId"], sentence: `cannot revisit read: no read ${readId}` }]);
    }
    this.worklist.enqueue({ templateId: "T16", target: readId });
  }

  /**
   * User event: combine two placed components into a first-party group (DQ-57,
   * decisions.md 2026-08-15 — the ratified merge sliver of OQ-flow-4). Composition, never
   * fusion: mints a `componentType:"group"` component whose single ordered `children` slot
   * holds both components in their PRIOR VIEW ORDER (whatever order the user pointed in);
   * the group takes the earlier child's view position and both children leave the view
   * lists (slot placement counts as placed at T19 — the DQ-48/49 clause extended). The
   * group binds NO requirement — a pure display grouping has no behavior to trace; the
   * children stay first-class with their realizations, bindings, and traces, and an
   * internal `parameterizes` edge survives untouched. No realization clears and T12 never
   * re-fires (DQ-53's clear-and-re-ask is the JOIN rule, not this). Not answer-borne:
   * `answers[]` is untouched. The optional `name` is the event's one prompt. The group's id
   * is the optional `id` when given, refused when it already appears in the snapshot;
   * otherwise the engine makes it like every other new item's (`schema/v0.md` § Validity,
   * *Ids*), never from the name.
   */
  combineComponents(firstId: string, secondId: string, name = "component group", givenId?: string): string {
    if (firstId === secondId) {
      // About the two ids together, so no one key of the event: the path is empty.
      throw new Refusal([{ where: "answer", path: [], sentence: `cannot combine a component with itself: ${firstId}` }]);
    }
    // View position (viewIndex, slotIndex) — the event points at two PLACED components,
    // and the ruling's mechanics (earlier child's position, prior view order) are defined
    // over view top-levels; a slotted child or an unplaced component has no position here.
    const position = (id: string): [number, number] | undefined => {
      for (const [vi, v] of this.doc.views.entries()) {
        const ci = v.componentIds.indexOf(id);
        if (ci !== -1) return [vi, ci];
      }
      return undefined;
    };
    const positions: Record<string, [number, number]> = {};
    for (const [key, id] of [["firstId", firstId], ["secondId", secondId]] as const) {
      if (findComponent(this.doc, id) === undefined) {
        throw new Refusal([{ where: "answer", path: [key], sentence: `cannot combine: no component ${id}` }]);
      }
      const pos = position(id);
      if (pos === undefined) {
        throw new Refusal([
          {
            where: "answer",
            path: [key],
            sentence: `cannot combine: component ${id} is not placed on a view's top level (DQ-57 — the event points at two placed components)`,
          },
        ]);
      }
      positions[id] = pos;
    }
    const [a, b] = positions[firstId]!, [c, d] = positions[secondId]!;
    const firstIsEarlier = a < c || (a === c && b < d);
    const earlierId = firstIsEarlier ? firstId : secondId;
    const laterId = firstIsEarlier ? secondId : firstId;
    // The group's id: the one given, or one the engine makes.
    const snapshot = { doc: this.doc, session: this.session };
    if (givenId !== undefined) {
      if (typeof givenId !== "string" || givenId.length === 0) {
        throw new Refusal([{ where: "answer", path: ["id"], sentence: "“id” must be text that is not empty." }]);
      }
      const taken = takenIdProblems(snapshot, { id: givenId }, ["id"]);
      if (taken.length > 0) throw new Refusal(taken);
    }
    const id = givenId ?? newId(snapshot, "component");
    // The group takes the earlier child's view position; both children leave the lists.
    for (const v of this.doc.views) {
      v.componentIds = v.componentIds
        .map((cid) => (cid === earlierId ? id : cid))
        .filter((cid) => cid !== laterId);
      // A view laid out by hand: the group takes the earlier child's slot at each size.
      if (v.layout !== undefined) for (const size of SIZES) v.layout[size] = renameIn(v.layout[size], earlierId, id);
    }
    reconcileLayouts(this.doc.views);
    this.doc.components.push({
      id,
      name,
      bindings: { slots: { children: { componentIds: [earlierId, laterId] } } },
      componentType: "group",
      origin: "first-party",
    });
    this.sync(undefined, []);
    return id;
  }

  /**
   * The document door's swap (`./door.ts`; call it through the door, which validates first
   * and settles the session): the document as it now stands replaces the working one, the
   * pending items and the outstanding question `drop` names are dropped, and the sweep runs.
   */
  replaceDocument(doc: WorkingAppSpec, drop: (item: WorklistItem) => boolean): void {
    retireGone(this.session, idsInDocument(this.doc), doc);
    const working = this.doc as unknown as Record<string, unknown>;
    for (const key of Object.keys(working)) delete working[key];
    Object.assign(working, doc);
    for (const item of [...this.worklist.pending]) if (drop(item)) this.worklist.remove(item.templateId, item.target);
    if (this.current !== undefined && drop(this.current)) this.current = undefined;
    this.sync(undefined, []);
  }

  /** The dispatched-but-unanswered question's invocation, if any (for the door). */
  get outstanding(): WorklistItem | undefined {
    return this.current;
  }

  /**
   * User event: ask this pending question now (a record's "go to it" in the dialog workflow,
   * `notes/experiment-log.md` entry 36). The question outstanding, if another, goes back to its
   * place in line. False, with nothing changed, when the question is not pending or the
   * dispatch order holds it back now (a draft's naming first, say).
   */
  askFirst(templateId: TemplateId, target?: string): boolean {
    const current = this.current;
    if (current !== undefined && current.templateId === templateId && current.target === target) return true;
    if (current !== undefined) this.worklist.putBack(current);
    const taken = this.worklist.take(templateId, target);
    if (taken === undefined) {
      if (current !== undefined) this.worklist.remove(current.templateId, current.target);
      return false;
    }
    this.current = taken;
    return true;
  }

  /**
   * User event: ask again a question already asked that the document still calls for, one
   * skipped or whose answer was undone (`notes/experiment-log.md` entry 38). A skipped
   * question does not come back by itself (`builder/ui-spec.md` § 1 item 5); this is the
   * person asking for it: "go to it", "Continue in dialog workflow" or Resume. It is taken
   * out of the asked ledger, queued by the sweep, and asked now; when the dispatch order holds
   * it back (a draft's naming first, say), it stays queued and comes in its turn. False, with
   * nothing changed, when it is not in the ledger or the document no longer calls for it.
   */
  reask(templateId: TemplateId, target?: string): boolean {
    const key = askedKey(templateId, target);
    if (!this.session.asked.has(key)) return false;
    const ledger = [...this.session.asked];
    this.session.asked.delete(key);
    const calledFor = evaluateTriggers(this.doc, this.session).some((h) => h.templateId === templateId && h.hit.target === target);
    if (!calledFor) {
      // Put back in its place: the ledger keeps the order things were asked in.
      this.session.asked.clear();
      for (const k of ledger) this.session.asked.add(k);
      return false;
    }
    this.sync(undefined, []);
    this.askFirst(templateId, target);
    return true;
  }

  /**
   * The placeholder segment (`builder/ui-spec.md` § 1 item 11, § 6 item 15): the random first
   * part of a signed-out person's new types' names, drawn once for the app and kept in the
   * document as `app.unpublishedSegment`. Keeps `segment` when the app has a name and no
   * segment yet; returns the segment the app has after, or `undefined` before the app is named.
   * Throws for a segment that is not sixteen lowercase letters and digits, the first a letter.
   */
  keepUnpublishedSegment(segment: string): string | undefined {
    if (!UNPUBLISHED_SEGMENT.test(segment)) throw new Error(`Not a placeholder segment: ${segment}`);
    const app = this.doc.app;
    if (app === undefined) return undefined;
    if (app.unpublishedSegment === undefined) app.unpublishedSegment = segment;
    return app.unpublishedSegment;
  }

  /** User event: ask to generate — arms the T19 gate; the sweep queues its items. */
  requestGeneration(): void {
    this.session.generationRequested = true;
    this.sync(undefined, []);
  }

  // -------------------------------------------------------------------------
  // Worklist sync — the two queue sources + stale removal (see header)
  // -------------------------------------------------------------------------

  private sync(chainId: string | undefined, queuedIds: TemplateId[], ctx?: RouteContext): void {
    const hits = evaluateTriggers(this.doc, this.session);
    const hitKeys = new Set(hits.map((h) => invocationKey(h.templateId, h.hit.target)));

    // Stale removal: a trigger-authoritative pending item whose hit disappeared.
    // Item-level exemption: an explicitly routed item is justified by its routing answer,
    // not by graph state (DQ-58(b) — the species-B T11 has no trigger hit of its own).
    for (const item of [...this.worklist.pending]) {
      if (ROUTE_JUSTIFIED.has(item.templateId) || item.routed === true) continue;
      if (!hitKeys.has(invocationKey(item.templateId, item.target))) {
        this.worklist.remove(item.templateId, item.target);
      }
    }

    // A hit that names its own chain (`TriggerHit.chain`) joins it rather than the answer's.
    const enqueue = (templateId: TemplateId, target?: string, note?: string, routed?: boolean, chain = chainId) => {
      this.worklist.enqueue({
        templateId,
        ...(target !== undefined ? { target } : {}),
        ...(note !== undefined ? { note } : {}),
        ...(routed === true ? { routed } : {}),
        ...(GLOBAL_TEMPLATES.has(templateId) || chain === undefined ? {} : { answerId: chain }),
      });
    };

    // Fresh hits: not pending (dedup keeps place), not the question asked now, not in the
    // asked ledger.
    const outstanding = this.current === undefined ? undefined : invocationKey(this.current.templateId, this.current.target);
    const fresh = hits.filter(
      (h) =>
        !this.worklist.has(h.templateId, h.hit.target) &&
        invocationKey(h.templateId, h.hit.target) !== outstanding &&
        !this.session.asked.has(askedKey(h.templateId, h.hit.target)),
    );
    const consumed = new Set<number>();

    // Source 1: the declared queues list, in declared order.
    for (const queuedId of queuedIds) {
      const route = ctx === undefined ? undefined : EXPLICIT_ROUTES[`${ctx.answered.templateId}→${queuedId}`];
      if (route !== undefined && ctx !== undefined) {
        enqueue(queuedId, route(ctx), undefined, true);
        continue;
      }
      fresh.forEach((h, i) => {
        if (h.templateId === queuedId && !consumed.has(i)) {
          consumed.add(i);
          enqueue(h.templateId, h.hit.target, h.hit.note, undefined, h.hit.chain ?? chainId);
        }
      });
    }

    // Source 2: the remaining sweep hits, in catalog order.
    fresh.forEach((h, i) => {
      if (!consumed.has(i)) enqueue(h.templateId, h.hit.target, h.hit.note, undefined, h.hit.chain ?? chainId);
    });

    // A page's order question is asked page by page, in the pages' order (experiment-log
    // entry 32): its target changes as parts join the page, which would otherwise put the
    // pages in the order their last part joined. Each waits for every other question but
    // the menu's (invariant 8), so its place among those does not matter.
    const orders = this.worklist.pending.filter((i) => i.templateId === "T20" && i.note === ORDER_NOTE);
    const inPageOrder = hits.filter((h) => h.templateId === "T20" && h.hit.note === ORDER_NOTE).map((h) => h.hit.target);
    const queued = orders.map((i) => i.target);
    if (queued.join("\n") !== inPageOrder.filter((t) => queued.includes(t)).join("\n")) {
      for (const item of orders) this.worklist.remove(item.templateId, item.target);
      for (const target of inPageOrder) if (queued.includes(target)) enqueue("T20", target, ORDER_NOTE);
    }
  }

  // -------------------------------------------------------------------------
  // Persistence
  // -------------------------------------------------------------------------

  save(): EngineSnapshot {
    const snapshot: EngineSnapshot = {
      doc: this.doc,
      session: {
        pendingClassifications: [...this.session.pendingClassifications.entries()],
        answerZero: [...this.session.answerZero],
        ...(this.session.namedPieces.size > 0 ? { namedPieces: [...this.session.namedPieces] } : {}),
        ...(this.session.derivedReads.size > 0 ? { derivedReads: [...this.session.derivedReads] } : {}),
        ...(this.session.publishedTypes.size > 0 ? { publishedTypes: [...this.session.publishedTypes.entries()] } : {}),
        ...(this.session.inlayDefinitions.size > 0 ? { inlayDefinitions: [...this.session.inlayDefinitions.entries()] } : {}),
        ...(this.session.draftDataType !== undefined ? { draftDataType: this.session.draftDataType } : {}),
        ...(this.session.pendingField !== undefined ? { pendingField: this.session.pendingField } : {}),
        asked: [...this.session.asked],
        generationRequested: this.session.generationRequested,
        navViewSet: [...this.session.navViewSet],
        ...(this.session.retiredIds.size > 0 ? { retiredIds: [...this.session.retiredIds] } : {}),
      },
      worklist: this.worklist.snapshot(),
      ...(this.current !== undefined ? { current: this.current } : {}),
    };
    return JSON.parse(JSON.stringify(snapshot)) as EngineSnapshot;
  }

  static load(snapshot: EngineSnapshot): Engine {
    const snap = JSON.parse(JSON.stringify(snapshot)) as EngineSnapshot;
    return new Engine(
      snap.doc,
      {
        pendingClassifications: new Map(snap.session.pendingClassifications),
        answerZero: new Set(snap.session.answerZero),
        namedPieces: new Set(snap.session.namedPieces ?? []),
        derivedReads: new Set(snap.session.derivedReads ?? []),
        publishedTypes: new Map(snap.session.publishedTypes ?? []),
        inlayDefinitions: new Map(snap.session.inlayDefinitions ?? []),
        ...(snap.session.draftDataType !== undefined ? { draftDataType: snap.session.draftDataType } : {}),
        ...(snap.session.pendingField !== undefined ? { pendingField: snap.session.pendingField } : {}),
        asked: new Set([
          ...snap.session.asked,
          ...(snap.session.skippedData ?? []).map((id) => askedKey("T6", id)),
        ]),
        generationRequested: snap.session.generationRequested,
        navViewSet: new Set(snap.session.navViewSet ?? []),
        retiredIds: new Set(snap.session.retiredIds ?? []),
      },
      Worklist.restore(snap.worklist),
      snap.current,
    );
  }

  // -------------------------------------------------------------------------
  // Emission
  // -------------------------------------------------------------------------

  /**
   * The emission blockers — empty exactly when `emit` would succeed. Public so a driver
   * can report quiescent-but-incomplete as a structured wall (step 4) instead of parsing
   * the emit refusal. Each hole is a record (`builder/ui-spec.md` § 3 item 2): the path the
   * line of `schema/v0.md` § Validity, "The finished AppSpec", gives, each `[]` filled by the
   * item's position, and that line's sentence word for word.
   */
  holes(): Problem[] {
    const holes: Problem[] = [];
    const hole = (path: (string | number)[], sentence: string): void => {
      holes.push({ where: "document", path, sentence });
    };
    const doc = this.doc;
    const dataTypes = doc.dataTypes ?? [];
    const merged = clientMergedTypeIds(doc);
    const reviewed = new Set<string>();
    for (const t of dataTypes) {
      for (const f of t.fields) if (f.type === "record-snapshot") reviewed.add(f.snapshotOf);
    }

    // 1, 2: the app's name and kind.
    if (doc.app === undefined) hole(["app"], "The app has no name yet.");
    if (doc.archetype === undefined) hole(["archetype"], "The app has no kind yet.");

    dataTypes.forEach((t, i) => {
      // 3.
      if (t.cardinality === undefined) {
        hole(["dataTypes", i, "cardinality"], "This data type does not say yet whether you keep several of it or just one.");
      }
      // 4. The structural merge condition (reads refactor point 5): a written type read
      // beyond self must carry its identity answer. Reads an external contract answers are
      // exempt (trial-review rider 1) — the same set T14 asks over.
      if (t.mergeIdentity === undefined && merged.has(t.id)) {
        hole(
          ["dataTypes", i, "mergeIdentity"],
          "This data type is shared with other people, and it does not say yet how their copies of a record are told apart.",
        );
      }
      // 6, 7: a choice field with no choices, a list of smaller records with no fields.
      t.fields.forEach((f, j) => {
        if (f.type === "enum" && f.values.length === 0) {
          hole(["dataTypes", i, "fields", j, "values"], "This field offers a choice, and it has no choices yet.");
        }
        if (f.type === "object-list" && f.fields.length === 0) {
          hole(
            ["dataTypes", i, "fields", j, "fields"],
            "This field holds a list of smaller records, and they have no fields yet.",
          );
        }
      });
      // 11.
      if (t.fields.length === 0) hole(["dataTypes", i, "fields"], "This data type has no fields yet.");
      // 12.
      if (t.origin?.onConflict === "ask-user" && !reviewed.has(t.id)) {
        hole(
          ["dataTypes", i, "origin"],
          "This data type is set to ask you about each conflict when it is imported again, and no review has been set up for it yet.",
        );
      }
    });

    doc.components.forEach((c, i) => {
      // 5.
      if (c.componentType === undefined && c.inlayComponentRef === undefined && c.contentNodes === undefined) {
        hole(["components", i], "This component does not say yet what it shows or how.");
      }
      // 8: a bare edge to a component that declares an input, its own or a bound read's.
      if (typeof c.parameterizes === "string") {
        const target = findComponent(doc, c.parameterizes);
        const declaresInput =
          target !== undefined &&
          ((target.inputs ?? []).length > 0 ||
            (target.bindings.readIds ?? []).some((id) => ((doc.reads ?? []).find((r) => r.id === id)?.inputs ?? []).length > 0));
        if (declaresInput) {
          hole(
            ["components", i, "parameterizes"],
            "This component passes the selected item to another component, and it does not say yet which of that component's inputs the item fills.",
          );
        }
      }
      // 9.
      if (c.componentType === "open" && c.acceptedAsTerminal === undefined) {
        hole(
          ["components", i, "acceptedAsTerminal"],
          "This component is described in words only, and you have not accepted it as it stands yet.",
        );
      }
      // 13.
      if (c.componentType === "checklist" && c.componentConfig === undefined) {
        hole(
          ["components", i, "componentConfig"],
          "This checklist does not say yet which field is each row's text and which field its checkbox sets.",
        );
      }
    });

    // 10.
    doc.requirements.forEach((r, i) => {
      if (
        (r.type === "do-data" || r.type === "read") &&
        r.dataTypeIds === undefined &&
        r.readIds === undefined &&
        r.realization !== "implicit"
      ) {
        hole(["requirements", i], "This requirement changes or shows data, and no data is attached to it yet.");
      }
    });

    // 14.
    doc.views.forEach((v, i) => {
      if (v.componentIds.length === 0) hole(["views", i, "componentIds"], "This page has no components yet.");
    });

    // 15.
    if (doc.answers.length === 0) hole(["answers"], "The app has no answers yet.");

    return holes;
  }

  /**
   * What the generation gate (T19) would ask about if generation were asked for now, without
   * arming it (`notes/experiment-log.md` entry 5, in appspec-design): a requirement nothing
   * is built for, a component on no page, a page nothing leads to. One record per item, each
   * about the document, with the path to the item. Empty, with no question left and no
   * holes, the description is finished.
   */
  gateItems(): Problem[] {
    const gate = this.template("T19");
    const hits = gate.trigger(this.doc, { ...this.session, generationRequested: true });
    const SENTENCES: Record<string, { kind: "requirements" | "components" | "views"; sentence: string }> = {
      "unbound requirement": { kind: "requirements", sentence: "Nothing in the app is built for this requirement yet." },
      "unplaced component": { kind: "components", sentence: "This component is not on any page yet." },
      "unreachable view": { kind: "views", sentence: "Nothing leads to this page yet." },
    };
    return hits.flatMap((hit) => {
      const said = SENTENCES[hit.note ?? ""];
      if (said === undefined) return [];
      const index = (this.doc[said.kind] as { id: string }[]).findIndex((item) => item.id === hit.target);
      return [{ where: "document" as const, path: [said.kind, index], sentence: said.sentence }];
    });
  }

  /**
   * The final self-contained AppSpec, under the document conventions (absent = empty).
   * Refuses an incomplete document with a `Refusal` carrying every hole's record. `author`
   * and `description` are what the generate dialog holds (§ 3 item 7 *How the UI asks*),
   * written into `app` as given; an empty description leaves the app with none.
   */
  emit(author?: string, description?: string): AppSpec {
    // The holes, and every reference to a gone item (`./incomplete.ts`): a working
    // document may carry one, a finished AppSpec may not (§ 3 item 3).
    const holes = [...this.holes(), ...danglingProblems(this.doc)];
    if (holes.length > 0) throw new Refusal(holes);
    const spec: AppSpec = {
      appspec: "0",
      app: appMeta(this.doc.app!, author, description),
      archetype: this.doc.archetype!,
      answers: this.doc.answers,
      requirements: this.doc.requirements,
      ...(this.doc.dataTypes !== undefined && this.doc.dataTypes.length > 0
        ? { dataTypes: this.doc.dataTypes as DataType[] }
        : {}),
      ...(this.doc.reads !== undefined && this.doc.reads.length > 0 ? { reads: this.doc.reads } : {}),
      ...(this.doc.methods !== undefined && this.doc.methods.length > 0 ? { methods: this.doc.methods } : {}),
      components: this.doc.components,
      views: this.doc.views,
    };
    return JSON.parse(JSON.stringify(spec)) as AppSpec;
  }

  // -------------------------------------------------------------------------
  // Presentation
  // -------------------------------------------------------------------------

  private template(id: TemplateId): AnyTemplate {
    const template = catalogById.get(id);
    if (template === undefined) throw new Error(`unknown template ${id}`);
    return template;
  }

  private present(item: WorklistItem): AskedQuestion {
    const template = this.template(item.templateId);
    const choices =
      template.options === undefined
        ? undefined
        : template.options.kind === "static"
          ? template.options.choices
          : template.options.choices(this.doc, this.session, item.target, this.pending);
    const groups =
      template.options !== undefined && template.options.kind === "computed" && template.options.groups !== undefined
        ? template.options.groups(this.doc, this.session, item.target, this.pending)
        : undefined;
    // How the question came to be asked: a template's words may differ by it (T2).
    const asking: Asking = { routed: item.routed === true };
    const words: QuestionWords =
      template.words === undefined
        ? {}
        : typeof template.words === "function"
          ? template.words(this.doc, this.session, item.target, asking)
          : template.words;
    const question: AskedQuestion = {
      templateId: item.templateId,
      ...(item.target !== undefined ? { target: item.target } : {}),
      ...(item.note !== undefined ? { note: item.note } : {}),
      ...(item.answerId !== undefined ? { answerId: item.answerId } : {}),
      title: words.title ?? template.title,
      prompt:
        typeof template.prompt === "string"
          ? template.prompt
          : template.prompt(this.doc, this.session, item.target, asking),
      // A template's structural hint was never presented before the DQ-66 trials found
      // the gap — a rule stated only there was invisible at the screen.
      ...(template.guidance !== undefined ? { guidance: template.guidance } : {}),
      ...(words.explanation !== undefined ? { explanation: words.explanation } : {}),
      ...(words.partLabels !== undefined ? { partLabels: words.partLabels } : {}),
      ...(words.buttonLabel !== undefined ? { buttonLabel: words.buttonLabel } : {}),
      ...(words.exitLabel !== undefined ? { exitLabel: words.exitLabel } : {}),
      responseMode: template.responseMode,
      ...(choices !== undefined ? { choices } : {}),
      ...(groups !== undefined && groups.length > 0 ? { groups } : {}),
      ...(template.proposal !== undefined ? { proposal: template.proposal(this.doc, this.session, item.target) } : {}),
    };
    const run = template.run;
    if (run !== undefined) {
      // A copy of the moment, so the run stays pure after later answers change the document.
      const moment = Engine.load(this.save());
      const ctx = {
        doc: moment.doc,
        session: moment.session,
        ...(item.target !== undefined ? { target: item.target } : {}),
        asking,
      };
      Object.defineProperty(question, "run", {
        value: (sofar: readonly CardAnswer[]): RunStep => run(ctx, sofar),
        enumerable: false,
      });
    }
    return question;
  }
}

/** A placeholder segment: sixteen lowercase letters and digits, the first a letter (§ 1 item 11). */
export const UNPUBLISHED_SEGMENT = /^[a-z][a-z0-9]{15}$/;

/** The app's metadata with the generate dialog's author and description written in. */
function appMeta(app: AppMeta, author: string | undefined, description: string | undefined): AppMeta {
  const { description: _kept, ...rest } = app;
  const said = description === undefined ? app.description : description.trim();
  return {
    ...rest,
    ...(said !== undefined && said !== "" ? { description: said } : {}),
    ...(author !== undefined ? { author } : {}),
  };
}
