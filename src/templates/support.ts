/**
 * Template-catalog infrastructure — step 2 of the C4 plan (`builder/README.md` in
 * appspec-design).
 *
 * `notes/wizard-flow.md` is CANONICAL for the templates; this file supplies only the shared
 * shapes the transcription needs. The catalog is DATA (no engine yet): each template module
 * carries the flow doc's six declared parts — trigger (a computable predicate over the
 * document), prompt, response mode, option set, mutation (answer in → document change), and
 * what it queues next. The worklist itself — and its ORDERING, which the flow deliberately
 * leaves unspecified — is step 3's job (queued as a decision; see transcription notes).
 *
 * Prompt strings are placeholders — OQ-flow-3 keeps phrasing TBD until the column-UI
 * mockups exist — except where a template carries the flow's finished words (`words`,
 * below): T0, T1 and T2.
 *
 * Two transcription-forced notions the flow implies but the schema does not carry:
 *
 * 1. `WorkingAppSpec` — the in-progress document. Slots the interview fills late (`app`,
 *    `archetype`, a data type's `cardinality`) are optional here though required
 *    at emission. A finished `AppSpec` is assignable to a `WorkingAppSpec`, so triggers
 *    evaluate against the emitted fixture documents unchanged.
 * 2. `SessionState` — interview state with NO document slot. Every member is a seam the
 *    transcription surfaced, logged in `builder/transcription-notes.md` (step-2 findings):
 *    chiefly the asked/answered ledger that distinguishes "not yet asked" from "asked —
 *    declined / took the default", which the document cannot. The ledger is session-owned
 *    BY DESIGN (finding 10 resolved, decisions.md 2026-07-23): the step-3 engine persists
 *    `SessionState` alongside the working document, and the document never carries
 *    interview history. (The requirement→dataType/method attachment formerly held here
 *    moved to `requirements[].dataTypeIds`/`readIds` — finding 9 resolved, decisions.md
 *    2026-07-22.)
 */

import { Refusal, type Problem } from "../engine/problems";
import type { Run } from "./cards";
import type {
  AppMeta,
  AppSpec,
  Archetype,
  Component,
  DataType,
  Field,
  ParameterEdge,
  Read,
  ReadFrom,
  ReadReturns,
  RequirementType,
} from "../types/appspec";

// ---------------------------------------------------------------------------
// The working document
// ---------------------------------------------------------------------------

/**
 * A data type mid-interview: T7 sets `cardinality` on the *prospective* type, so between
 * creation (T8) and that answer the node lacks it. (For `source:"existing-lexicon"` types
 * T7 never runs — `cardinality` is snapshotted from the consulted lexicon at T12 with the
 * field projection, finding 15 resolved, decisions.md 2026-07-27.) The old per-type
 * `topology` slot is gone (reads refactor, 2026-09-01): where records come from is each
 * read's `from`, declared at the read layer.
 */
export type WorkingDataType = Omit<DataType, "cardinality"> & {
  cardinality?: DataType["cardinality"];
};

/** The in-progress document. A complete `AppSpec` is assignable to this. */
export interface WorkingAppSpec extends Omit<AppSpec, "app" | "archetype" | "dataTypes"> {
  /** Absent until T1 collects app metadata (DQ-48). */
  app?: AppMeta;
  /** Absent until T1's archetype pick. */
  archetype?: Archetype;
  dataTypes?: WorkingDataType[];
}

// ---------------------------------------------------------------------------
// Session state — interview state with no document slot
// ---------------------------------------------------------------------------

/** T7/T8's "prospective type": cardinality is set before the DataType node exists. */
export interface DraftDataType {
  /** The data-bound requirement that routed into the data-modeling sub-flow (T6 `new`). */
  forRequirementId: string;
  cardinality?: "collection" | "singleton";
}

/** A field mid-routing: T9 picked `file / media`; T9-media decides blob vs text. */
export interface PendingField {
  dataTypeId: string;
  name: string;
  required: boolean;
}

