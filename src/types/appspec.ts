/**
 * AppSpec document types — transcribed from `schema/v0.md` (v0), 2026-07-08.
 *
 * `schema/v0.md` is CANONICAL. This file follows it and never forks from it: a mismatch is a
 * defect here or a queued decision there, never a silent divergence. Spots where the prose
 * says more than the type system can carry — or where transcription found a seam between the
 * schema and the emitted examples — are marked `NOTE(transcription)` and logged in
 * `impl/transcription-notes.md`.
 *
 * TRIAL (reads refactor, ratified 2026-09-01 — `notes/reads-refactor.md`): `topology` is
 * deleted from data types; every read beyond the unmarked `from:"self"` default is declared
 * in `reads[]` (returns / from / answeredBy); `multi-writer-merge` decomposed into
 * `from:{set}` on reads + `mergeIdentity` on the type; `methods[]` keeps only the untested
 * procedure door; `bindings.methodIds` renamed `readIds`.
 *
 * Typed inputs (DQ-69 + DQ-70, ruled together 2026-09-04): a read, a component, or a view
 * declares `inputs[]` — named, typed, each with an optional starting source; the live source
 * is the `parameterizes` edge, now naming the input it fills. A gathered read may return
 * several types as one list, carry a per-row facet, and declare its sort.
 *
 * Constraints the types cannot express (the future validator's checklist):
 *  - `mergeIdentity` is required iff the type is written by the app (a do-data requirement
 *    carries it) AND some read the CLIENT answers or this spec's own contract answers draws
 *    it from beyond `self` (the structural trigger — reads refactor point 5, superseding the
 *    DQ-9 enum-value trigger). A read answered by an EXTERNAL contract does not count
 *    (trial-review rider 1, 2026-09-03): merge identity matters only where the client itself
 *    reconciles copies fetched from several repos.
 *  - `reads[].inputFollows` (DQ-71, ruled 2026-09-03) is legal only on a `from:"network"` read
 *    with `answeredBy.contract:"declared"` and a record-typed input; its `field` and
 *    `reciprocal` are each a `reference` or `list-of-reference` field of that input's type
 *    targeting that SAME type, and differ from each other; `dedupeBy.field` names a field of
 *    every returned type.
 *  - Typed inputs (DQ-69 + DQ-70, ruled 2026-09-04): an `inputs[]` entry's `name` is unique on
 *    its node; a `type.field` names an enum, reference or list-of-reference field (never free
 *    text); a `type.enum` list is non-empty; a `startsFrom.{dataTypeId,field}` names a field of a
 *    SINGLETON type (the reader's one saved record) whose kind and value set fit the input's type;
 *    a `startsFrom.constant` is one of the input's legal values (never a record). A component's
 *    own input may not share a name with an input of a read it binds.
 *  - `parameterizes` (the live source): its component binds a `do-ui` requirement and no
 *    `do-data` one (DQ-62/DQ-70 — a form that stores something is never a live source); the
 *    object form names an input the target declares (its own or a bound read's) and is REQUIRED
 *    when the target declares any; the bare string form is a drill-down (a view) or a search
 *    narrowing a plain self read (DQ-24, rider 4 — the target declares no input).
 *  - `returns.dataTypeIds` (a multi-type return) names ≥2 distinct modeled types and is always a
 *    list; `rowFacet.dataTypeId` is a collection with a reference (or list of references) at EVERY
 *    returned type, and at least one of `count`/`authors`; `orderBy.field` exists on every
 *    returned type. Neither `rowFacet` nor `orderBy` rides a derived read.
 *  - A component carries EXACTLY ONE realization: `componentType` | `inlayComponentRef` |
 *    `contentNodes` (DQ-7, affirmed DQ-46).
 *  - On a chrome nav component, `componentType` must equal `bindings.nav.navControlType` (DQ-45).
 *  - Views named in `nav.items`/`pageOrder`/`links` must be drawn from `bindings.viewIds` (DQ-37).
 *  - `union.renderBy` must name a compatibly-typed field present on every member type (DQ-31).
 *  - An enum's `tombstoneValue` must equal one of its `values` (DQ-10/DQ-11).
 *  - Reserved fields are auto-added, never user-authored: `id` (mergeIdentity system-id),
 *    `created`/`createdAt` (every type the wizard makes, build-log entry 62),
 *    `provenance`/`importedFrom` (origin.provenance per-record), `userEdited` (origin.onConflict set).
 *  - `origin` is meaningful only on owned types (`source: "new"`) (DQ-30).
 *  - At the generation gate every requirement is bound, removed, or marked
 *    `realization:"implicit"`; every component is placed on a view or filled into a slot (DQ-47/48/49).
 *  - Composite slot fills are validated against the referenced definition's contract via the
 *    three-rung ladder (DQ-49).
 *  - A bound requirement's `dataTypeIds`/`readIds` must each be carried by ≥1 of its realizing
 *    components' bindings — the two edges agree where they overlap (finding 9, 2026-07-22). A
 *    component's `bindings.dataTypeIds` is the formation copy optionally NARROWED per group
 *    (DQ-64, 2026-08-20): subset-only, non-empty — never a type no bound requirement carries —
 *    and a fanned-out requirement's groups partition its type set.
 *  - `openDescription` is required iff `componentType === "open"`; `acceptedAsTerminal` is legal
 *    only there, and an unmarked open component blocks completion (finding 11, 2026-07-25).
 *  - A `componentType:"group"` component carries exactly one slot, `children` (ordered, ≥2 ids),
 *    and binds no requirement — pure display grouping has no behavior to trace (DQ-57).
 *
 * Emitted documents may carry `"//"`-prefixed annotation keys (rationale comments) at any level;
 * they are commentary, not data — loaders strip them before validation.
 * NOTE(transcription): undocumented in schema/v0.md; logged.
 */

