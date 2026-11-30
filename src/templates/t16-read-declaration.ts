import { article } from "../engine/names";
import { checkAnswer } from "../engine/answer-checks";
import { newId, takenIdProblems } from "../engine/ids";
import type { AggregationScope, AnsweredBy, DerivesFromEntry, InputFollow, OrderBy, Read, ReadReturns, RowFacet, StartingSource, TypedInput } from "../types/appspec";
import {
  checkOrderBy,
  checkReturns,
  checkRowFacet,
  checkTypedInputs,
  fixedValueFieldEntries,
  inputsAt,
  isFixedValueField,
  recordInput,
  type InputPaths,
} from "./inputs";
import {
  findRead,
  findType,
  labelsOnly,
  refusal,
  returnedTypeIds,
  typesReadBeyondSelf,
  under,
  writtenTypeIds,
  type AnswerPath,
  type ChoiceGroup,
  type PendingItem,
  type Template,
  type WorkingAppSpec,
  type WorkingDataType,
} from "./support";
import type { Card, ChoiceOption, ChoiceSection, FormItem, RepeatItem, Run } from "./cards";
import {
  commonFields,
  inputsCard,
  inputsGot,
  inputsPart,
  inputTypeValue,
  kindsCard,
  nameCard,
  nameOf,
  READ_PLACE,
  besideReadType,
  readTypeOf,
  READ_TITLE,
  requirementWords,
  returnsCard,
  returnsList,
  returnsOf,
  sortCard,
  sortOf,
  startOf,
  startOptions,
  typeName,
  walkSteps,
  type Got,
  type StepDef,
} from "./read-cards";

/** The `new` arm — declare a fresh network/derived read (the reads refactor's T16). */
export interface T16NewAnswer {
  arm?: "new";
  /** The new read's id; without one the engine makes it (`schema/v0.md` § Validity, *Ids*). */
  readId?: string;
  /** The method-style name where one exists (getRatingsForMedia); optional — an external contract's callable name rides answeredBy.method. */
  name?: string;
  /** Re-supplied prose (DQ-60, unchanged) — fills the read's `description?` slot. */
  description?: string;
  /**
   * The output shape (DQ-23) — or a MULTI-TYPE RETURN (DQ-69 point 4, ruled 2026-09-04):
   * `{dataTypeIds:[...], list:true}`, one list whose rows are of any of several modeled
   * types, interleaved where gathered; refused with fewer than two distinct ids, an
   * unmodeled id, or `list:false`.
   */
  returns?: ReadReturns;
  /**
   * The read's typed inputs (DQ-69 + DQ-70, ruled 2026-09-04): each `{name, type,
   * startsFrom?}` — a record of a kind (DQ-23's `input`, now one case), one value of a
   * fixed-value field (`{field:{dataTypeId, field}}` — an enum, a reference, a list of
   * references; never free text), or a fixed list (`{enum:[…]}`). The question that
   * declares an input also asks its STARTING source (`startsFrom`: a singleton's saved
   * field, or a constant); the LIVE source is the `parameterizes` edge a do-ui control
   * draws at T11. May NOT forward-reference an unmodeled type (DQ-60) — a late input, or a
   * starting source whose singleton does not exist yet, rides the revisit-read door.
   */
  inputs?: TypedInput[];
  /**
   * The per-row facet (DQ-69 point 5): `{dataTypeId, count?, authors?}` — each returned row
   * also carries the count and/or the authors of the records of that type pointing at it.
   * A collect's slot: refused on a derived read, without a returns, on a non-collection,
   * on a type with no reference at some returned type, or carrying neither count nor authors.
   */
  rowFacet?: RowFacet;
  /** The declared sort (DQ-69 point 6): `{field, direction}`; the field must exist on every returned type. */
  orderBy?: OrderBy;
  /** DQ-26's collect-vs-derive line: this read derives values present in no source record (was served:"computed"). */
  derived?: true;
  /** Only with derived:true — the corpus as (type, from) pairs (reads refactor point 6). */
  derivesFrom?: DerivesFromEntry[];
  /**
   * Who answers it (reads refactor point 4): `{contract:"declared"}` — authored in this
   * spec, servedBy optionally naming an external fulfiller by DID (absent = the app's own
   * deployment, runnable-default guarantee as before; was served:"appview"/servedBy) ·
   * `{contract:"external"}` — someone else's API; the spec records the service DID and
   * method name and generates only the call (was topology:"read-appview").
   */
  answeredBy: AnsweredBy;
  /** The DQ-67/68 scope, transplanted unchanged onto network reads (point 7). */
  scope?: AggregationScope;
  /**
   * DQ-71 (ruled 2026-09-03): the PARAMETER-relative follow — only on a declared-contract
   * network read that declares an `input`. "The corpus starts at the selected `input`
   * record and follows its own `field` links forward to other records of the same type
   * (again from each reached record when `transitive`), counting a link only where the
   * reached record's `reciprocal` field points back at the record it was reached from; the
   * gathered records dedupe by `dedupeBy`." #24: supports of this request plus of every
   * request it absorbed, through chains, both sides recorded, one per supporter. Its own
   * slot beside `scope` (caller-relative vs parameter-relative — DQ-28's separate-slot
   * precedent); static like `scope`, no extra edge. Relative to a RECORD-typed input —
   * `inputFollows.input` names which when the read declares several (typed inputs,
   * 2026-09-04). Refused on a derived read, on an external contract, without a record
   * input, on a field the input's type lacks, on a followed or reciprocal field that is not
   * a reference (single or list) to the input's own type, when `field` and `reciprocal` are
   * the same field, or on a dedupe field some returned type lacks.
   */
  inputFollows?: InputFollow;
}

/**
 * The revisit fill (DQ-60, the DQ-52 mirror; WIDENED by DQ-71, 2026-09-03, and by the typed
 * inputs ruling, 2026-09-04): target is the READ id. Four things, each optional, nothing
 * else — all "set when absent", never an edit: `inputs` ADDS inputs the read does not yet
 * declare (each with its starting source, as at authoring — the DQ-60 door, now per named
 * input; an input already declared is never overwritten); `starts` SETS a starting source on
 * a declared input that has none (the late half of #24's default kind: the board read's
 * `kind` input exists from round 1, its Settings singleton from round 4); `inputFollows`
 * SETS the follow on a read that has none; `description` REWORDS the read's prose so it
 * stays true. `scope`, `returns`, `rowFacet` and `orderBy` keys are refused: editing a
 * read's other slots, unbinding, and retiring remain OQ-flow-4's open slivers.
 */
export interface T16FillAnswer {
  arm: "fill";
  inputs?: TypedInput[];
  starts?: Array<{ input: string; startsFrom: StartingSource }>;
  inputFollows?: InputFollow;
  description?: string;
}

export type T16Answer =
  | T16NewAnswer
  /** The bind-existing arm (DQ-60, unchanged): a prior read is selected; only the edges are written. */
  | { arm: "existing"; readId: string }
  | T16FillAnswer;

/**
 * T16 — Declare a network/derived read and bind it.
 *
 * TRIAL (reads refactor, ratified 2026-09-01): the old "author a method" template,
 * absorbed into the read declaration. Two species survive under new names: a NETWORK
 * read (`from:"network"` — repos that cannot be enumerated; was the appview aggregation)
 * whose contract is either declared here or external, and a DERIVED read (`derived:true`
 * — values present in no source record; was served:"computed") whose corpus entries each
 * carry their own `from`. A read of the user's own records, or of a listable set, never
 * fires T16 — self is the unmarked default and the set case is T13's (client-side).
 *
 * Queued-only: reached via T6's loop-end follow-up (readFrom:"network" or "derived") or
 * the "revisit a read" user event (was revisit-method, DQ-60 mechanics unchanged).
 */