export interface SessionState {
  /** T3's classification, awaiting T3.5 materialization into Requirement nodes. */
  pendingClassifications: Map<string, RequirementType[]>;
  /** Answers the user classified to nothing (answer-zero, DQ-2) — vs merely not-yet-asked. */
  answerZero: Set<string>;
  /**
   * Requirements named as a piece of a broken-down answer (T3.5). A piece is already
   * worded on the pieces card, so T4 and T5 do not ask about it (`notes/wizard-flow.md`
   * T3.5, ruled 2026-11-27, thirteenth).
   */
  namedPieces: Set<string>;
  /**
   * Read requirements whose whose-records answer (T6) was "worked out from other data", so
   * T16's cards ask for a derivation rather than who gathers the records. Session-only, like
   * the rest of that answer.
   */
  derivedReads: Set<string>;
  /**
   * Published types adopted at T6, by data type id: the definition as consulted then, which
   * T12's field pick offers (DQ-19). Session-only: the document keeps only what is picked.
   */
  publishedTypes: Map<string, PublishedDefinition>;
  /**
   * Inlay components chosen at T12, by their AT-URI: the definition the UI fetched and handed
   * in with the answer (`builder/ui-spec.md` § 3 item 6), which the validator checks a
   * composite's slot names against. Session-only: the document keeps only the reference and
   * the fills (DQ-49, thin reference).
   */
  inlayDefinitions: Map<string, InlayDefinition>;
  /** The data-modeling sub-flow's prospective type (T7 → T8). */
  draftDataType?: DraftDataType;
  /** T9 → T9-media routing state. */
  pendingField?: PendingField;
  /**
   * The asked/answered ledger: `${templateId}:${target ?? ""}` keys for invocations whose
   * outcome leaves no document trace (T10's declined default, T11's "nothing", T17's manual
   * default, T4/T5 confirmation, …). Without it those triggers would re-fire forever.
   * Session-owned by design (finding 10, decisions.md 2026-07-23): the engine persists this
   * alongside the working document; a document loaded without its session re-asks the
   * declined questions — graceful degradation, not loss.
   */
  asked: Set<string>;
  /** The user asked to generate the app — arms T19's gate. */
  generationRequested: boolean;
  /**
   * The top-level views navigation has been offered over (DQ-66, decisions.md
   * 2026-08-27). T10 carries no once-ever ledger key: it fires whenever a top-level view
   * exists that is not in this set — first over every top-level view, and again whenever
   * the set grows (a drill-down detail view, reached by a `parameterizes` edge, is not
   * top-level and never re-fires it). Every T10 answer, a decline included, records the
   * current top-level set here; T19's unreachable-view item un-marks one view so T10
   * re-offers it. Session state, like the ledger it replaces for T10.
   */
  navViewSet: Set<string>;
  /**
   * Ids that have left the document in this session (a deletion, an edit, a template that
   * removes). The engine never makes one of them again (`../engine/ids.ts`), so a new item
   * never takes a deleted one's id.
   */
  retiredIds: Set<string>;
}

/**
 * A published type's definition as consulted when it was adopted: its record-key scheme and
 * the fields a wizard field kind holds.
 */
export interface PublishedDefinition {
  cardinality: "collection" | "singleton";
  fields: Field[];
}

/**
 * An Inlay component's definition as fetched when it was chosen: the slots it declares, in
 * its order, the holes a builder fills (DQ-49). A slot takes one component, an ordered list
 * of components, or a plain value; the definition decides which.
 */
export interface InlayDefinition {
  slots: InlaySlot[];
  /**
   * The fields of the record it shows that its template reads, by name, in the order first
   * read (build-log entry 49). Absent or empty when the template reads none itself, as
   * when it hands the record on to other components; the person is then asked.
   */
  recordFields?: string[];
}

export interface InlaySlot {
  name: string;
  takes: "one-component" | "components" | "value";
}

export function emptySession(): SessionState {
  return {
    pendingClassifications: new Map(),
    answerZero: new Set(),
    namedPieces: new Set(),
    derivedReads: new Set(),
    publishedTypes: new Map(),
    inlayDefinitions: new Map(),
    asked: new Set(),
    generationRequested: false,
    navViewSet: new Set(),
    retiredIds: new Set(),
  };
}

export function askedKey(id: TemplateId, target?: string): string {
  return `${id}:${target ?? ""}`;
}

// ---------------------------------------------------------------------------
// The template shape — the flow doc's six declared parts
// ---------------------------------------------------------------------------