export interface AppSpec {
  /** Schema version. */
  appspec: "0";
  /** Set by T1 (DQ-48): name required, description optional, author derived from the signed-in identity. */
  app: AppMeta;
  /** A2 — sets the onboarding fork (T1). */
  archetype: Archetype;
  /** Verbatim user free text; never machine-parsed. One answer → many requirements; zero is legal. */
  answers: Answer[];
  requirements: Requirement[];
  /**
   * NOTE(transcription): optional here although the schema block presents it as always present —
   * dataless emitted docs (#11/#12/#13) omit it, extending the stated absent-=-empty convention
   * (which names only `methods`). Logged.
   */
  dataTypes?: DataType[];
  /**
   * Absent = empty. Every read the app performs beyond a plain read of the signed-in
   * user's own records is declared here (reads refactor, 2026-09-01): what it returns,
   * whose repos it draws from (`from`), and who answers it (`answeredBy`). A direct
   * `from:"self"` read needs no entry — the unmarked default keeps plain reads as light
   * as before.
   */
  reads?: Read[];
  /**
   * Absent = empty (emission convention, 2026-07-03). Under the reads refactor only the
   * never-exercised procedure door remains here — queries are `reads[]` now. No template
   * authors a procedure yet (the open door, unchanged).
   */
  methods?: Method[];
  components: Component[];
  views: View[];
}

export interface AppMeta {
  name: string;
  description?: string;
  author?: string;
  /**
   * The placeholder segment (ui-spec § 1 item 11): sixteen lowercase letters and digits, the
   * first a letter, drawn once when a person not signed in makes the app's first new data
   * type; their new types are named `place.starting.<segment>.unpublished.<name>`.
   */
  unpublishedSegment?: string;
}

export type Archetype = "do-led" | "know-led" | "mixed";

export interface Answer {
  id: string;
  text: string;
}

// ---------------------------------------------------------------------------
// Requirements
// ---------------------------------------------------------------------------

/**
 * Closed set (four-category refactor, 2026-05-31): actor × substrate.
 * show = app/non-data · do-ui = user/non-data · do-data = user/data · read = app/data.
 * Complete for in-session, on-screen needs (DQ-44 boundary); navigation is view-level (DQ-6).
 */
export type RequirementType = "show" | "do-ui" | "do-data" | "read";

export interface Requirement {
  id: string;
  type: RequirementType;
  /** Provenance edge → answers (one-to-many). */
  answerIds: string[];
  /** The plan, in the user's words (A′). */
  description: string;
  /**
   * What serves this data-bound requirement (finding 9, 2026-07-22): the requirement records
   * its own data/method edge — restoring the inherited wizard's primary edge
   * (`Requirement.dataTypeIds` in atproto-app-builder) — written at T6/T8/T16 before any
   * component exists. Component bindings still carry the realized binding — the formation
   * copy, optionally narrowed per group (DQ-64: subset-only, non-empty; a fan-out's subsets
   * partition the set); the validator checks the two agree under that bound. Only
   * `do-data`/`read` requirements carry these; a T6 "skip for now" leaves them absent
   * (session ledger). One requirement may carry several types (DQ-64's attach loop).
   * `readIds` was `methodIds` before the reads refactor (mechanical rename).
   */
  dataTypeIds?: string[];
  readIds?: string[];
  /**
   * Generation gate (DQ-47): explicit sign-off that this requirement is met by the app as a
   * whole rather than by a dedicated component. Legal working state is simply unbound; the
   * mark is only demanded at generation (T19).
   */
  realization?: "implicit";
}

// ---------------------------------------------------------------------------
// Data types
// ---------------------------------------------------------------------------