/**
 * Is a type "someone else's data" — never written by the app, and drawn from the network
 * by some read? The structural heir of the old `topology:"read-appview"` exclusion: a
 * scope's `in` collection must be one the CALLER owns (records in the asking user's own
 * repo), which someone-else's-network-data never is.
 */
function isForeign(doc: WorkingAppSpec, typeId: string): boolean {
  if (writtenTypeIds(doc).has(typeId)) return false;
  return (doc.reads ?? []).some((r) => r.from === "network" && returnedTypeIds(r.returns).includes(typeId));
}

/**
 * The caller-owned collections a scope may name, as `scope in: <type>.<field>` — the
 * select-from-prior surface of the scope sub-question (DQ-67/68, transplanted).
 *
 * Two headers, a SORT and never a filter (OQ9(b) lean, 2026-08-29, unchanged): a type
 * sorts under "Shared collections" when a network read already returns it, or when a
 * read over it has been declared network/derived and its declaration question is on the
 * floor or still pending; everything else sorts under "Your own collections".
 */
function scopeChoiceGroups(doc: WorkingAppSpec, target?: string, pending: readonly PendingItem[] = []): ChoiceGroup[] {
  const owned = (doc.dataTypes ?? []).filter((t) => t.cardinality === "collection" && !isForeign(doc, t.id));
  const communal = new Set<string>(typesReadBeyondSelf(doc));
  const declarationTargets = [target, ...pending.filter((p) => p.templateId === "T16").map((p) => p.target)];
  for (const t of declarationTargets) {
    if (t === undefined) continue;
    const req = doc.requirements.find((r) => r.id === t);
    for (const id of req?.dataTypeIds ?? []) communal.add(id);
    const rd = (doc.reads ?? []).find((r) => r.id === t);
    for (const id of returnedTypeIds(rd?.returns)) communal.add(id);
  }
  // "The records themselves" (DQ-68) leads each caller-owned collection's entries.
  const entries = (t: WorkingDataType) => [`scope in: ${t.id} (the records themselves)`, ...t.fields.map((f) => `scope in: ${t.id}.${f.name}`)];
  const yours = owned.filter((t) => !communal.has(t.id)).flatMap(entries);
  const shared = owned.filter((t) => communal.has(t.id)).flatMap(entries);
  return [
    ...(yours.length > 0 ? [{ label: "Your own collections (lists each person keeps for themself — e.g. who you follow)", choices: yours }] : []),
    ...(shared.length > 0 ? [{ label: "Shared collections (everyone contributes; gathered from everyone)", choices: shared }] : []),
  ];
}

/**
 * A self-referencing link: a `reference` or `list-of-reference` field of a type whose
 * `refTarget` is that same type — the only fields DQ-71's follow can name (the follow stays
 * on the input's own type, so chains are well-defined).
 */
function isSelfLink(t: WorkingDataType, f: WorkingDataType["fields"][number]): boolean {
  return (f.type === "reference" || f.type === "list-of-reference") && f.refTarget === t.id;
}

/**
 * DQ-71's two ROLE-LABELED headers (ruled 2026-09-03, question 5): every self-referencing
 * link of every modeled type is offered once under "the link to follow" and once under
 * "the link they must point back with" — the same links under each header, distinguished
 * by the choice's prefix (`input follows:` / `points back with:`), so the screen says which
 * role a pick fills. Headers are the flow's existing device — a sort, never a filter
 * (DQ-68; OQ9(b) lean): the typing rule already bounds the set to links that could be
 * accepted for SOME input, so nothing acceptable is hidden and nothing unacceptable shown.
 * Replaces the forward-form trial's single "Links between records of one kind" header,
 * under which `mergedInto` as the followed link would typecheck and be wrong.
 */
function inputFollowChoiceGroups(doc: WorkingAppSpec): ChoiceGroup[] {
  const links: string[] = [];
  for (const t of doc.dataTypes ?? []) {
    for (const f of t.fields) if (isSelfLink(t, f)) links.push(`${t.id}.${f.name}`);
  }
  if (links.length === 0) return [];
  return [
    {
      label:
        "The link to follow (a link from the selected record's own kind back to that same kind: the corpus follows it from the selected record outward to others of its kind — through chains if you say so — so whatever counts for the selected record counts for those too)",
      choices: links.map((l) => `input follows: ${l}`),
    },
    {
      label:
        "The link they must point back with (the same links, in the other role: a followed link counts only where the reached record points back at the one it was reached from — both sides recorded it; must differ from the link followed)",
      choices: links.map((l) => `points back with: ${l}`),
    },
  ];
}

/**
 * The typed-inputs ruling's select-from-prior surfaces (DQ-69 + DQ-70, 2026-09-04), as
 * labeled groups before the scope's — sorts, never filters, with ONE typing rule applied
 * to the candidate list itself (ruling point 8): a field-value parameter is offered only
 * for FIXED-VALUE fields (enum, reference, list of references), never free text — a typing
 * rule, not the communal-versus-caller-kept test OQ9(b) declined. Four headers: what a
 * return may name (one type, or several as one list); the collections that point at a
 * modeled type, each offered as a per-row facet; the caller parameters — a record of each
 * kind, or one value of a fixed-value field; and the starting sources — every fixed-value
 * field of every SINGLETON type (the reader's one saved record). A fixed list, a constant,
 * and the sort ride the answer as JSON keys (a form UI would carry them as controls).
 */
function typedChoiceGroups(doc: WorkingAppSpec): ChoiceGroup[] {
  const types = doc.dataTypes ?? [];
  const returns = types.map((t) => `returns: ${t.id}`);
  const facets = types
    .filter((t) => t.cardinality === "collection")
    .flatMap((t) => {
      const targets = [...new Set(t.fields.filter((f) => f.type === "reference" || f.type === "list-of-reference").map((f) => (f as { refTarget: string }).refTarget))];
      return targets.length > 0 ? [`row facet: ${t.id} pointing at ${targets.join(" / ")} (count / authors)`] : [];
    });
  const params = [
    ...types.map((t) => `input record: ${t.id}`),
    ...types.flatMap((t) => fixedValueFieldEntries(t).map((e) => `input field: ${e}`)),
  ];
  const starts = types.filter((t) => t.cardinality === "singleton").flatMap((t) => fixedValueFieldEntries(t).map((e) => `starts from: ${e}`));
  return [
    ...(returns.length > 0 ? [{ label: "Returns (one kind of record — or several kinds as one list, interleaved where the records are gathered)", choices: [...returns, "returns: several types as one list"] }] : []),
    ...(facets.length > 0 ? [{ label: "Per-row facets (each returned row also carries, over the records of a second kind pointing at it, a count and/or their authors)", choices: facets }] : []),
    ...(params.length > 0 ? [{ label: "Caller parameters — typed inputs (a record of a kind, or one value of a fixed-value field: a choice, a reference, a list of references — never free text)", choices: params }] : []),
    ...(starts.length > 0 ? [{ label: "Starting sources (a field of the reader's own saved record — a singleton such as Settings — that an input starts from before the reader does anything)", choices: starts }] : []),
  ];
}

/**
 * DQ-71's typing, checked at authoring AND at the revisit door — the DQ-68 model: refuse
 * the mis-declaration, name the fix. `rd` is the read as it will stand with the follow
 * (the authoring answer, or the existing node after the fill's `input` is applied). The
 * answer holds the follow at `["inputFollows"]`; `inputPath` says where it holds an input
 * of `rd`, by name (empty for one the read declared before this answer).
 */