export type TemplateId =
  | "T0"
  | "T1"
  | "T2"
  | "T3"
  | "T3.5"
  | "T4"
  | "T5"
  | "T6"
  | "T7"
  | "T8"
  | "T9"
  | "T9-enum"
  | "T9-media"
  | "T9-object"
  | "T9-external-id"
  | "T10"
  | "T11"
  | "T12"
  | "T13"
  | "T14"
  | "T15"
  | "T16"
  | "T17"
  | "T18"
  | "T19"
  | "T20";

/** Closed set (decisions.md 2026-05-18 — the interaction model). */
export type ResponseMode = "closed-choice" | "free-text" | "select-from-prior-text" | "sub-flow";

export interface TriggerHit {
  /** The node the invocation is about (an answer id, requirement id, `${typeId}.${field}`, …). */
  target?: string;
  /** Disambiguates multi-species templates (T11) or names the gate item kind (T19). */
  note?: string;
  /**
   * The answer whose chain the question belongs to when no answer queues it: T6 asked again
   * of a requirement whose data type was deleted (build-log entry 36), so what it leads
   * to is asked before the next requirement's question.
   */
  chain?: string;
}

/**
 * One choice a question offers: its words, and the piece of the answer it settles.
 *
 * `value` is that piece, as an object of the answer's own keys (`{ fit: "core" }`,
 * `{ fieldType: "reference", refTarget: "dt1" }`). A caller builds an answer by taking the
 * picked choice's `value` and adding what the person typed. A choice whose piece of the
 * answer is not yet settled has a `label` and no `value`.
 */
export interface Choice {
  value?: Record<string, unknown>;
  label: string;
  /** A second line under the label, when the choice has one. */
  secondLine?: string;
}

/**
 * A labeled sub-list of a question's choices — presentation only (a sort, never a filter:
 * every grouped entry also appears in the flat `choices`). OQ9(b) lean, 2026-08-29. A
 * group names its choices by their `label`.
 */
export interface ChoiceGroup {
  label: string;
  /** The labels of the choices under this header. */
  choices: string[];
}

/** A queued-but-unasked invocation, as a computed option set may see it (the worklist's public face). */
export interface PendingItem {
  templateId: TemplateId;
  target?: string;
}

export type Options =
  | { kind: "static"; choices: Choice[] }
  | {
      kind: "computed";
      /** What the computed set enumerates (e.g. "existing data types in this spec"). */
      describe: string;
      choices: (doc: WorkingAppSpec, session: SessionState, target?: string, pending?: readonly PendingItem[]) => Choice[];
      /** Optional headers over part of the choice set; entries here are labels of `choices`. */
      groups?: (doc: WorkingAppSpec, session: SessionState, target?: string, pending?: readonly PendingItem[]) => ChoiceGroup[];
    };

/** The keys and positions of a part of an answer, from the answer's top (`Problem.path`). */
export type AnswerPath = (string | number)[];

/**
 * A question's refusal as it writes: one record about the answer, at the path of the part
 * of the answer the sentence is about. The path is empty when the sentence is about the
 * answer as a whole, or about the document's state and no part of the answer.
 */
export function refusal(path: AnswerPath, sentence: string): Refusal {
  return new Refusal([{ where: "answer", path, sentence }]);
}

/** A path further into `base`; empty when `base` is (the part is not in the answer). */
export function under(base: AnswerPath, ...rest: AnswerPath): AnswerPath {
  return base.length === 0 ? [] : [...base, ...rest];
}

/** Choices that are labels only: their piece of the answer is not yet settled. */
export function labelsOnly(labels: readonly string[]): Choice[] {
  return labels.map((label) => ({ label }));
}

/**
 * Whether the answer holds the value: each key of the value is in the answer with that
 * content.
 */
export function holdsValue(answer: Record<string, unknown>, value: Record<string, unknown>): boolean {
  return Object.entries(value).every(([key, content]) => answer[key] === content);
}

/**
 * The check a question whose every choice has a value makes of its answer: the answer
 * holds one of the offered values. One record about the answer when it holds none; none
 * when it holds one, when some choice has no value yet, or when the answer is not a set of
 * named values (the question's other checks say so). The path is the one key every value
 * names, when there is exactly one (`["fit"]`); otherwise empty.
 */