export interface DataType {
  id: string;
  name: string;
  /** T7 "a thing you keep several of?" — canonical singleton: per-user Settings (DQ-32). */
  cardinality: "collection" | "singleton";
  /** A4. `new` routes into T7–T9; `existing-lexicon` captures the NSID and defers fields to binding (DQ-19/DQ-48). */
  source: "new" | "existing-lexicon";
  /** When source = existing-lexicon. NSID-only — no content version exists to pin (DQ-19). */
  lexicon?: { nsid: string };
  /**
   * Required iff the type is written by the app and some read draws it from beyond `self`
   * (the structural trigger — reads refactor point 5, superseding DQ-9's enum trigger).
   * system-id auto-adds the reserved `id` field. Types keep shape and identity only; the
   * old `topology` slot is deleted — where records come from is each read's `from`.
   */
  mergeIdentity?: "per-record" | "system-id";
  /** Absent ⇒ manual/authored (the unmarked default). Set by T17. */
  origin?: Origin;
  /**
   * Two authoring paths (DQ-19): source "new" ⇒ authored at T9; source "existing-lexicon" ⇒ a
   * declared projection accreted by component binding (union of bound fields, snapshotted).
   */
  fields: Field[];
}

/** Record origin — where an OWNED type's records come from (DQ-30/38/40/41/42). */
export interface Origin {
  /**
   * Materialized-into-owned siblings of the read-side constructs: seeded (of read-appview, #8) ·
   * generated (of served:"computed", #14) · community (of served:"appview", #15). Closed as of DQ-38.
   */
  kind: "seeded" | "generated" | "community";
  /**
   * ref is an opaque pointer read per kind: feed/URI (seeded) · engine DID (generated; absent ⇒
   * first-party built-in) · published lexicon NSID (community).
   */
  source: { name: string; ref?: string };
  /**
   * Corpus — owned dataType ids this origin's ingestion reads to produce its records (DQ-40).
   * Write-side analog of methods[].derivesFrom; static, type-level, no parameterizes edge.
   */
  derivesFrom?: string[];
  /**
   * Per-record attribution (DQ-41). "per-record" auto-adds a reserved provenance-kind field
   * (required:false — mixed origin). Also the re-sync dedup key (DQ-42).
   */
  provenance?: "per-record";
  /** Re-sync recurrence (DQ-42). Absent/once ⇒ one-time. Cadence is implementation. */
  refresh?: "once" | "recurring";
  /**
   * Edit-precedence on a recurring re-pull (DQ-42). Absent ⇒ keep-user-edit. Enforced per-record
   * (auto-adds reserved `userEdited`); `ask-user` bridges into the T18 conflict-review flow (DQ-43).
   */
  onConflict?: "keep-user-edit" | "prefer-source" | "ask-user";
}

// ---------------------------------------------------------------------------
// Fields — discriminated by `type` (closed set; additively grown)
// ---------------------------------------------------------------------------

export type Field =
  | TextField
  | NumberField
  | YesNoField
  | DateField
  | ReferenceField
  | ListOfReferenceField
  | EnumField
  | IdField
  | CreatedField
  | BlobField
  | ObjectListField
  | ExternalIdField
  | ProvenanceField
  | RecordSnapshotField;

/**
 * Sub-object fields of an object-list (2026-07-12 ruling): the T9-selectable kinds minus
 * "a list of …" — the recursion offers whatever T9 offers, so a future user-selectable kind
 * joins automatically. Excluded: object-list (one-level nesting cap, DQ-15) and the
 * reserved/derived kinds (id / provenance / record-snapshot) — record-level machinery; a
 * sub-object has no record identity by the embed rule itself.
 */
export type SubField = Exclude<
  Field,
  ObjectListField | IdField | CreatedField | ProvenanceField | RecordSnapshotField
>;

interface FieldBase {
  name: string;
  required: boolean;
}

export interface TextField extends FieldBase {
  type: "text";
}

export interface NumberField extends FieldBase {
  type: "number";
}

export interface YesNoField extends FieldBase {
  type: "yes-no";
}

export interface DateField extends FieldBase {
  type: "date";
}

export interface ReferenceField extends FieldBase {
  type: "reference";
  /** Target dataType id. The referenced record may live in another user's repo (AT-URI, DQ-22). */
  refTarget: string;
}

/**
 * A list of references (DQ-71, ruled 2026-09-03 — the closed field-kind set grows, DQ-16's
 * precedent): typed like `reference` but list-valued — an array of strong references to
 * records of `refTarget`, each possibly in another user's repo. #24's `Request.mergedFrom`
 * (the requests this one absorbed). Not a wrapper: the old reading — an `object-list` of
 * one-reference sub-objects — was ruled a reading, not the shape. A type may reference
 * itself with either kind (the T9 menu offers `reference to <this type>` while the type is
 * being edited).
 */
export interface ListOfReferenceField extends FieldBase {
  type: "list-of-reference";
  /** Target dataType id, as for `reference`. */
  refTarget: string;
}

export interface EnumField extends FieldBase {
  type: "enum";
  /** Closed user-supplied set — the kind is closed-top, the values open-bottom (DQ-10). */
  values: string[];
  /** Optional; must equal one of `values`. Merge-winning value on multi-writer-merge types (DQ-11). */
  tombstoneValue?: string;
}

/**
 * Reserved framework identity field (subtractive identity, 2026-05-30): auto-added on
 * mergeIdentity:"system-id" types; not T9-selectable. Always required when present.
 */
export interface IdField extends FieldBase {
  type: "id";
  required: true;
}