function checkInputFollows(
  doc: WorkingAppSpec,
  rd: { [K in "from" | "answeredBy" | "derived" | "inputs" | "returns"]?: Read[K] | undefined },
  fw: InputFollow,
  inputPath: (name: string) => AnswerPath,
): void {
  const at: AnswerPath = ["inputFollows"];
  if (rd.derived === true) {
    throw refusal(at, "inputFollows is a network read's slot — a derived read names its corpora via derivesFrom instead (the collect-vs-derive line, DQ-26)");
  }
  if (rd.from !== "network") {
    throw refusal(at, `inputFollows rides a from:"network" read — this read draws from ${rd.from === undefined ? "self" : "a set"}`);
  }
  if (rd.answeredBy?.contract !== "declared") {
    throw refusal(at, "inputFollows needs a contract this spec declares — someone else's API (an external contract) answers its own way and will not follow this spec's links");
  }
  const input = recordInput(rd.inputs, fw.input, "inputFollows", at);
  const inputTypeId = (input.type as { dataTypeId: string }).dataTypeId;
  const inType = findType(doc, inputTypeId);
  if (inType === undefined) throw refusal(under(inputPath(input.name), "type", "dataTypeId"), `inputFollows: input ${input.name} names no data type ${inputTypeId}`);
  const followed = inType.fields.find((f) => f.name === fw.field);
  if (followed === undefined) throw refusal([...at, "field"], `inputFollows.field: ${inType.id} has no field ${fw.field}`);
  if (followed.type !== "reference" && followed.type !== "list-of-reference") {
    throw refusal([...at, "field"], `inputFollows.field must be a reference or a list of references — ${inType.id}.${fw.field} is ${followed.type}`);
  }
  if (followed.refTarget !== inType.id) {
    throw refusal([...at, "field"], `inputFollows.field must link the input's own type to itself (the follow stays on ${inType.id}, so chains can continue) — ${inType.id}.${fw.field} references ${followed.refTarget}`);
  }
  if (fw.reciprocal !== undefined) {
    if (fw.reciprocal === fw.field) {
      throw refusal([...at, "reciprocal"], `inputFollows.reciprocal must be a different field from the one followed — ${inType.id}.${fw.field} cannot be both the link followed and the link pointed back with`);
    }
    const back = inType.fields.find((f) => f.name === fw.reciprocal);
    if (back === undefined) throw refusal([...at, "reciprocal"], `inputFollows.reciprocal: ${inType.id} has no field ${fw.reciprocal}`);
    if (back.type !== "reference" && back.type !== "list-of-reference") {
      throw refusal([...at, "reciprocal"], `inputFollows.reciprocal must be a reference (or list of references) a reached record points back with — ${inType.id}.${fw.reciprocal} is ${back.type}`);
    }
    if (back.refTarget !== inType.id) {
      throw refusal([...at, "reciprocal"], `inputFollows.reciprocal must reference ${inType.id} (the record that reached it) — ${inType.id}.${fw.reciprocal} references ${back.refTarget}`);
    }
  }
  if (fw.dedupeBy !== undefined && fw.dedupeBy !== "author") {
    const dedupeField = fw.dedupeBy.field;
    for (const retType of returnedTypeIds(rd.returns).map((id) => findType(doc, id))) {
      if (retType !== undefined && !retType.fields.some((f) => f.name === dedupeField)) {
        throw refusal([...at, "dedupeBy", "field"], `inputFollows.dedupeBy: returned type ${retType.id} has no field ${dedupeField}`);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// The run of cards (`mockups/ui-09-question-cards.html` scenario A, steps 2 to 6, in
// appspec-design; the parts scenario A does not draw are built from its cards' look,
// `notes/experiment-log.md` entry 3): who answers, what it returns, its inputs, its sort,
// the per-row counts, its scope, the follow, and its name. A read worked out from other data
// asks what it is worked out from instead of who gathers it. The revisit door (target = a
// read) asks what to change, that one change, and whether the description still holds.
// ---------------------------------------------------------------------------

/** A read's line where a card lists it: what it returns and where from. */
function readLine(doc: WorkingAppSpec, rd: Read): string {
  const ids = returnedTypeIds(rd.returns);
  const what =
    ids.length === 0 ? "returns nothing declared" : `${rd.returns?.list === true ? "list of " : "one "}${ids.map((id) => typeName(doc, id)).join(" and ")}`;
  const from = rd.derived === true ? "worked out" : rd.answeredBy?.contract === "external" ? "from an outside service" : "from the network";
  return `${what} · ${from}`;
}

/** What a read is called on a card: its name, else its description, else its returns. */
function readLabel(doc: WorkingAppSpec, rd: Read): string {
  return rd.name ?? rd.description ?? readLine(doc, rd);
}

function whoCard(doc: WorkingAppSpec): Card {
  const reads = doc.reads ?? [];
  return {
    step: "who",
    title: READ_TITLE,
    counter: "Who answers",
    prompt: "Who answers this read?",
    explanation:
      "A read from everyone on the network needs a service that has gathered the records. This is the one part the app cannot do from a single person’s repo.",
    controls: [
      {
        kind: "choice",
        key: "who",
        sections: [
          {
            options: [
              { label: "This app’s own service", secondLine: "the default; it is generated with the app", value: "declared" },
              { label: "An outside service", secondLine: "you give its address and method", value: "external" },
              reads.length === 0
                ? { label: "An existing read", secondLine: "none declared yet", value: null, wayOut: true, disabled: true }
                : { label: "An existing read", secondLine: "one this app already declares", value: "existing", wayOut: true },
            ],
          },
        ],
      },
    ],
    button: "Next",
    place: READ_PLACE,
  };
}

function serviceCard(): Card {
  return {
    step: "service",
    title: READ_TITLE,
    counter: "Who answers",
    prompt: "Which service answers it, and what does the app call?",
    explanation:
      "The service is named by its DID, which starts “did:”. The method is the name of the call it answers, such as app.bsky.feed.getTimeline. The app only makes the call; nothing is built for it.",
    controls: [
      { kind: "line", key: "servedBy", label: "The service’s DID", required: true },
      { kind: "line", key: "method", label: "The method", required: true },
    ],
    button: "Next",
    place: READ_PLACE,
  };
}

function whichReadCard(doc: WorkingAppSpec, words: string): Card {
  return {
    step: "which-read",
    title: READ_TITLE,
    counter: "Existing read",
    prompt: `Which read does “${words}” use?`,
    explanation: "Picking one ties this requirement to it. The read itself does not change.",
    controls: [
      {
        kind: "choice",
        key: "readId",
        sections: [
          {
            header: "Already in this app",
            options: (doc.reads ?? []).map((rd) => ({ label: readLabel(doc, rd), secondLine: readLine(doc, rd), value: rd.id })),
          },
        ],
      },
    ],
    button: "Done",
    place: READ_PLACE,
  };
}

/** The collections a per-row count may be over: each points at every returned type. */
function facetTypes(doc: WorkingAppSpec, returns: ReadReturns | undefined): WorkingDataType[] {
  const ids = returnedTypeIds(returns);
  if (ids.length === 0) return [];
  return (doc.dataTypes ?? []).filter(
    (t) =>
      (t.cardinality === undefined || t.cardinality === "collection") &&
      ids.every((id) => t.fields.some((f) => (f.type === "reference" || f.type === "list-of-reference") && f.refTarget === id)),
  );
}

function countsCard(doc: WorkingAppSpec, returns: ReadReturns | undefined): Card {
  const options = facetTypes(doc, returns).flatMap((t): ChoiceOption[] => [
    { label: `How many ${t.name} point at it, and who wrote them`, value: { dataTypeId: t.id, count: true, authors: true } },
    { label: `How many ${t.name} point at it`, value: { dataTypeId: t.id, count: true } },
    { label: `Who wrote the ${t.name} pointing at it`, value: { dataTypeId: t.id, authors: true } },
  ]);
  return {
    step: "counts",
    title: READ_TITLE,
    counter: "Counts",
    prompt: "Should each row also carry the records that point at it?",
    explanation:
      "Like “3 people found this helpful” beside a post: the count, the people who wrote them, or both come with each row, from the same read.",
    controls: [
      {
        kind: "choice",
        key: "facet",
        sections: [{ options }, { header: "Or", options: [{ label: "Just the rows", value: null, wayOut: true }] }],
      },
    ],
    button: "Next",
    place: READ_PLACE,
  };
}

/** Field kinds an author's DID can be kept in, and kinds two records can be matched on. */
const AUTHOR_KINDS = new Set(["text", "id", "external-id"]);
const MATCH_KINDS = new Set(["reference", "list-of-reference", "enum", "id", "external-id"]);

/**
 * The scopes the engine would take for this read, by the caller's own collections, sorted
 * under the two headers of the scope sub-question (yours, then shared; a sort, never a filter).
 */
function scopeSections(doc: WorkingAppSpec, target: string | undefined, returns: ReadReturns | undefined): ChoiceSection[] {
  // The read's own returned types are what is being narrowed, not what narrows it.
  const returnedIds = new Set(returnedTypeIds(returns));
  const owned = (doc.dataTypes ?? []).filter((t) => t.cardinality === "collection" && !isForeign(doc, t.id) && !returnedIds.has(t.id));
  const communal = new Set<string>(typesReadBeyondSelf(doc));
  for (const id of doc.requirements.find((r) => r.id === target)?.dataTypeIds ?? []) communal.add(id);
  for (const id of returnedTypeIds(returns)) communal.add(id);
  const returned = commonFields(doc, returns);
  const optionsFor = (c: WorkingDataType): ChoiceOption[] => [
    ...c.fields
      .filter((f) => AUTHOR_KINDS.has(f.type))
      .map((f) => ({ label: `Written by someone in this person’s ${c.name}`, secondLine: `the author is ${article(c.name)} ${c.name}.${f.name}`, value: { by: "author", in: { dataTypeId: c.id, field: f.name } } })),
    ...returned
      .filter((g) => g.type === "reference" && g.refTarget === c.id)
      .map((g) => ({ label: `Whose ${g.name} is one of this person’s ${c.name}`, secondLine: `${g.name} points at their own ${c.name}`, value: { by: { field: g.name }, in: { dataTypeId: c.id } } })),
    ...returned
      .filter((g) => MATCH_KINDS.has(g.type))
      .flatMap((g) =>
        c.fields
          .filter((f) => f.type === g.type && (!("refTarget" in g) || ("refTarget" in f && f.refTarget === g.refTarget)))
          .map((f) => ({ label: `Whose ${g.name} matches this person’s ${c.name}`, secondLine: `${g.name} against ${c.name}.${f.name}`, value: { by: { field: g.name }, in: { dataTypeId: c.id, field: f.name } } })),
      ),
  ];
  const yours = owned.filter((t) => !communal.has(t.id)).flatMap(optionsFor);
  const shared = owned.filter((t) => communal.has(t.id)).flatMap(optionsFor);
  return [
    ...(yours.length > 0 ? [{ header: "Your own collections", options: yours }] : []),
    ...(shared.length > 0 ? [{ header: "Shared collections", options: shared }] : []),
  ];
}

function scopeCard(doc: WorkingAppSpec, target: string | undefined, returns: ReadReturns | undefined): Card {
  return {
    step: "scope",
    title: READ_TITLE,
    counter: "Scope",
    prompt: "Keep only records that match one of this person’s own collections?",
    explanation: "Leave it as “everyone” unless the read should be narrowed to one of this person’s own collections.",
    controls: [
      {
        kind: "choice",
        key: "scope",
        sections: [{ header: "Everyone", options: [{ label: "From everyone", secondLine: "the default", value: null }] }, ...scopeSections(doc, target, returns)],
      },
    ],
    button: "Next",
    place: READ_PLACE,
  };
}

/** The links a follow can take: each record input's type's links back to its own kind, as `<input>|<field>`. */
function followLinks(doc: WorkingAppSpec, inputs: readonly TypedInput[]): { value: string; input: string; type: WorkingDataType; field: string }[] {
  return inputs.flatMap((i) => {
    if (!("dataTypeId" in i.type)) return [];
    const t = findType(doc, i.type.dataTypeId);
    if (t === undefined) return [];
    return t.fields.filter((f) => isSelfLink(t, f)).map((f) => ({ value: `${i.name}|${f.name}`, input: i.name, type: t, field: f.name }));
  });
}

function followCard(doc: WorkingAppSpec, inputs: readonly TypedInput[], step: string, withWayOut: boolean): Card {
  const links = followLinks(doc, inputs);
  const names = [...new Set(links.map((l) => l.type.name))].join(" or ");
  return {
    step,
    title: READ_TITLE,
    counter: "Follow",
    prompt: `Should it also gather for the ${names} records the given one links to?`,
    explanation:
      "For a record that has taken in others of its kind, such as a request merged with similar ones: the read follows the link from the given record to those others, and gathers for them too.",
    controls: [
      {
        kind: "form",
        key: "follow",
        fields: [
          { kind: "select", key: "field", label: "The link to follow", options: links.map((l) => ({ value: l.value, label: `${l.type.name}.${l.field}` })) },
          {
            kind: "select",
            key: "transitive",
            label: "How far",
            options: [
              { value: "yes", label: "on through their links too" },
              { value: "no", label: "one step only" },
            ],
          },
          {
            kind: "select",
            key: "reciprocal",
            label: "Count a link only where the other record links back with",
            options: [
              { value: "none", label: "no link back needed" },
              ...links.flatMap((back) =>
                links
                  .filter((l) => l.input === back.input && l.field !== back.field)
                  .map((l) => ({ value: back.field, label: `${back.type.name}.${back.field}`, shownWhen: { key: "field", values: [l.value] } })),
              ),
            ],
          },
          {
            kind: "select",
            key: "dedupe",
            label: "Count each",
            options: [
              { value: "none", label: "record once" },
              { value: "author", label: "person once" },
            ],
          },
        ],
      },
      ...(withWayOut ? [{ kind: "way-out" as const, label: "Just the given record", value: { follow: null } }] : []),
    ],
    button: "Next",
    place: READ_PLACE,
  };
}

/** The follow, or `undefined` for "Just the given record". */
function followOf(item: FormItem | null | undefined): InputFollow | undefined {
  if (item === null || item === undefined || item.field === undefined) return undefined;
  const [input = "", field = ""] = item.field.split("|");
  return {
    input,
    field,
    transitive: item.transitive === "yes",
    ...(item.reciprocal !== undefined && item.reciprocal !== "none" ? { reciprocal: item.reciprocal } : {}),
    ...(item.dedupe === "author" ? { dedupeBy: "author" as const } : {}),
  };
}

/** The corpus of a read worked out from other data: each kind, and whose records they are. */
function corpusCard(doc: WorkingAppSpec): Card {
  return {
    step: "corpus",
    title: READ_TITLE,
    counter: "Worked out from",
    prompt: "What is it worked out from?",
    explanation:
      "Name each kind of record the app’s service reads to work this out, and whose records they are. The service reads them itself, so nothing on the page connects to them.",
    controls: [
      {
        kind: "repeat",
        key: "corpus",
        listLabel: "Read so far",
        rows: [
          {
            id: "corpus",
            header: "Add a kind it reads",
            fields: [
              { kind: "select", key: "type", label: "Kind", placeholder: "pick a kind…", options: (doc.dataTypes ?? []).map((t) => ({ value: t.id, label: t.name })) },
              {
                kind: "select",
                key: "from",
                label: "Whose records",
                options: [
                  { value: "self", label: "this person’s own" },
                  { value: "network", label: "everyone on the network" },
                  { value: "configured", label: "a set of people decided at setup" },
                ],
              },
            ],
            addLabel: "Add",
            itemNote: "",
          },
        ],
        done: { label: "No more", hint: "one kind at least", min: 1 },
      },
    ],
    button: "Next",
    place: READ_PLACE,
  };
}

function corpusOf(got: Got): DerivesFromEntry[] {
  return ((got.corpus?.corpus ?? []) as RepeatItem[]).map((item) => ({
    dataTypeId: item.type ?? "",
    from: item.from === "network" ? "network" : item.from === "configured" ? { set: "configured" } : "self",
  }));
}

/** The new arm's steps: a network read, or (`derived`) one worked out from other data. */
function newReadSteps(doc: WorkingAppSpec, target: string | undefined, derived: boolean): StepDef[] {
  const words = requirementWords(doc, target);
  const existing = (got: Got): boolean => got.who?.who === "existing" || got.returns?.returns === "existing";
  const declared = (got: Got): boolean => !derived && got.who?.who === "declared";
  const reads = doc.reads ?? [];
  const existingRow: ChoiceSection[] =
    derived && reads.length > 0
      ? [{ header: "Or", options: [{ label: "An existing read", secondLine: "one this app already declares", value: "existing", wayOut: true }] }]
      : [];
  const fresh = (more?: (got: Got) => boolean) => (got: Got) => !existing(got) && (more === undefined || more(got));
  return [
    ...(derived ? [] : [{ step: "who", card: () => whoCard(doc) }]),
    { step: "service", applies: (got) => got.who?.who === "external", card: () => serviceCard() },
    { step: "returns", applies: fresh(), card: () => returnsCard(doc, target, existingRow) },
    { step: "which-read", applies: existing, card: () => whichReadCard(doc, words) },
    { step: "kinds", applies: fresh((got) => got.returns?.returns === "several"), card: () => kindsCard(doc, target) },
    { step: "inputs", applies: fresh(), card: () => inputsCard(doc) },
    ...(derived
      ? [{ step: "corpus", applies: fresh(), card: () => corpusCard(doc) }]
      : [
          { step: "sort", applies: fresh((got) => returnsList(got) && commonFields(doc, returnsOf(got)).length > 0), card: (got: Got) => sortCard(doc, returnsOf(got)) },
          { step: "counts", applies: fresh((got) => facetTypes(doc, returnsOf(got)).length > 0), card: (got: Got) => countsCard(doc, returnsOf(got)) },
          { step: "scope", applies: fresh((got) => declared(got) && scopeSections(doc, target, returnsOf(got)).length > 0), card: (got: Got) => scopeCard(doc, target, returnsOf(got)) },
          { step: "follow", applies: fresh((got) => declared(got) && followLinks(doc, inputsGot(got)).length > 0), card: (got: Got) => followCard(doc, inputsGot(got), "follow", true) },
        ]),
    { step: "name", applies: fresh(), card: () => nameCard(words) },
  ];
}

function newReadAnswer(got: Got, derived: boolean): T16Answer {
  if (got["which-read"] !== undefined) return { arm: "existing", readId: got["which-read"].readId as string };
  const returns = returnsOf(got);
  const inputs = inputsGot(got);
  const common = { ...nameOf(got), ...(returns !== undefined ? { returns } : {}), ...inputsPart(inputs) };
  if (derived) return { ...common, derived: true, derivesFrom: corpusOf(got), answeredBy: { contract: "declared" } };
  const service = got.service;
  const answeredBy: AnsweredBy =
    service !== undefined
      ? { contract: "external", servedBy: String(service.servedBy).trim(), method: String(service.method).trim() }
      : { contract: "declared" };
  const orderBy = sortOf(got);
  const facet = got.counts?.facet as RowFacet | null | undefined;
  const scope = got.scope?.scope as AggregationScope | null | undefined;
  const follow = followOf(got.follow?.follow as FormItem | null | undefined);
  return {
    ...common,
    ...(facet !== null && facet !== undefined ? { rowFacet: facet } : {}),
    ...(orderBy !== undefined ? { orderBy } : {}),
    answeredBy,
    ...(scope !== null && scope !== undefined ? { scope } : {}),
    ...(follow !== undefined ? { inputFollows: follow } : {}),
  };
}

const REVISIT_TITLE = "Revisiting the read";

/** The starting sources the revisit door may set: each declared input with none, by the options its type allows. */
function startsCard(doc: WorkingAppSpec, rd: Read): Card {
  const open = (rd.inputs ?? []).filter((i) => i.startsFrom === undefined);
  const options = startOptions(doc).filter((o) => o.value !== "none");
  return {
    step: "starts",
    title: REVISIT_TITLE,
    counter: "Where an input starts",
    prompt: "Where does the input’s value start?",
    explanation: "The value the input holds before the reader does anything: a field of their own saved record, or, for a choice, one of its values.",
    controls: [
      {
        kind: "form",
        key: "starts",
        fields: [
          { kind: "select", key: "input", label: "Input", options: open.map((i) => ({ value: i.name, label: i.name })) },
          {
            kind: "select",
            key: "starts",
            label: "Where its value starts",
            options: options.flatMap((o) =>
              open
                .filter((i) => o.shownWhen === undefined || o.shownWhen.values.includes(inputTypeValue(i.type)))
                .map((i) => ({ value: o.value, label: o.label, shownWhen: { key: "input", values: [i.name] } })),
            ),
          },
        ],
      },
    ],
    button: "Next",
    place: READ_PLACE,
  };
}

/** The inputs of a read the revisit door can give a starting source: those with none, whose type some source fits. */
function startable(doc: WorkingAppSpec, rd: Read): boolean {
  const options = startOptions(doc).filter((o) => o.value !== "none");
  return (rd.inputs ?? []).some((i) => i.startsFrom === undefined && options.some((o) => o.shownWhen === undefined || o.shownWhen.values.includes(inputTypeValue(i.type))));
}

/** The revisit door's steps: what to change, that change, then the description. */
function revisitSteps(doc: WorkingAppSpec, rd: Read): StepDef[] {
  const canFollow = rd.inputFollows === undefined && rd.from === "network" && rd.answeredBy?.contract === "declared" && followLinks(doc, rd.inputs ?? []).length > 0;
  const options: ChoiceOption[] = [
    { label: "Add an input", secondLine: "a value the read takes from the caller", value: "inputs" },
    ...(startable(doc, rd) ? [{ label: "Set where an input starts", secondLine: "for an input with no starting value", value: "starts" }] : []),
    ...(canFollow ? [{ label: "Follow the given record’s links", secondLine: "gather for the records it links to as well", value: "follow" }] : []),
    { label: "Reword its description", value: "description" },
  ];
  const change = (got: Got): unknown => got.change?.change;
  return [
    {
      step: "change",
      card: () => ({
        step: "change",
        title: REVISIT_TITLE,
        counter: "What changes",
        prompt: `What should change on “${readLabel(doc, rd)}”?`,
        explanation: "A declared read can take a new input, a starting value for an input, or a follow, and its description can be reworded. Nothing it already declares is changed here.",
        controls: [{ kind: "choice", key: "change", sections: [{ options }] }],
        button: "Next",
        place: READ_PLACE,
      }),
    },
    { step: "add-inputs", applies: (got) => change(got) === "inputs", card: () => ({ ...inputsCard(doc, { step: "add-inputs", atLeastOne: true }), title: REVISIT_TITLE }) },
    { step: "starts", applies: (got) => change(got) === "starts", card: () => startsCard(doc, rd) },
    { step: "follow", applies: (got) => change(got) === "follow", card: () => ({ ...followCard(doc, rd.inputs ?? [], "follow", false), title: REVISIT_TITLE }) },
    {
      step: "description",
      card: (got) => ({
        step: "description",
        title: REVISIT_TITLE,
        counter: "Description",
        prompt: change(got) === "description" ? "What does it give?" : "Does its description still say what it gives?",
        explanation: "The sentence kept with the read in the app’s description. Correct it if the change makes it untrue.",
        controls: [{ kind: "box", key: "description", label: "What it gives", prefill: rd.description ?? "" }],
        button: "Done",
        place: READ_PLACE,
      }),
    },
  ];
}

function revisitAnswer(got: Got, rd: Read): T16FillAnswer {
  const description = typeof got.description?.description === "string" ? got.description.description.trim() : "";
  const starts = got.starts?.starts as FormItem | undefined;
  const start = startOf(starts?.starts);
  const follow = followOf(got.follow?.follow as FormItem | undefined);
  const added = inputsGot(got, "add-inputs");
  return {
    arm: "fill",
    ...(added.length > 0 ? { inputs: added } : {}),
    ...(starts !== undefined && start !== undefined ? { starts: [{ input: starts.input ?? "", startsFrom: start }] } : {}),
    ...(follow !== undefined ? { inputFollows: follow } : {}),
    ...(description !== "" && description !== rd.description ? { description } : {}),
  };
}

const t16Run: Run<T16Answer> = ({ doc, session, target }, sofar) => {
  const rd = target !== undefined ? findRead(doc, target) : undefined;
  if (rd !== undefined) {
    const step = walkSteps(revisitSteps(doc, rd), sofar);
    return "card" in step ? besideReadType(step, readTypeOf(doc, target)) : { done: revisitAnswer(step.got, rd) };
  }
  const derived = target !== undefined && session.derivedReads.has(target);
  const step = walkSteps(newReadSteps(doc, target, derived), sofar);
  return "card" in step ? besideReadType(step, readTypeOf(doc, target)) : { done: newReadAnswer(step.got, derived) };
};

export const t16: Template<T16Answer> = {
  id: "T16",
  title: "Declare a network/derived read and bind it",
  grounding:
    "TRIAL — reads refactor ratified 2026-09-01 (notes/reads-refactor.md points 4/6/7); mechanics inherited from DQ-21/23/26/28/60 and the DQ-67/68 scope trials; DQ-71 follow slot, role headers and widened revisit door ruled 2026-09-03; typed inputs with two sources, the multi-type return, the per-row facet, the declared sort and the fixed-value candidate rule — DQ-69 + DQ-70, ruled together 2026-09-04",
  trigger: () => [],
  queuedOnly: true,
  // The revisit door (target = a read) says what it can do instead of re-asking the whole
  // authoring question — the forward-form trial's finding that the screen promised far
  // more than the fill could change.
  prompt: (doc, _session, target) =>
    target !== undefined && findRead(doc, target) !== undefined
      ? `Revisiting the declared read ${findRead(doc, target)!.name ?? target}. You may add a caller input it does not declare yet (with its starting source, if any), set a starting source on an input that has none, set how its corpus follows the selected record's own links to others of its kind (if it takes a record as a caller input and has no follow yet), and reword its description so it stays true. Nothing else changes here.`
      : "Is this an existing declared read of this app, or a new one? If new: what it returns — one kind of record, or several kinds as one list — and its caller inputs, if any, each named and typed: a record of a kind, one value of a fixed-value field (which kind, which division), or a fixed list of values. For each input: where does its value START before the reader does anything — a field of the reader's own saved record (a setting), or a constant? (What the reader operates to change it live — a picker, a search box — is a separate piece, wired at the grouping step.) Does each returned row also carry a count of (or the people behind) the records of another kind that point at it? Is the list sorted by a field, and which way? Then WHO ANSWERS it — a contract this spec declares (your own deployment by default, or a published service picked by DID), or someone else's existing API (name the service DID and its method; the app only generates the call). A derived read instead names the corpora it works over — each with whose repos it comes from. A declared network read may carry a scope: gather from everyone, or only records whose author (or a field) matches one of YOUR OWN collections. If it takes a record as a caller input: does the corpus also follow the selected record's own links to other records of its kind — so that whatever counts for it also counts for those (and, through chains, theirs), only where the linked record points back, with one record per person?",
  guidance:
    "An input is a value the read needs beyond its data, typed so its sources can be checked: 'which division' is one value of the division field (a choice, a reference, or a list of references — never free text, which no one asks for), 'which place' is a record. Each input has two separate questions, both optional and both allowed at once: its STARTING source — the value before the reader does anything, a field of their own saved record (Settings.defaultKind) or a constant, declared here — and its LIVE source, a control the reader operates, which is its own do-ui piece wired to this read at the grouping step. An input with only a starting source is a filter the reader cannot change on the page; with both, the page opens on the saved default and changes when the reader uses the control. A return may name several record kinds when the page shows them as one list (resources and ideas together) — the interleaving is done where the records are gathered. A per-row facet says every returned record also comes with how many records of another kind point at it and/or who wrote them (the 'N people found this helpful' beside a post) — part of this read, not a second one. A sort names a field every returned kind carries and a direction ('newest first' is a field, not a sentence; records carry no time of their own, so the type needs one). The line that matters: a contract declared here is a promise this app's deployment (or a chosen service) answers — the runnable default applies; an external contract is someone else's API — nothing is authored, the spec just records who and what to call. A scope (only from people in my Follow list, …) is a declaration, not a filter you build: name the caller-owned collection and either a field of it or the collection alone ('the records themselves'). The parameter (a movie, a place) is still the one caller parameter; the scope is about the caller's own records. Leave it out to gather from everyone. A follow from the selected record (supporters of this request, plus of every request it absorbed) is a declaration too, about the parameter rather than the caller: pick the link on the parameter's own kind that is followed, whether chains are followed through, the different link a reached record must point back with for the link to count (both sides recorded), and what to count once by (one per person); the result is computed from live records each time it is asked for. Only a contract this spec declares can carry it.",
  responseMode: ["free-text", "closed-choice", "select-from-prior-text"],
  run: t16Run,
  options: {
    kind: "computed",
    describe: "prior declared reads in this spec, enumerated (the bind-existing arm, DQ-60), plus the authoring route and its fixed sub-choices",
    choices: (doc, _session, target, pending) =>
      labelsOnly([
        ...(doc.reads ?? []).map((r) => r.name ?? r.id),
        "new",
        "answered by: a contract this spec declares (own deployment, or a service by DID) / someone else's API (external)",
        "derived (worked out from other data — name the corpora and where each comes from)",
        ...typedChoiceGroups(doc).flatMap((g) => g.choices),
        ...scopeChoiceGroups(doc, target, pending).flatMap((g) => g.choices),
        ...inputFollowChoiceGroups(doc).flatMap((g) => g.choices),
      ]),
    groups: (doc, _session, target, pending) => [...typedChoiceGroups(doc), ...scopeChoiceGroups(doc, target, pending), ...inputFollowChoiceGroups(doc)],
  },
  // The offered choices are read names and phrases, not the answer's `arm` or
  // `answeredBy.contract` values, so those values are not checked; `arm` is read only to
  // know which other keys it needs. What is inside `returns`, `inputs`, a facet, a sort, a
  // scope and a follow, `mutate` checks.
  checks: (doc, session, answer) => {
    let fresh = false;
    const problems = checkAnswer(answer, (a) => {
      if (a.value("arm") === "fill") {
        a.list("inputs", true);
        a.list("starts", true);
        a.namedValues("inputFollows", true);
        a.text("description", true);
        return;
      }
      if (a.value("arm") === "existing") {
        a.existing("readId", (doc.reads ?? []).map((r) => r.id), "read");
        return;
      }
      a.id("readId", true);
      a.name("name", true);
      a.text("description", true);
      a.namedValues("returns", true);
      a.list("inputs", true);
      a.namedValues("answeredBy")?.present("contract");
      fresh = true;
    });
    return fresh ? [...problems, ...takenIdProblems({ doc, session }, answer, ["readId"])] : problems;
  },
  mutate: (doc, session, a, target) => {
    // The revisit door (DQ-60, the DQ-52 mirror; widened by DQ-71): target is the read.
    // Three things and nothing else — fill the EMPTY input, SET an absent follow, REWORD
    // the description. Editing scope / unbinding / retiring stay OQ-flow-4's open slivers.
    if (a.arm === "fill") {
      const rd = (doc.reads ?? []).find((r) => r.id === target);
      if (rd === undefined) return;
      for (const key of ["scope", "returns", "rowFacet", "orderBy", "input"] as const) {
        if (key in a) {
          throw refusal(
            [key],
            key === "input"
              ? "the revisit door takes `inputs` (a list of typed inputs, DQ-69 + DQ-70) — the old single `input` slot is gone"
              : `the revisit door does not edit a read's ${key} (an open OQ-flow-4 sliver — DQ-60 left it open; DQ-71 and the typed-inputs ruling widened the door only to inputs, starting sources, the follow and the description)`,
          );
        }
      }
      if (a.inputFollows !== undefined && rd.inputFollows !== undefined) {
        throw refusal(["inputFollows"], `read ${rd.id} already carries a follow — the revisit door sets an absent inputFollows and never edits one (fill-empty-only, the DQ-60 boundary)`);
      }
      // Inputs are ADDED, never overwritten (the DQ-60 fill-empty-only boundary, per named input).
      const existing = rd.inputs ?? [];
      for (const [index, i] of (a.inputs ?? []).entries()) {
        if (existing.some((e) => e.name === i.name)) {
          throw refusal(["inputs", index, "name"], `read ${rd.id} already declares an input ${i.name} — the revisit door adds inputs and sets absent starting sources (\`starts\`), never edits a declared one`);
        }
      }
      const inputs = [...existing, ...(a.inputs ?? [])];
      // A starting source is SET on a declared input that has none, never replaced.
      const startedBy = new Map<number, number>();
      for (const [k, st] of (a.starts ?? []).entries()) {
        const at = inputs.findIndex((i) => i.name === st.input);
        if (at === -1) throw refusal(["starts", k, "input"], `read ${rd.id} declares no input ${st.input} to start from ${JSON.stringify(st.startsFrom)}`);
        if (inputs[at]!.startsFrom !== undefined) {
          throw refusal(["starts", k], `read ${rd.id}: input ${st.input} already starts from ${JSON.stringify(inputs[at]!.startsFrom)} — the revisit door sets an absent starting source and never edits one`);
        }
        inputs[at] = { ...inputs[at]!, startsFrom: st.startsFrom };
        startedBy.set(at, k);
      }
      // Where the answer holds each input: an added one in `inputs`, a starting source set
      // on any in `starts`; an input the read declared before is not in the answer.
      const added = (index: number): AnswerPath => (index >= existing.length ? ["inputs", index - existing.length] : []);
      const paths: InputPaths = (index) => {
        const k = startedBy.get(index);
        return { input: added(index), startsFrom: k !== undefined ? ["starts", k, "startsFrom"] : under(added(index), "startsFrom") };
      };
      checkTypedInputs(doc, `read ${rd.name ?? rd.id}`, inputs, paths);
      // The follow is checked against the read as it will stand after this fill's inputs.
      if (a.inputFollows !== undefined) {
        checkInputFollows(doc, { ...rd, inputs }, a.inputFollows, (name) => added(inputs.findIndex((i) => i.name === name)));
      }
      if (inputs.length > 0) rd.inputs = inputs;
      if (a.inputFollows !== undefined) rd.inputFollows = a.inputFollows;
      if (a.description !== undefined) rd.description = a.description;
      return;
    }
    // The new arm's read: its supplied id, or one the engine makes; the existing arm's, as named.
    const readId = a.arm === "existing" ? a.readId : (a.readId ?? newId({ doc, session }, "read"));
    if (a.arm !== "existing") {
      if ("input" in a) {
        throw refusal(["input"], "a read's caller parameter is a typed input now (DQ-69 + DQ-70, 2026-09-04): `inputs: [{name, type: {dataTypeId}, startsFrom?}]` — the single `input` slot is gone");
      }
      // The typed-inputs ruling's own small grammars, checked at authoring (DQ-69 + DQ-70).
      checkReturns(doc, a.returns, ["returns"]);
      checkTypedInputs(doc, `read ${a.name ?? readId}`, a.inputs, inputsAt(["inputs"]));
      checkRowFacet(doc, a.rowFacet, a.derived === true, a.returns, ["rowFacet"]);
      checkOrderBy(doc, a.orderBy, a.derived === true, a.returns, ["orderBy"]);
      if (a.derived === true && a.answeredBy.contract === "external") {
        throw refusal(
          [],
          "a derived read's contract is declared — an external API's derivation is its own business (DQ-19/#5 posture); record it as a plain external network read instead",
        );
      }
      if (a.derived !== true && a.derivesFrom !== undefined) {
        throw refusal(["derivesFrom"], "derivesFrom is a derivation's slot — set derived:true (the collect-vs-derive line, DQ-26)");
      }
      // The scope grammar, transplanted unchanged (DQ-67/68) onto network reads.
      if (a.scope !== undefined) {
        if (a.derived === true) {
          throw refusal(["scope"], "scope is a network aggregation's slot — a derived read names its corpora via derivesFrom instead");
        }
        const inType = findType(doc, a.scope.in.dataTypeId);
        if (inType === undefined) throw refusal(["scope", "in", "dataTypeId"], `scope.in names no data type ${a.scope.in.dataTypeId}`);
        if (isForeign(doc, inType.id)) {
          throw refusal(["scope", "in", "dataTypeId"], `scope.in must name a collection the caller OWNS — ${inType.id} is someone else's network data`);
        }
        const inField = a.scope.in.field;
        if (inField !== undefined && !inType.fields.some((f) => f.name === inField)) {
          throw refusal(["scope", "in", "field"], `scope.in: ${inType.id} has no field ${inField}`);
        }
        if (a.scope.by !== "author") {
          const byField = a.scope.by.field;
          // On a multi-type return the rule applies to EVERY returned type (same rule, plural).
          for (const retType of returnedTypeIds(a.returns).map((id) => findType(doc, id))) {
            if (retType === undefined) continue;
            const byDef = retType.fields.find((f) => f.name === byField);
            if (byDef === undefined) {
              throw refusal(["scope", "by", "field"], `scope.by: returned type ${retType.id} has no field ${byField}`);
            }
            // DQ-68: "the records themselves" (in.field absent) is a match by record
            // identity, so the by-side must be a reference INTO that same collection.
            if (inField === undefined) {
              if (byDef.type !== "reference") {
                throw refusal(["scope", "by", "field"], `scope.in names ${inType.id}'s records themselves, so scope.by must be a reference field — ${retType.id}.${byField} is ${byDef.type}`);
              }
              if (byDef.refTarget !== inType.id) {
                throw refusal(["scope", "by", "field"], `scope.in names ${inType.id}'s records themselves, so scope.by must reference that type — ${retType.id}.${byField} references ${byDef.refTarget}`);
              }
            }
          }
        } else if (inField === undefined) {
          throw refusal(["scope"], `scope.in names ${inType.id}'s records themselves, which an author (a DID) can never be — name a field of ${inType.id}, or match by a reference field of the returned type`);
        }
      }
      // DQ-71: the follow's own small grammar, checked at authoring against the read as
      // it will be written (declared-contract network reads with an input only).
      if (a.inputFollows !== undefined) {
        checkInputFollows(
          doc,
          { ...(a.derived === true ? { derived: true as const } : { from: "network" as const }), answeredBy: a.answeredBy, inputs: a.inputs, returns: a.returns },
          a.inputFollows,
          (name) => {
            const index = (a.inputs ?? []).findIndex((i) => i.name === name);
            return index === -1 ? [] : ["inputs", index];
          },
        );
      }
      doc.reads = doc.reads ?? [];
      doc.reads.push({
        id: readId,
        ...(a.name !== undefined ? { name: a.name } : {}),
        ...(a.description !== undefined ? { description: a.description } : {}),
        ...(a.returns !== undefined ? { returns: a.returns } : {}),
        ...(a.inputs !== undefined && a.inputs.length > 0 ? { inputs: a.inputs } : {}),
        ...(a.derived !== true && a.rowFacet !== undefined ? { rowFacet: a.rowFacet } : {}),
        ...(a.derived !== true && a.orderBy !== undefined ? { orderBy: a.orderBy } : {}),
        // A derived read carries no `from` — its corpus locations ride derivesFrom
        // entries; everything else T16 declares draws from the whole network.
        ...(a.derived === true ? { derived: true as const } : { from: "network" as const }),
        ...(a.derived === true && a.derivesFrom !== undefined ? { derivesFrom: a.derivesFrom } : {}),
        answeredBy: a.answeredBy,
        ...(a.derived !== true && a.scope !== undefined ? { scope: a.scope } : {}),
        ...(a.inputFollows !== undefined ? { inputFollows: a.inputFollows } : {}),
      });
    }
    // The tie, BOTH edges (DQ-60 2b, unchanged, methodIds→readIds): the requirement's own
    // readIds edge always, and the consuming component's bindings when already formed.
    if (target !== undefined) {
      const req = doc.requirements.find((r) => r.id === target);
      if (req !== undefined && !(req.readIds ?? []).includes(readId)) {
        req.readIds = [...(req.readIds ?? []), readId];
      }
      const c = doc.components.find((comp) => (comp.bindings.requirementIds ?? []).includes(target));
      if (c !== undefined && !(c.bindings.readIds ?? []).includes(readId)) {
        c.bindings.readIds = [...(c.bindings.readIds ?? []), readId];
      }
    }
  },
  queues: (_doc, _session, a) => (a.arm !== "existing" && a.inputs !== undefined && a.inputs.length > 0 ? ["T11"] : []),
  mayQueue: ["T11"],
  notes: [
    "T11 queued when the read's input value comes from a selection affordance (drill-down or search input, DQ-24) — whether declared at authoring or supplied by the revisit fill; never for derivesFrom corpora or a scope's caller collection (no edge). The T11 item materializes only where a list/input seat exists (hit-driven); an input with a starting source alone draws no edge.",
    "Typed inputs (DQ-69 + DQ-70, 2026-09-04): `inputs:[{name, type, startsFrom?}]` replaces DQ-23's single `input` (its record case is `type:{dataTypeId}`). Types: a record, one value of a FIXED-VALUE field ({field:{dataTypeId, field}} — enum / reference / list-of-reference; free text refused), or a fixed list ({enum:[…]}). Two sources per input, both optional, both allowed at once: startsFrom — a SINGLETON's field whose kind and value set fit the input, or a constant among its legal values (never a record) — declared HERE; the live source is the do-ui component's parameterizes edge naming the input (T11 species B / T15's wire), which refuses a form (DQ-70's fix). A control's own input may start from the same saved field (T12).",
    "Multi-type return (DQ-69 point 4): returns.dataTypeIds — ≥2 distinct modeled types, list:true; the component's render derives from it (no bindings.union — that is DQ-31's client-side union over the reader's own collections). Every rule that read 'the returned type' now reads every returned type: scope.by, the follow's dedupeBy, orderBy, the facet's pointing rule, T14's structural trigger and the scope headers' sort. Per-row facet (point 5): rowFacet {dataTypeId, count?, authors?} — a collect's slot (refused on a derived read); the facet type is not itself 'read beyond self' (no copies reach the client), so it does not trigger T14. Declared sort (point 6): orderBy {field, direction} — the field on every returned type; no choice entry (a JSON key, like transitive).",
    "answeredBy.servedBy is DID-only (unchanged): a bare URL endpoint is deploy config behind the declared contract. Runnable-default guarantee applies to DECLARED contracts only — an external contract generates the call and nothing else.",
    "A read's input may not forward-reference an unmodeled type (DQ-60, unchanged): the revisit-read user event adds it once the type exists. The door is WIDENED by DQ-71 (2026-09-03) — set an absent inputFollows, reword the description — and by the typed-inputs ruling (2026-09-04): `inputs` ADDS inputs not yet declared (each with its starting source), `starts:[{input, startsFrom}]` SETS a starting source on a declared input that has none (#24: the board read's kind input exists from round 1; its Settings singleton from round 4). Set-when-absent throughout, never an edit; a scope/returns/facet/sort forgotten at authoring still has no late door, and unbinding/retiring a read stay OQ-flow-4's open slivers.",
    "inputFollows (DQ-71, 2026-09-03): {input?, field, transitive, reciprocal?, dedupeBy?} — relative to a RECORD-typed input (`input` names which when several are declared) — its own slot beside scope (caller-relative vs parameter-relative, DQ-28's separate-slot precedent; the follow yields records to join on, not repos, so it is not a `from` set form). Legal only on a from:\"network\" read with answeredBy.contract:\"declared\" and an input; field and reciprocal are each a reference or list-of-reference of the input's type back to that same type, and must differ; dedupeBy.field names a field of the returned type. Offered under TWO role headers — the link to follow / the link they must point back with — the same links under each (a sort, never a filter).",
    "Scope (DQ-67/68, transplanted): rides `from:\"network\"` reads only; 'the records themselves' (in.field absent) demands a reference field of the returned type targeting in.dataTypeId; the caller-owned check is structural now (not written + network-returned = someone else's data) instead of the deleted topology enum.",
    "The procedure arm is gone from this template — the reads refactor names kind:'procedure' open trial territory; methods[] keeps the untested shape, unauthored.",
  ],
};