export function offeredValueProblems(answer: unknown, choices: readonly Choice[]): Problem[] {
  if (typeof answer !== "object" || answer === null || Array.isArray(answer)) return [];
  const values = choices.map((c) => c.value);
  if (values.length === 0 || values.some((v) => v === undefined)) return [];
  const named = answer as Record<string, unknown>;
  if (values.some((v) => holdsValue(named, v!))) return [];
  const shared = Object.keys(values[0]!).filter((key) => values.every((v) => key in v!));
  const labels = choices.map((c) => `“${c.label}”`).join(", ");
  return [
    {
      where: "answer",
      path: shared.length === 1 ? [shared[0]!] : [],
      sentence: `The answer is none of the choices offered: ${labels}.`,
    },
  ];
}

/**
 * A question's words on a card, beyond the question itself (`notes/wizard-flow.md`
 * § Template structure, "A question's words"). The question is the template's `prompt`;
 * each choice's label and second line are on the choice itself (`Choice`). Every slot is
 * optional; the UI types none of these itself.
 */
export interface QuestionWords {
  /** The card's title; presented as the question's `title` in place of the template's own. */
  title?: string;
  /** The explanation shown under the question. */
  explanation?: string;
  /** A label for each part of an answer that has more than one part, keyed by the answer's key. */
  partLabels?: Record<string, string>;
  /** The label of the card's button, when it is not Next. */
  buttonLabel?: string;
  /** The label of an exit the question offers apart from its `choices` (T2's re-offer). */
  exitLabel?: string;
}

/** How the invocation being presented reached the worklist. */
export interface Asking {
  /**
   * True when another answer's explicit route queued it (T2's re-offer rides T2→T2);
   * false for a trigger hit or a user event (a new line of thought).
   */
  routed: boolean;
}

export interface Template<A> {
  id: TemplateId;
  title: string;
  /** The flow doc's grounding line (grounded / extrapolated, with the DQs). */
  grounding: string;
  /**
   * What state of the spec graph causes this question to be queued: returns the targets the
   * template should currently be invoked for. Templates reached only by another template's
   * routing (marked `queuedOnly`) return [] — their firing condition is a routing answer,
   * not graph state.
   */
  trigger: (doc: WorkingAppSpec, session: SessionState) => TriggerHit[];
  /** Reached only via another template's `queues`; `trigger` always returns []. */
  queuedOnly?: true;
  /**
   * Placeholder phrasing (OQ-flow-3). A function when the wording depends on the live
   * document/session (T10 names the pages its proposal links, and says why it is being
   * re-offered); the engine resolves it at presentation.
   */
  prompt: string | ((doc: WorkingAppSpec, session: SessionState, target?: string, asking?: Asking) => string);
  /**
   * The card's finished words beside the question, taken from the flow character for
   * character. A function when they depend on the live document or on how the question
   * came to be asked (T2); resolved at presentation, like `prompt`. A template that sets
   * none presents as it did before the slots existed.
   */
  words?: QuestionWords | ((doc: WorkingAppSpec, session: SessionState, target?: string, asking?: Asking) => QuestionWords);
  /**
   * Optional structural hint shown with the prompt (decisions.md 2026-08-14): a framework
   * rule of thumb or an honest cost, never a domain-specific suggestion (the no-AI line).
   * Accretes from examples — one hint per demonstrated builder trap. Phrasing polishable
   * under OQ-flow-3.
   */
  guidance?: string;
  responseMode: ResponseMode | ResponseMode[];
  options?: Options;
  /**
   * The wizard-led default this invocation proposes, as data the answer can echo or edit
   * (DQ-6: T10's menu is wizard-proposed). Resolved at presentation, like `prompt`.
   */
  proposal?: (doc: WorkingAppSpec, session: SessionState, target?: string) => unknown;
  /**
   * The checks this question's answer must pass before `mutate` writes anything
   * (`builder/ui-spec.md` § 3 item 8, "Answer checks", in appspec-design): the records of
   * what is wrong with the answer, each `where: "answer"` with its path inside the answer;
   * none when the answer passes. The answer arrives unexamined, so it is typed `unknown`
   * here. Written with the helpers of `src/engine/answer-checks.ts`; reads the document and
   * the session, changes neither. The engine runs it; a caller never needs to.
   */
  checks: (doc: WorkingAppSpec, session: SessionState, answer: unknown, target?: string) => Problem[];
  /** Answer in → document change. Mutates the working draft (and session) in place. */
  mutate: (doc: WorkingAppSpec, session: SessionState, answer: A, target?: string) => void;
  /** What this invocation pushes onto the worklist. Order/priority is deliberately unspecified. */
  queues: (doc: WorkingAppSpec, session: SessionState, answer: A, target?: string) => TemplateId[];
  /**
   * Invocations this answer RE-OPENS (DQ-53, decisions.md 2026-08-03): the engine deletes
   * their asked-ledger keys after `mutate`, so their standing triggers can re-fire — e.g.
   * T15's join clears a component's realization and re-opens its T12; T6's `new` arm
   * re-opens T7/T8 on its requirement so a repeat `new` can model a second type (the
   * DQ-64 attach loop's multi-new case — DQ-65). The catalog still never writes the
   * ledger itself (finding 10); it only names what a ruling re-opens.
   */
  reopens?: (doc: WorkingAppSpec, session: SessionState, answer: A, target?: string) => { templateId: TemplateId; target?: string }[];
  /**
   * The question's run of cards (`./cards.ts`): a pure step function over the answers given
   * on its earlier cards, returning the next card or the finished answer. A template with
   * none has no cards yet, and the browser UI shows none for it.
   */
  run?: Run<A>;
  /**
   * What follows a skip of this question (`notes/wizard-flow.md`, "Skip for now",
   * 2026-11-28, in appspec-design): the templates the engine queues after `Engine.skip`,
   * as `queues` names them after an answer. Nothing unless named.
   */
  afterSkip?: TemplateId[];
  /** Static superset of what `queues` can return — the catalog's adjacency data. */
  mayQueue: TemplateId[];
  /** Transcription seams found while formalizing this template (logged in transcription-notes). */
  notes?: string[];
}