/**
 * Reserved creation time (triage F5, build-log entry 62, 2026-12-04): auto-added, named
 * `createdAt`, on every type the wizard makes (`source: "new"`); filled in when a record is
 * first saved and kept on later edits; not T9-selectable. Always required when present.
 * Optional on types saved before it: adding a required field to a published type breaks
 * its existing records.
 */
export interface CreatedField extends FieldBase {
  type: "created";
  required: true;
}

export interface BlobField extends FieldBase {
  type: "blob";
  /** MIME-glob constraints, e.g. ["audio/*"] (DQ-16). */
  accept?: string[];
  /** Size ceiling in bytes. */
  maxSize?: number;
}

export interface ObjectListField extends FieldBase {
  type: "object-list";
  /** The embedded ordered sub-object's field set; ordering positional (DQ-15). */
  fields: SubField[];
}

export interface ExternalIdField extends FieldBase {
  type: "external-id";
  /** Permitted authority namespaces, e.g. ["tmdb","isbn"]. Omitted ⇒ any (authority-agnostic, DQ-25). */
  authorities?: string[];
}

/**
 * Reserved per-record source/attribution composite {sourceUri: at-uri, author: did} (DQ-41):
 * auto-added when origin.provenance = "per-record"; not T9-selectable; required:false (mixed origin).
 */
export interface ProvenanceField extends FieldBase {
  type: "provenance";
}

/**
 * Embedded derived partial of another owned type (DQ-43): a subset of snapshotOf's editable
 * fields, each optional, populated at re-pull with the values that differ.
 */
export interface RecordSnapshotField extends FieldBase {
  type: "record-snapshot";
  snapshotOf: string;
}

// ---------------------------------------------------------------------------
// Reads — the reads refactor's central construct (ratified 2026-09-01)
// ---------------------------------------------------------------------------

/**
 * Whose repos a read draws from. `"self"` — the signed-in user's own repo — is the
 * unmarked default and never written; a `set` is listable (enumerable client-side);
 * `"network"` is the rung where repos cannot be enumerated and a standing service
 * becomes physically unavoidable.
 */
export type ReadFrom = "self" | "network" | { set: ReadSet };

/**
 * The set grammar's three forms (reads refactor point 8, none prohibited): a literal
 * list of identities in the spec (DID-only — the `servedBy` reasoning), configured at
 * deploy (`"configured"` — the bare-URL-behind-servedBy pattern), or derived from data —
 * start at the read's record-typed input (`input` names it when there are several) and
 * follow a declared field (the DQ-71 shape;
 * DQ-71 itself stays queued, so only the single-field follow the ratified note shows is
 * admitted here — multi-hop paths would prejudge DQ-71's own ruling).
 */
export type ReadSet = string[] | "configured" | { of: "input"; input?: string; field: string };

/**
 * Who answers a read. Absent = the client itself (legal for `self` and `set` — the
 * corpus is enumerable, the DQ-44 client-realizable floor). For `network` reads a
 * contract: `declared` = authored in this spec (`servedBy` optionally naming an external
 * fulfiller by DID; absent = the app's own deployment, the runnable-default guarantee
 * applying as before) · `external` = someone else's API — the spec records the service
 * (`servedBy` DID) and `method` name and generates only the call; no method is authored
 * (the DQ-19/#5 posture: the external service's aggregation is its business).
 */
export type AnsweredBy =
  | { contract: "declared"; servedBy?: string }
  | { contract: "external"; servedBy?: string; method?: string };

/**
 * A derivation corpus entry: the type read over, and whose repos its records come from —
 * types no longer say where their records live, so each entry carries its own `from`
 * (reads refactor point 6).
 */
export interface DerivesFromEntry {
  dataTypeId: string;
  from: ReadFrom;
}

/**
 * A declared read (reads refactor, 2026-09-01) — generalizes the old query methods so
 * every read beyond the unmarked self default is one: what it returns, whose repos it
 * draws from, and who answers it. Old vocabulary: `served:"appview"` → `from:"network"`
 * + `answeredBy.contract:"declared"`; `served:"computed"` → `derived:true`;
 * `topology:"read-appview"` → `from:"network"` + `answeredBy.contract:"external"`;
 * `topology:"multi-writer-merge"` → `from:{set}` here + `mergeIdentity` on the type.
 */
export interface Read {
  id: string;
  /** The method-style name where one exists (getRatingsForMedia); an external contract's callable name lives in `answeredBy.method`. */
  name?: string;
  description?: string;
  /**
   * Output shape — the read component's render derives from this (DQ-23). A gathered read
   * may return SEVERAL record types as one list (DQ-69 point 4, ruled 2026-09-04):
   * `{ dataTypeIds, list: true }` — the interleaving is done where the records are gathered
   * (every timeline has this shape); DQ-31's client-side union over the reader's own
   * collections is the display-time sibling.
   */
  returns?: ReadReturns;
  /**
   * The values the read needs beyond its data (DQ-69 + DQ-70, ruled 2026-09-04), each named
   * and typed — see `TypedInput`. DQ-23's one record-typed `input` is now one case of this
   * list (the old slot is gone). Each input may name its starting source here; its live
   * source is a `do-ui` component's `parameterizes` edge naming it.
   */
  inputs?: TypedInput[];
  /**
   * A per-row derived facet on a gathered collect (DQ-69 point 5): each returned row also
   * carries a count of, and/or the authors of, the records of `dataTypeId` that point at it
   * ("N people marked this helped me, and who"). Part of the same read — the server gathering
   * the rows has the pointing records in hand; the read stays a collect (DQ-21/DQ-26's line is
   * redrawn at the row). Never on a derived read.
   */
  rowFacet?: RowFacet;
  /**
   * The declared sort (DQ-69 point 6): a field and a direction, rather than "newest first"
   * in prose. On a multi-type return the field must exist on every returned type. atproto
   * records carry no creation time of their own, so a sort by time needs an author-stated
   * field (#25's `createdAt`).
   */
  orderBy?: OrderBy;
  /** Absent = `"self"` (the unmarked default). A derived read carries no `from` — its corpus locations live on `derivesFrom` entries. */
  from?: ReadFrom;
  /** Absent = the client answers. Required for `network` and derived reads. */
  answeredBy?: AnsweredBy;
  /** DQ-26's collect-vs-derive line survives: this read derives values present in no source record. */
  derived?: true;
  /** The derivation's corpus — (type, from) pairs (reads refactor point 6). Static; no `parameterizes` edge (DQ-28 unchanged). */
  derivesFrom?: DerivesFromEntry[];
  /**
   * The DQ-67/68 caller-relative scope, transplanted unchanged onto `from:"network"`
   * reads (reads refactor point 7) — a scope was always a refinement of "which slice of
   * the network corpus".
   */
  scope?: AggregationScope;
  /**
   * The DQ-71 PARAMETER-relative follow (ruled 2026-09-03), its own slot beside `scope`
   * (DQ-28's separate-slot precedent: `scope` is caller-relative, this is relative to the
   * record the read's `input` selected; and the follow yields records to join on, not
   * repos to fetch, so it is not a form of the `from` set grammar). Legal only on a
   * `from:"network"` read with `answeredBy.contract:"declared"` and a record-typed input —
   * see `InputFollow`. Set at authoring, or later through the revisit-read door.
   */
  inputFollows?: InputFollow;
}

/**
 * A read's output shape: one record type (DQ-23), or a MULTI-TYPE RETURN (DQ-69 point 4,
 * ruled 2026-09-04) — one list whose rows are of any of several record types, interleaved
 * where the records are gathered (#25's division feed: Resource | Idea, newest first). A
 * multi-type return is always a list; every id names a modeled type (DQ-60's
 * no-forward-reference rule) and at least two are distinct.
 */
export type ReadReturns = { dataTypeId: string; list: boolean } | { dataTypeIds: string[]; list: true };

/**
 * A per-row facet (DQ-69 point 5): over the `dataTypeId` records pointing at each returned
 * row (a `reference` or `list-of-reference` field of that type targeting every returned
 * type), the row also carries their `count` and/or their `authors`. At least one of the
 * two. Known softness (carried from the trial): a type with two reference fields at the
 * same target gives the facet no way to say which one counts; no example has met it.
 */
export interface RowFacet {
  dataTypeId: string;
  count?: true;
  authors?: true;
}

/** A declared sort (DQ-69 point 6): a field every returned type carries, and a direction. */
export interface OrderBy {
  field: string;
  direction: "asc" | "desc";
}

// ---------------------------------------------------------------------------
// Typed inputs — DQ-69 + DQ-70, ruled together 2026-09-04
// ---------------------------------------------------------------------------

/**
 * What an input is a value OF. Three cases: a RECORD of a modeled type (DQ-23's `input`,
 * unchanged in meaning — "a place", "a request"); ONE VALUE of a fixed-value field of a
 * modeled type — an enum, a reference, or a list of references ("which kind", "which
 * division"; never free text — "which why" is not a parameter anyone asks for); or a FIXED
 * LIST declared in place ("sm | md | lg"). The type is what makes either source checkable.
 */
export type InputType =
  | { dataTypeId: string }
  | { field: { dataTypeId: string; field: string } }
  | { enum: string[] };

/**
 * An input's STARTING source — its value before the reader does anything: a field of the
 * reader's own saved record (`Settings.defaultKind`; the type must be a singleton so the
 * record is the reader's one), or a constant. A declared fact, not prose: "the board opens
 * on my default kind" is part of what the app is (DQ-44's honest-map test).
 */
export type StartingSource = { dataTypeId: string; field: string } | { constant: string };