// The catalog erases per-template answer types (mutate is contravariant in A); each module
// exports its typed answer interface alongside its template.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyTemplate = Template<any>;

// ---------------------------------------------------------------------------
// Shared graph predicates
// ---------------------------------------------------------------------------

/** Exactly-one realization (DQ-7/DQ-46) — here: has the component chosen any yet? */
export function hasRealization(c: Component): boolean {
  return c.componentType !== undefined || c.inlayComponentRef !== undefined || c.contentNodes !== undefined;
}

/** A chrome nav component (bindings.nav present, or a nav componentType — must-match DQ-45). */
export function isNavComponent(c: Component): boolean {
  return (
    c.bindings.nav !== undefined ||
    c.componentType === "menu" ||
    c.componentType === "forward-back" ||
    c.componentType === "direct"
  );
}

/**
 * Placement per DQ-48/DQ-49: on some view's top-level `componentIds`, or filled into some
 * composite's `bindings.slots` (sitting in a slot counts as placed at T19's gate).
 */
export function placedComponentIds(doc: WorkingAppSpec): Set<string> {
  const placed = new Set<string>();
  for (const v of doc.views) for (const id of v.componentIds) placed.add(id);
  for (const c of doc.components) {
    if (!c.bindings.slots) continue;
    for (const fill of Object.values(c.bindings.slots)) {
      if ("componentIds" in fill) for (const id of fill.componentIds) placed.add(id);
    }
  }
  return placed;
}

/**
 * Top-level views (DQ-66): every view not reached by a `parameterizes` edge. A drill-down
 * detail view (T11 species A) is data-determined, so it is neither offered in a proposed
 * menu nor counted as growth that re-offers navigation — it stays selectable at customize.
 */
export function topLevelViewIds(doc: WorkingAppSpec): string[] {
  const detail = new Set(doc.components.map((c) => edgeTarget(c.parameterizes)).filter((id): id is string => id !== undefined));
  return doc.views.filter((v) => !detail.has(v.id)).map((v) => v.id);
}

/**
 * Views something reaches (DQ-66's gate item): a menu item, a page-order entry, a direct
 * link's target, a `parameterizes` edge, or a nav's landing view (explicit, else the
 * config's own default: first item / pageOrder[0] / the first link's source).
 */