/**
 * A typed input (DQ-69 + DQ-70): a value a read, a component, or a view needs beyond its
 * data, the way a UI component takes props. Two SEPARATE questions per input, each optional,
 * both allowed at once (DQ-28's one-slot-one-meaning, honored by two slots): its LIVE source
 * — a control the reader operates, the existing `parameterizes` edge from a `do-ui`
 * component, now naming the input it fills; and its STARTING source — `startsFrom`. With
 * only a starting source the input is a filter the reader cannot change on the page; with
 * both, the page opens on the saved default and changes when the reader uses the control;
 * a control's OWN input may take the same saved field as its starting value ("opens on my
 * default kind, switchable" is setting → switcher's start → list's live value).
 */
export interface TypedInput {
  name: string;
  type: InputType;
  startsFrom?: StartingSource;
}

/**
 * The parameter edge's two forms. `{ target, input }` — the LIVE source of a typed input:
 * this `do-ui` component's value fills the named input of the target read component (its
 * own, or one of a read it binds). A bare string is the pre-existing edge: a VIEW id for a
 * drill-down (the selected record opens the detail page), or a read COMPONENT id for a
 * search narrowing a plain self read that declares no input (DQ-24; rider 4's silence). The
 * object form is required whenever the target declares an input at all.
 */
export type ParameterEdge = string | { target: string; input: string };

/**
 * The parameter-relative follow (DQ-71, ruled 2026-09-03; forward form ratified 2026-09-02).
 * A declared-contract network read with a record-typed input may declare that its corpus starts
 * at the selected input record and follows that record's OWN links forward to other records
 * of the same type — "whatever counts for the selected record also counts for the records
 * it links to." Four declared facts, one per requirement of co-spec #24 decision 6:
 *   - `field`      — the link followed, on the input's own type: a `reference` or
 *                    `list-of-reference` whose `refTarget` is that same type (the follow stays
 *                    on one type, so chains are well-defined). #24: `mergedFrom`.
 *   - `transitive` — whether records reached are followed again along the same field (A
 *                    merged into B, B into C: C's corpus includes A's). #24: true.
 *   - `reciprocal` — the handshake: a `reference` or `list-of-reference` field of the same
 *                    type, different from `field`, that each reached record must point back
 *                    with at the record that reached it; a link counts only when both signed
 *                    records say so. Absent ⇒ one-sided links count. #24: `mergedInto`.
 *   - `dedupeBy`   — the gathered (returned) records are deduplicated by this: `"author"`
 *                    (one per writer identity) or a field of the returned type. Absent ⇒
 *                    every record as found. #24: `"author"`.
 * Computed at read time by construction — the slot rides a read whose aggregation is
 * evaluated per call over live records; nothing is written at link time. Static like
 * `scope`: declared shape, not a runtime parameter — no `parameterizes` edge beyond the
 * one `input` already carries.
 */
export interface InputFollow {
  /**
   * Which record-typed input the follow is relative to (typed inputs, 2026-09-04): required
   * when the read declares several record-typed inputs; absent ⇒ the read's one.
   */
  input?: string;
  field: string;
  transitive: boolean;
  reciprocal?: string;
  dedupeBy?: "author" | { field: string };
}

/**
 * The scope grammar (DQ-67/68, transplanted verbatim). `by` names the record property
 * matched — `"author"` (the record's repo owner, the DID that wrote it) or one of the
 * returned type's fields; `in` names the caller-owned collection and the field whose
 * values form the allowed set. #22's follows lens: `{ by: "author", in: { dataTypeId:
 * "dt-follow", field: "person" } }`.
 */
export interface AggregationScope {
  by: "author" | { field: string };
  /**
   * `in.field` is OPTIONAL (DQ-68). Present ⇒ the allowed set is that field's values
   * across the caller's own `in.dataTypeId` records (#22: my Follow.person values).
   * ABSENT ⇒ "the records themselves": the allowed set is the caller's own
   * `in.dataTypeId` records, matched by record identity — so `by` must be `{field}`
   * naming a `reference` field of the returned type whose `refTarget` is `in.dataTypeId`
   * (#24: keep Ask records whose `request` reference points at one of MY Request
   * records). `by:"author"` with no `in.field` is refused.
   */
  in: { dataTypeId: string; field?: string };
}

// ---------------------------------------------------------------------------
// Methods — procedures only (the untested open door, deferred by the reads refactor)
// ---------------------------------------------------------------------------

export type Method = ProcedureMethod;

/**
 * NOTE(transcription): no example has ever authored a procedure (queue.md's open door) —
 * this shape is transcribed from the schema prose on faith. The reads refactor names
 * "what happens to kind:'procedure'" as open trial territory; this trial defers it —
 * the shape survives, no template authors it.
 */
export interface ProcedureMethod {
  kind: "procedure";
  id: string;
  name: string;
  description?: string;
  input: { dataTypeId: string };
  output?: "success" | { dataTypeId: string };
}

// ---------------------------------------------------------------------------
// Components
// ---------------------------------------------------------------------------