export function reachableViewIds(doc: WorkingAppSpec): Set<string> {
  const reached = new Set<string>();
  for (const c of doc.components) {
    const edge = edgeTarget(c.parameterizes);
    if (edge !== undefined) reached.add(edge);
    const nav = c.bindings.nav;
    if (nav === undefined) continue;
    if (nav.landingViewId !== undefined) reached.add(nav.landingViewId);
    switch (nav.navControlType) {
      case "menu":
        for (const item of nav.items) reached.add(item.viewId);
        if (nav.landingViewId === undefined && nav.items[0] !== undefined) reached.add(nav.items[0].viewId);
        break;
      case "forward-back":
        for (const id of nav.pageOrder) reached.add(id);
        break;
      case "direct":
        for (const link of nav.links) reached.add(link.toViewId);
        if (nav.landingViewId === undefined && nav.links[0] !== undefined) reached.add(nav.links[0].fromViewId);
        break;
    }
  }
  return reached;
}

/** The node a `parameterizes` edge points at, whichever form the edge takes (typed inputs, 2026-09-04). */
export function edgeTarget(edge: ParameterEdge | undefined): string | undefined {
  if (edge === undefined) return undefined;
  return typeof edge === "string" ? edge : edge.target;
}

/** The type ids a read's `returns` names — one, or a multi-type return's members (DQ-69 point 4). */
export function returnedTypeIds(returns: ReadReturns | undefined): string[] {
  if (returns === undefined) return [];
  return "dataTypeIds" in returns ? returns.dataTypeIds : [returns.dataTypeId];
}

/** Requirement ids named in some component's `bindings.requirementIds`. */
export function boundRequirementIds(doc: WorkingAppSpec): Set<string> {
  const bound = new Set<string>();
  for (const c of doc.components) {
    for (const id of c.bindings.requirementIds ?? []) bound.add(id);
  }
  return bound;
}

/** The data type ids a component binds: its own, and a merged list's members. */
function boundTypeIds(c: Component): string[] {
  return [...(c.bindings.dataTypeIds ?? []), ...(c.bindings.union?.memberTypeIds ?? [])];
}

/**
 * The components a requirement is formed into that are left binding no data type still in
 * the app: each binds one that was deleted, and none that is there (`builder/ui-spec.md` § 3
 * item 3, *Deletion*; `notes/build-log.md` entry 36). T6 asks again of the requirement.
 */
export function componentsLeftWithoutData(doc: WorkingAppSpec, requirementId: string): Component[] {
  const live = new Set((doc.dataTypes ?? []).map((t) => t.id));
  return doc.components.filter((c) => {
    if (!(c.bindings.requirementIds ?? []).includes(requirementId)) return false;
    const ids = boundTypeIds(c);
    return ids.some((id) => !live.has(id)) && !ids.some((id) => live.has(id));
  });
}

/**
 * A data type attached to a requirement goes onto the components it is formed into that were
 * left without data (build-log entry 36): the deleted type's id is replaced by the new
 * one, inputs naming the deleted type go, and the component's realization is cleared (every
 * slot T12 writes, as T15's join arm clears it) so T12 asks again. A second type attached in
 * the same loop joins a component so cleared. Does nothing for a requirement not formed.
 */
export function repointComponents(doc: WorkingAppSpec, requirementId: string, typeId: string): void {
  const left = new Set(componentsLeftWithoutData(doc, requirementId).map((c) => c.id));
  const live = new Set((doc.dataTypes ?? []).map((t) => t.id));
  for (const c of doc.components) {
    if (!(c.bindings.requirementIds ?? []).includes(requirementId)) continue;
    if (left.has(c.id)) {
      c.bindings.dataTypeIds = [...new Set([...(c.bindings.dataTypeIds ?? []).filter((id) => live.has(id) && id !== typeId), typeId])];
      if (c.inputs !== undefined) {
        const names = (i: NonNullable<Component["inputs"]>[number]): string[] => {
          const t = i.type as { dataTypeId?: string; field?: { dataTypeId: string } };
          const s = i.startsFrom as { dataTypeId?: string } | undefined;
          return [t.dataTypeId, t.field?.dataTypeId, s?.dataTypeId].filter((id): id is string => id !== undefined);
        };
        c.inputs = c.inputs.filter((i) => names(i).every((id) => live.has(id)));
        if (c.inputs.length === 0) delete c.inputs;
      }
      delete c.componentType;
      delete c.openDescription;
      delete c.acceptedAsTerminal;
      delete c.componentConfig;
      delete c.contentNodes;
      delete c.inlayComponentRef;
      delete c.origin;
      delete c.bindings.union;
      delete c.bindings.slots;
    } else if (!hasRealization(c) && (c.bindings.dataTypeIds ?? []).length > 0 && !(c.bindings.dataTypeIds ?? []).includes(typeId)) {
      c.bindings.dataTypeIds = [...c.bindings.dataTypeIds!, typeId];
    }
  }
}

/**
 * Reserved / auto-added fields — never authored at T9: `createdAt` (every type the wizard
 * makes, T8 and T18), `id` (T14 system-id), the `provenance` kind (T17 per-record, emitted as
 * `importedFrom`), and `userEdited` (T17 onConflict). `record-snapshot` fields are created
 * whole by T18, so they never appear on a type whose T9 authoring is still pending.
 */
export function isReservedField(f: Field): boolean {
  return f.type === "created" || f.type === "id" || f.type === "provenance" || f.name === "userEdited";
}

/** The creation time every type the wizard makes starts with (build-log entry 62). */
export function createdField(): Field {
  return { name: "createdAt", type: "created", required: true };
}

export function findType(doc: WorkingAppSpec, id: string): WorkingDataType | undefined {
  return (doc.dataTypes ?? []).find((t) => t.id === id);
}

export function findRead(doc: WorkingAppSpec, id: string): Read | undefined {
  return (doc.reads ?? []).find((r) => r.id === id);
}

/**
 * Types the app WRITES — a `do-data` requirement carries them. Writes need no construct
 * (reads refactor point 3): every write goes to the signed-in user's own repo.
 */
export function writtenTypeIds(doc: WorkingAppSpec): Set<string> {
  const written = new Set<string>();
  for (const r of doc.requirements) {
    if (r.type === "do-data") for (const id of r.dataTypeIds ?? []) written.add(id);
  }
  return written;
}

/** A `from` value beyond the unmarked self default (a set, or the whole network). */
export function isBeyondSelf(from: ReadFrom | undefined): boolean {
  return from === "network" || (typeof from === "object" && from !== null);
}

/**
 * Types some read draws from BEYOND `self`: a `reads[]` entry returning the type with
 * `from` set/network, or a derivation corpus entry naming it with `from` set/network.
 * With `writtenTypeIds` this is the reads refactor's structural merge condition (point
 * 5): a type the app writes that some read draws from beyond self triggers the identity
 * question (T14) — the old `topology:"multi-writer-merge"` enum trigger, decomposed.
 */
export function typesReadBeyondSelf(doc: WorkingAppSpec): Set<string> {
  const beyond = new Set<string>();
  for (const r of doc.reads ?? []) {
    if (isBeyondSelf(r.from)) for (const id of returnedTypeIds(r.returns)) beyond.add(id);
    for (const d of r.derivesFrom ?? []) {
      if (isBeyondSelf(d.from)) beyond.add(d.dataTypeId);
    }
  }
  return beyond;
}

/**
 * Types the CLIENT (or this spec's own declared contract) reconciles from several repos:
 * written by the app AND returned beyond self by some read that is NOT answered by an
 * external contract. This — not `typesReadBeyondSelf` alone — is the merge condition T14's
 * trigger, emission's mergeIdentity hole, and T9-enum's tombstone gate read (trial-review
 * rider 1, 2026-09-03): a read someone else's API answers (the composer's timeline) fetches
 * no copies for the client to merge, so merge identity has nothing to say about its type.
 * Derived reads' returns still do not count (rider 6); their corpus entries do. A per-row
 * facet's type (typed inputs, 2026-09-04) does not count either: the rows carry a count
 * or authors derived where the records are gathered — no copies reach the client.
 */
export function clientMergedTypeIds(doc: WorkingAppSpec): Set<string> {
  const written = writtenTypeIds(doc);
  const merged = new Set<string>();
  for (const r of doc.reads ?? []) {
    if (r.answeredBy?.contract === "external") continue;
    if (isBeyondSelf(r.from)) for (const id of returnedTypeIds(r.returns)) if (written.has(id)) merged.add(id);
    for (const d of r.derivesFrom ?? []) {
      if (isBeyondSelf(d.from) && written.has(d.dataTypeId)) merged.add(d.dataTypeId);
    }
  }
  return merged;
}

export function findComponent(doc: WorkingAppSpec, id: string): Component | undefined {
  return doc.components.find((c) => c.id === id);
}