/** Closed-top framework primitives (DQ-7); additively grown, fed by the promotion pathway. */
export type ComponentType =
  | "list"
  | "detail"
  | "form"
  | "table"
  | "card"
  | "menu"
  | "text"
  | "checklist"
  /** One record's picture, large (ruled 2026-12-04, build-log entry 64). */
  | "image"
  /** Every record's picture, in a grid (ruled 2026-12-04, build-log entry 64). */
  | "gallery"
  /**
   * A text box that narrows the list, table, gallery, checklist or calendar its `parameterizes` edge
   * names to the records holding every word typed. Offered at T12 for a piece that binds
   * no data type (ruled 2026-12-05).
   */
  | "search"
  /**
   * A row of buttons, one per value of a choice field and "All", that narrows the list,
   * table, gallery, checklist or calendar its `parameterizes` edge names to the records holding the
   * value picked. Its own input is one value of that field; the edge fills the same input
   * on the component it narrows (ruled 2026-12-06).
   */
  | "filter"
  /**
   * The records of one data type on a month grid, each on the day of a date field (ruled
   * 2026-12-07, build-log entry 68).
   */
  | "calendar"
  | "forward-back"
  | "direct"
  /**
   * First-party curated container (DQ-57, 2026-08-15) — minted ONLY by the "combine
   * components" user event, never offered at T12. Framework-defined contract: one ordered
   * `children` slot on bindings.slots; one placeable unit, children render in order.
   * User-facing name: "component group".
   */
  | "group"
  | "open";

export interface Component {
  id: string;
  name: string;
  bindings: Bindings;
  /**
   * Parameter edge (DQ-6, generalized 2026-06-07; typed 2026-09-04): this component's output
   * supplies a parameter to the target — a VIEW id means drill-down (navigates); a read
   * COMPONENT means an in-place parameterized read, `{ target, input }` naming the typed input
   * it fills (the live source) or a bare id where the target declares none (a search over a
   * plain self read). Drawn only when input and consumer are separate components, and only
   * from a `do-ui` piece (DQ-62; DQ-70's fix).
   */
  parameterizes?: ParameterEdge;
  /**
   * The values this component needs beyond its data (DQ-69 + DQ-70, 2026-09-04): typed
   * inputs, each with an optional starting source — a control's own input (#25's division
   * picker over `Resource.division`, starting from `Settings.defaultDivision`) or a display's
   * parameter (a profile picture's `size`). A read component's read-level inputs live on the
   * read; the edge resolves a name across both.
   */
  inputs?: TypedInput[];
  // Realization — exactly one of the following three (DQ-7/DQ-46); render derived, never stored.
  /** Framework primitive. "open" = an uncovered kind, a blocking hole unless accepted (2026-06-01). */
  componentType?: ComponentType;
  /**
   * Open realization only (finding 11, 2026-07-25): the user's description of the uncovered
   * kind — required with componentType:"open" (its entire content; render not derivable),
   * illegal otherwise. `name` stays a short label.
   */
  openDescription?: string;
  /**
   * Open realization only (finding 11, 2026-07-25): the user's block-or-accept sign-off.
   * Absent = still a blocking hole; the completion predicate permits an open component iff
   * marked — the component-layer twin of `realization:"implicit"` (DQ-47).
   */
  acceptedAsTerminal?: true;
  /** Small field→role map some primitives need (inherited checklistConfig; reconcile mode DQ-43). */
  componentConfig?: ComponentConfig;
  /**
   * Open-bottom realization — AT-URI of an Inlay component; opaque, render not derived. When the
   * referenced definition declares a slot contract, this component is a COMPOSITE and
   * bindings.slots records the fills (DQ-49).
   */
  inlayComponentRef?: string;
  /** Static-content realization (DQ-5); closed kind set. */
  contentNodes?: ContentNode[];
  /**
   * Derived from the realization (DQ-7/DQ-35): closed componentType or contentNodes ⇒
   * first-party; inlayComponentRef ⇒ inlay; componentType:"open" ⇒ unset. Stored for the A3 axis.
   */
  origin?: "inlay" | "first-party";
}

export interface Bindings {
  /**
   * One component may fulfill several requirements (consumer-cardinality criterion, T15) — or
   * none (chrome nav; navigation is view structure, DQ-6). Absent = empty (2026-07-11 ruling):
   * emitters omit empty binding arrays; loaders treat `[]` as absent.
   */
  requirementIds?: string[];
  /** Absent when the component binds no data: content components, chrome nav, read-bound reads. */
  dataTypeIds?: string[];
  /** Read binding (DQ-23's method binding, renamed by the reads refactor): a component serving a declared read binds it here; render derives from `returns`. */
  readIds?: string[];
  /** View-graph binding for a chrome nav component (DQ-6) — the views the nav connects. */
  viewIds?: string[];
  /** Chrome nav config (DQ-37) — per-subtype, discriminated by navControlType. */
  nav?: NavConfig;
  /** Heterogeneous-union render (DQ-31): several owned types merged into one shared-facet list. */
  union?: UnionRender;
  /**
   * Composite slot fills (DQ-49): keys = the slot names the referenced definition declares.
   * Slotted children stay first-class in components[] and leave the view's componentIds.
   */
  slots?: Record<string, SlotFill>;
}

export type ComponentConfig = {
  /** Reconcile mode (DQ-43): a `form` realizing a per-field conflict resolver. */
  mode?: "reconcile";
  /** The record-snapshot field read as the per-field "source value" candidate. */
  snapshotField?: string;
  /** Checklist: the field shown as each row's label. Calendar, optional: the text field shown as each entry. */
  labelField?: string;
  /** Checklist: the field the checkbox reads and writes. */
  checkedField?: string;
  /** Checklist, when `checkedField` is an `enum` field: the value that means checked. */
  checkedValue?: string;
  /** Checklist, when `checkedField` is an `enum` field: the value that means unchecked. */
  uncheckedValue?: string;
  /** Image and gallery: the file field that holds the picture. */
  imageField?: string;
  /** Image and gallery, optional: a text field shown under the picture, also its description for screen readers. */
  captionField?: string;
  /** Calendar: the date field that puts each record on a day. */
  dateField?: string;
} & Record<string, unknown>;

// Chrome nav — discriminated by navControlType (DQ-37). Closed set (inherited navType).
export type NavConfig = MenuNav | ForwardBackNav | DirectNav;

interface NavBase {
  /** Which view is shown first (default: first item / pageOrder[0]). */
  landingViewId?: string;
}

export interface MenuNav extends NavBase {
  navControlType: "menu";
  /** Ordered destinations; array order = render order. Label derived from the view's name when omitted. */
  items: Array<{ viewId: string; label?: string }>;
  /** Which views show the menu (default: all). */
  menuVisibleOn?: string[];
}

export interface ForwardBackNav extends NavBase {
  navControlType: "forward-back";
  /** The view sequence; landing = pageOrder[0] unless landingViewId. */
  pageOrder: string[];
  prevLabel?: string;
  nextLabel?: string;
}

export interface DirectNav extends NavBase {
  navControlType: "direct";
  /** Fixed view→view links — no parameter (chrome), distinct from `parameterizes` (drill-down). */
  links: Array<{ fromViewId: string; toViewId: string; label?: string }>;
}

export interface UnionRender {
  /** The closed member set merged into the surface (open-endedness lives in a generic catch-all member). */
  memberTypeIds: string[];
  /** The shared facet every member exposes (e.g. "date") the merged list is ordered/keyed on. */
  renderBy: string;
}

/**
 * A slot fill (DQ-49): component-shaped (ordered ids from components[] — the definition decides
 * arity; the carrier is uniformly a list) or value-shaped (a contract fill the definition
 * demands — distinct from DQ-46 freestanding content).
 */
export type SlotFill = { componentIds: string[] } | { value: string | number | boolean };

// Content nodes — discriminated by `type` (DQ-5; closed kind set).
export type ContentNode = TextContentNode | ImageContentNode | ExternalMediaContentNode;

export interface TextContentNode {
  type: "heading" | "paragraph" | "caption" | "infoBox" | "banner";
  text: string;
}

export interface ImageContentNode {
  type: "image";
  /** Asset reference. */
  src: string;
  alt?: string;
}

/**
 * Static / fixed-literal embedded third-party media (DQ-17) — a baked-in embed. Saved/data-bound
 * external media is NOT this node (it is a text url field + a data-bound player, DQ-18).
 */
export interface ExternalMediaContentNode {
  type: "external-media";
  /** External URL — an inert literal. */
  src: string;
  /** Drives the embed/player. */
  mediaKind: "video" | "audio";
  title?: string;
}

// ---------------------------------------------------------------------------
// Views
// ---------------------------------------------------------------------------

/** Logical units, not pages/routes. Formed by T20; T11 may create detail views directly. */
export interface View {
  id: string;
  name: string;
  /**
   * Ordered — array order = render order. The view's TOP LEVEL only (DQ-49): a component filled
   * into a composite's slot leaves this list; the composite represents it here.
   */
  componentIds: string[];
  /** The values this view needs beyond its components' data (DQ-69 + DQ-70, 2026-09-04): typed inputs. No example declares one yet. */
  inputs?: TypedInput[];
  /**
   * How the view's components are laid out at each screen size (`notes/build-log.md`
   * entry 1, in appspec-design): three whole trees, each holding exactly the components of
   * `componentIds`, each once. Absent, all three are the stack in `componentIds` order. The
   * dialog path never writes it; the manual workflow does.
   */
  layout?: ViewLayout;
}

/** A view's three layouts, one per screen size: mobile below 640px, tablet 640 to 1023px, desktop 1024px and up. */
export interface ViewLayout {
  desktop: LayoutTree;
  tablet: LayoutTree;
  mobile: LayoutTree;
}

/** A layout: rows, top to bottom. */
export type LayoutTree = LayoutRow[];

/** A row: columns, left to right. */
export type LayoutRow = LayoutColumn[];

/**
 * A column: a relative width (a weight, 1 when absent) holding one component, more rows, or
 * nothing (an empty slot).
 */
export interface LayoutColumn {
  width?: number;
  componentId?: string;
  rows?: LayoutRow[];
}
