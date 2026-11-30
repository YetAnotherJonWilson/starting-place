# Writing a replay script (`src/engine/replay-0N.test.ts`)

The working notes for C4 step-3 milestone 5. Goal: author the next fixture's replay from
**three inputs** — this file, the fixture (`fixtures/NN-*.appspec.json`), and the design
repo's co-spec (`../appspec-design/examples/apps/NN-*.md`, whose "Established (run output)"
sections narrate the session) — without re-reading the engine or the template catalog.
Consult `src/templates/*.ts` only for a construct not covered here, and update this file
when a replay establishes a new pattern.

## The harness contract (`src/engine/replay.ts`)

- A script is a flat `ReplayStep[]`: each `{ expect: {templateId, target}, answer }` step
  asserts the exact next question and answers it; `{ event: ... }` steps replay the five
  out-of-loop user events (`new-line-of-thought`, `revisit-fields`, `request-generation`,
  `combine-components`, `revisit-read` — was `revisit-method` before the reads refactor).
- A mismatch throws with the step number, both invocations, and the pending queue. The
  script must drain the engine (quiescence) before `emit()`.
- Ids are script-supplied — use the fixture's hand-chosen ids. The engine makes the id of
  any new item whose answer or event carries none (`schema/v0.md` § Validity, *Ids*: the
  kind's letters and the next number), so a step that leaves an id out gets one that will
  not match the fixture. `{event:"combine-components", firstId, secondId, name, id}`
  (DQ-57) takes the group's id the same way: pass the fixture's. The event wraps two
  view-placed components in a `componentType:"group"` (children in prior view order,
  whatever order you point in; the group takes the earlier child's view position); it asks
  no question and re-fires nothing.
- **Structural compare** (`replayFixture`): `"//"` annotations stripped; sorted before
  deep-equal: top-level node arrays by id (DQ-51), field definitions by name at both levels
  (DQ-54), id-reference arrays — `bindings.requirementIds`/`dataTypeIds`/`readIds` and a
  requirement's `answerIds`/`dataTypeIds`/`readIds` — as sets (DQ-55). **Still ordered
  and must match exactly:** `answers` (capture order), a view's `componentIds` (render
  order), nav `items`/`pageOrder`/`links`, `contentNodes`, ordered slot fills.

## The user-event declaration (DQ-63, required)

Every replay's header comment ends with a **`User events (DQ-63):`** block — one line per
scripted out-of-loop event (multiplicity noted), stating (1) the builder action the script
asserts ("a real person would do this, unprompted, here — because …") and (2) any
reachability constraint on *when* it fires: a `precondition:` (must come after some state
exists; any later moment emits the same document) or a **`TIMING:`** flag (the fixture is
reachable only if the event fires in a specific window). A replay that scripts no events
writes `User events (DQ-63): none.` The block is part of done — a replay without it is
unfinished. A TIMING flag is a design signal to weigh at authoring time: either the
dependence is the example's point (#21's combine), or it is a UX fragility worth a DQ (the
pre-DQ-61 mid-chain new-line-of-thought that raised this rule — DQ-61/DQ-62 precedent).

## Dispatch order — rules of thumb (DQ-50 + invariants)

1. **One line of thought drains before the next begins.** Everything queued from an
   answer's chain (tagged with its answer id) dispatches before chainless items and before
   the next `new-line-of-thought`'s T2.
2. **Chainless (global) templates — T0/T1/T2/T19/T20 — wait for the chain to drain.** So
   T11 (chain-tagged) comes *before* pending T20 placement gates, even when the T20s were
   enqueued first. **Every text-answered T2 queues the chain-drain re-offer** (DQ-61,
   decisions.md 2026-08-17): a pending T2 that dispatches the moment the chain drains —
   ahead of grouping, which invariant 6 defers behind it — asking "anything else?". Answer
   it with the next intent `{id, text}` (deferred grouping, the #21 shape) or close the
   round with `{done: true}` ("that's everything" — ledger-only, queues nothing). Asking a
   T2 leaves no chain in progress, so after the exit the deferred T15s fire oldest answer
   first. After an exit, the next intent
   needs `new-line-of-thought` again (the post-exit door); the event is a dedup no-op
   while a T2 is already pending (no double-fire). **Quiescence requires the exit** — a
   script's every intent round must end with a `{done: true}` T2 step.
3. Within a chain: **first queued, first asked**, except (a) a pending T8 jumps the queue
   (naming follows cardinality immediately); (b) **the data-modeling family (T7/T8/T9*/
   T14/T17/T18) holds the floor** — a chain's pending family item defers that chain's
   non-family items (e.g. sibling T6s wait; a structurally-triggered T14 defers pending
   T6 re-offers the moment it fires); (c) T15 waits while any T6 is pending. (The old
   (d) — T9-enum waiting for its type's T13 — is retired with the per-type topology
   question; the tombstone gate reads the reads[] layer at answer time.)
4. Typical new-type run: T6(new) → T7 → T8 → T9(first field) → T17 → [sub-flows /
   more T9] → T9 done → T6(nothing-else, the DQ-64 decline; + `readFrom` on a read) →
   [T13 or T16 if the read isn't plainly self] → [T14 the moment a written type is first
   read beyond self] → T15 → T12 → T20. T17 lands between the first field
   and the rest because its trigger fires the moment T8 creates the type (sweep order:
   T9, T17). Generalized: the T9 self-queue re-enters at the BACK after every
   answer, so ANY family item queued mid-loop slots in after exactly one more field —
   #18's T17-queued T18 lands one field after T17, and the swept T17 on T18's minted
   type one field after that (title → T17 → date → T18 → location → T17(new type)
   → done).
5. Fan-out (T3.5 break-down): the per-requirement T4/T5s dispatch first, **in the
   answer's requirement order — except a repeated template id pulls its later hits
   forward to its first occurrence** (T3.5 queues one id per requirement; the sync's
   per-id enqueue consumes every fresh hit at once). So #6's do-ui/read/do-data a4 ran
   T4,T4,T5 while #8's read/do-data a4 runs T5,T4. Then the T6s, then the T15s; all
   enqueued at the T3.5 sweep, FIFO thereafter.
6. **T10 materializes only at ≥2 views, after placement, and again on growth** (DQ-66):
   its first firing needs two views however reached — queued by a drill-down T11 it stays
   dormant across intervening chains until the document actually holds two views (#3, #6,
   #9), and a final T20 split that itself mints two-plus views unlocks it with no T11
   anywhere (#10) — and a queued T10 waits while ANY T20 is pending (invariant 7), so it
   lands right after the final T20's view-forming pass whatever chain queued it. It has
   no once-ever ledger: it fires again whenever a TOP-LEVEL view (one no `parameterizes`
   edge reaches) is added after it last answered — a later detail view never re-fires it.
   No committed fixture grows its top-level view set after T10 answers, so no replay sees
   a re-offer; the unit tests in `engine.test.ts` cover it.
7. **Derive each chain's content from the co-spec, then let the harness check ordering** —
   its error pinpoints the step. Accept an ordering surprise only if it's consistent with
   the rules above (precedent: T17-before-T14, T11-before-T20); anything else is a finding
   or a DQ, not something to script around.

## Answer shapes (one line each)

- **T0** `{fit:"core"}` · **T1** `{archetype, name, description}` (app metadata verbatim
  from the fixture).
- **T2** `{id, text}` — text verbatim — or `{done: true}` (the DQ-61 re-offer's "that's
  everything" exit). The first firing is triggered; later ones are the automatic
  chain-drain re-offers, and only a post-exit intent needs `new-line-of-thought`.
- **T3** `{substrate:"data"|"non-data", actor:"user"|"app"}` → do-data/read/do-ui/show; or
  `{fanOut:[types...]}`; or `{answerZero:true}` (records the answer, no requirement).
- **T3.5** `{mode:"keep-as-one"|"break-down", requirements:[{id, type?, description?}],
  attachRequirementIds?}` — give explicit `type` on break-down pieces; `attachRequirementIds`
  (DQ-59) names existing requirements whose `answerIds` gain this answer — provenance only,
  no node, no chain (#6's a3 attaching to r2). Attach-ONLY is legal: `requirements: []` +
  attach queues nothing, so the chain drains straight to the T2 re-offer (#9's a3 — an
  answer that wholly qualifies a built requirement).
- **T4** (do-*) / **T5** (read/show) `{description}` — the fixture requirement's
  description verbatim.
- **T6** `{choice:"new"}` | `{choice:"existing", dataTypeId}` |
  `{choice:"already-on-network", typeId, name, nsid}` | `{choice:"nothing-else"}`. A
  skip is not a choice: the step `{expect, skip: true}` sends `Engine.skip()` (#20's r6,
  the no-single-type structural read): ledger-only, queues T15 — no re-offer, no
  `readFrom`, and the requirement stays unbound for T19's gate.
  **The attach loop (DQ-64, ratified 2026-08-20):** every attaching arm re-offers T6 on
  the same requirement ("does this involve another thing?"), so one requirement may
  accumulate several types; `{choice:"nothing-else"}` is the decline that ends the loop —
  EVERY data-bound requirement's script carries one (skip excepted). A `new` arm's
  re-offer rides out the whole modeling sub-flow (the family holds the floor) and fires
  when it drains; a SECOND `new` on the same requirement re-runs the full sub-flow
  (T6's new arm re-opens T7/T8 past their per-requirement ledger keys — DQ-65, applied
  2026-08-20). Re-offers
  dispatch in seat order (first re-queued, first asked), which interleaves across sibling
  requirements — read the harness error, don't guess. Reads
  add the whose-records follow-up `readFrom:"self"|"set"|"network"|"derived"` **on the
  decline only** (once per read, at the loop's end — reads refactor): `self` — just this
  user's own records — is the unmarked default (nothing written, no further question);
  `set` routes T13 (the three-form set question); `network`/`derived` route T16 (the
  read declaration). `already-on-network` creates
  the type itself (NSID-only, empty `fields`, no cardinality), skips T7/T8/T9, and queues
  only the re-offer; an external publisher's own aggregation (#5's Bluesky feed) answers
  `network` — T16 records the EXTERNAL contract. Records the signed-in user writes to
  their own repo in someone else's lexicon (#9's follows) answer `self`. The decline
  queues T15.
- **T7** `{several:boolean}` (`false` ⇒ `cardinality:"singleton"`) and **T8** `{id, name}`
  — both target the **routing requirement**, not the type.
- **T9** `{fieldName, required, fieldType}` (+`refTarget` for `reference` and for
  `list-of-reference`) | `{done:true}`. `list-of-reference` (DQ-71, 2026-09-03) is
  `reference`'s list-valued sibling — an array of references to `refTarget`, authored in one
  beat, no sub-flow; it is NOT an object-list wrapping one reference sub-field (that reading
  was ruled a reading, not the shape). The menu offers `reference to <T>` and `a list of
  references to <T>` for EVERY modeled type, the one being edited included (a self-reference:
  #24's `Request.mergedInto` and `Request.mergedFrom`; the entry reads `reference to Request
  (another one of these)` while Request is on the floor);
  `fieldType:"file-media"` routes **T9-media** (target = the **field name**):
  `{storage:"upload", accept?, maxSize?}` ⇒ blob, `{storage:"external-link"}` ⇒ text.
  `"object-list"` routes **T9-object** (target `typeId.fieldName`): `{fields:[SubField...]}`
  in one step. `"enum"` routes **T9-enum** (target `typeId.fieldName`):
  `{values, tombstoneValue?}`. `"external-id"` routes **T9-external-id** (target
  `typeId.fieldName`): `{authorities?:[...]}` — the open-bottom catalog list (DQ-25);
  absent/empty already means "any authority".
- **T13** (reads refactor — target = the routing read requirement; queued by T6's
  `readFrom:"set"`) `{readId, returns, inputs?, set}` — `returns` and `inputs` as T16's
  (typed inputs, 2026-09-04; the old single `input` key is refused by name); the three set
  forms: `set:["did:…", …]` (specific people named, literal, non-empty) ·
  `set:"configured"` (decided at deploy) · `set:{of:"input", input?, field}` (app-managed
  membership: start at the read's record-typed input — one such input then required, its
  type modeled, `set.input` naming which when several are declared — and follow the
  named declared field; the DQ-71 single-hop shape).
  Mints the `reads[]` node with `from:{set}` and writes both `readIds` edges (the
  requirement's always; the formed component's when it exists). Client-answerable — no
  `answeredBy`. Queues T11 when `inputs` is non-empty.
- **T14** `{collaborate:boolean}` (auto-adds
  reserved `id` field on yes ⇒ system-id; no ⇒ per-record). STRUCTURAL trigger (reads
  refactor point 5): fires the moment a type is both WRITTEN (a do-data requirement
  carries it) and read beyond self (a reads node with from set/network returning it, or
  a derivesFrom entry beyond self) — i.e. right after the T13/T16 that mints the
  beyond-self read, and it is family, so it defers pending T6 re-offers. Formerly
  "aggregated single-writer" types now answer it too (reviews/ratings: `false`,
  per-record).
- **T17** `{kind:"manual"}` or full origin
  `{kind, sourceName, sourceRef?, derivesFrom?, provenance?, refresh?, onConflict?}`
  (non-manual `ask-user` routes T18; a one-time seed is `kind` + `sourceName` alone —
  every optional absent ⇒ absent in the emitted `origin`). All non-manual kinds
  (`seeded`/`generated`/`community`) share this one shape — #14's engine-as-source is just
  `{kind:"generated", sourceName}` (`sourceRef` absent ⇒ first-party built-in generator,
  DQ-26; no `derivesFrom` — that would re-model the engine as a derivation); #15's
  fork-from-peers likewise `{kind:"community", sourceName}` (`sourceRef` absent — the
  kind value carries the distinctness; the fork picker is an open-terminal component,
  not a method). `derivesFrom:[dataTypeIds]` (DQ-40, #16) is the ingestion's owned-data
  corpus — the write-side analog of a method's `derivesFrom` — emitted verbatim on
  `origin`; give it when the co-spec says the generation READS an owned type (#16's
  dt-card from dt-note), never for a runtime prompt/topic (#14), and add no
  parameterizes edge (the engine reads the corpus server-side).
  `provenance:"per-record"` (DQ-41, #17) marks a non-manual origin as carrying each
  record's individual upstream source; answering it AUTO-ADDS the reserved
  `{name:"importedFrom", type:"provenance", required:false}` field to the type — script NO
  T9 for it (the mergeIdentity system-id parallel; the user never authors it).
  `refresh:"recurring"` (DQ-42, #18) marks a re-pulling seed (absent ⇒ once; dedup
  implicit on `importedFrom` — no syncKey slot, no cadence anywhere); `onConflict:
  "keep-user-edit"|"prefer-source"|"ask-user"` is the per-record edit-precedence —
  answering it AUTO-ADDS the reserved `{name:"userEdited", type:"yes-no",
  required:false}` field (again no T9), and `ask-user` queues T18.
- **T18** (target = the conflicting type; queued by T17's `onConflict:"ask-user"`;
  family, so it holds the floor) `{typeId, typeName, referenceFieldName,
  snapshotFieldName, inboxRequirementId, inboxRequirementDescription, inboxComponentId,
  inboxComponentName, resolverRequirementId, resolverRequirementDescription,
  resolverComponentId, resolverComponentName}` — ONE answer derives the whole
  conflict-review flow (#18): the proposed-update type WHOLE (owned
  collection with the `reference` + `record-snapshot` fields — no T7/T9 for it),
  the two derived requirements (read inbox / do-data resolver; `answerIds` = the
  answers behind the conflicting type), and both components pre-bound — so no T6 loop,
  no `readFrom`, no T15 for them; only the queued T12s (the resolver's is
  `componentType:"form"` + `componentConfig:{mode:"reconcile", snapshotField}`; the
  inbox's `list` queues its T11 drill-down as usual). Aftershocks to script: the T17
  sweep picks up the minted type (finding 14 — answer it away `{kind:"manual"}`, no
  origin written), and the derived requirements get plain T4/T5 confirmation beats
  (pre-filled descriptions accepted verbatim; their queued T6s never materialize — the
  requirements arrived data-bound, so T6's empty-state trigger has no hit).
- **T16** (reads refactor — target = the routing read requirement; queued by T6's
  `readFrom:"network"|"derived"`; chain-tagged, so it drains ahead of the DQ-61
  re-offer — i.e. BEFORE the T2-deferred T15) — three arms (DQ-60 mechanics unchanged):
  authoring `{readId, name?, description?, returns?, inputs?, rowFacet?, orderBy?,
  derived?:true, derivesFrom?:[{dataTypeId, from}], answeredBy, scope?, inputFollows?}`
  creates the `reads[]` node — a non-derived declaration gets `from:"network"`;
  a derived one carries no `from`, its corpus entries each naming their own
  (`from:"self"|"network"|{set}`) — and writes BOTH edges (the requirement's `readIds`
  always; the consuming component's `bindings.readIds` when already formed —
  pre-formation, T15's copy rule lands that side). `answeredBy` is required:
  `{contract:"declared", servedBy?}` — authored in this spec, own deployment unless a
  DID names an external fulfiller (was served:"appview"/"computed" + servedBy) — or
  `{contract:"external", servedBy?, method?}` — someone else's API, the call recorded
  and nothing authored (was topology:"read-appview"; a derived read refuses external).
  **Typed inputs (DQ-69 + DQ-70, ruled together 2026-09-04):** `inputs:[{name, type,
  startsFrom?}]` replaces DQ-23's single `input` (the old key is refused by name). `type` is
  one of `{dataTypeId}` (a record of that kind — the DQ-23 case; #6's `{name:"place",
  type:{dataTypeId:"dt-place"}}`), `{field:{dataTypeId, field}}` (ONE VALUE of a
  fixed-value field — enum / reference / list-of-reference; a free-text field is refused:
  #24's `{name:"kind", type:{field:{dataTypeId:"dt-request", field:"kind"}}}`), or
  `{enum:[…]}` (a fixed list declared in place, non-empty, distinct). `startsFrom` is the
  input's STARTING source — `{dataTypeId, field}` naming a field of a SINGLETON type (the
  reader's own saved record: `{dataTypeId:"dt-settings", field:"defaultKind"}`) whose kind
  and value set fit the input's type (an enum's saved values must all be legal values of the
  input; a reference starts a same-kind input at the same target, or a record input at that
  target), or `{constant}` — a legal value of a closed-list input (never a record). The LIVE
  source is not declared here: it is a do-ui piece's `parameterizes` edge (T11 species B /
  T15's wire), and the engine refuses a form there. Names are unique on the read; several
  inputs are legal; `inputFollows.input` names which record input a follow is relative to
  when there are several. **Multi-type return:** `returns:{dataTypeIds:[…], list:true}` —
  ≥2 distinct modeled types, always a list (#25's `["dt-resource","dt-idea"]`); the feed's
  component is a plain `list` with NO `bindings.union` (the interleaving is the server's;
  DQ-31's union stays the client-side case over the reader's own collections). Every rule
  that read "the returned type" now reads every returned type (scope.by, dedupeBy,
  orderBy, the facet, T14's trigger). **Per-row facet:** `rowFacet:{dataTypeId, count?:true,
  authors?:true}` — the named collection has a reference (or list of references) at EVERY
  returned type; at least one of count/authors; refused on a derived read (#25's
  `{dataTypeId:"dt-helped", count:true, authors:true}`). **Declared sort:** `orderBy:{field,
  direction:"asc"|"desc"}` — the field on every returned type; refused on a derived read
  (#25's `{field:"createdAt", direction:"desc"}`). Neither facet nor sort has a choice
  entry (JSON keys, like `transitive`). The screen adds four headers before the scope's —
  *Returns*, *Per-row facets*, *Caller parameters — typed inputs* (`input record: <type>`,
  `input field: <type>.<field>` for fixed-value fields only) and *Starting sources*
  (`starts from: <singleton>.<field>`). Bind-existing `{arm:"existing", readId}`
  writes edges only, no node (a repeat serving — #6's r6 rebinding `m-get-places`; #24's
  crossing count binding `m-get-supporters`). The **revisit door** `{arm:"fill", inputs?,
  starts?:[{input, startsFrom}], inputFollows?, description?}` answers the revisit-read T16
  (target = the READ id) and does exactly four things, each set-when-absent (DQ-60, widened
  by DQ-71 on 2026-09-03 and by the typed-inputs ruling on 2026-09-04): `inputs` ADDS inputs
  the read does not yet declare, each with its starting source (#6's late `place`; #24's
  `kind` with `startsFrom` Settings — an input already declared is refused, never
  overwritten); `starts` SETS a starting source on a declared input that has none (#25's
  `division`, declared in round 1, starting from `Settings.defaultDivision` in round 3);
  `inputFollows` SETS the follow on a read that has none (a second set is refused);
  `description` REWORDS the prose so it stays true. `scope`, `returns`, `rowFacet`, `orderBy`
  keys are refused; unbinding and retiring have no shape at all (OQ-flow-4's open slivers).
  A follow-only or starts-only fill queues nothing; a fill that supplies `inputs` queues T11
  as before (hit-driven — it materializes only where a list/input seat exists).
  **inputFollows (DQ-71, ruled 2026-09-03):** `inputFollows:{input?, field, transitive,
  reciprocal?, dedupeBy?}` rides the authoring arm (or the revisit door) of a
  `from:"network"` read with `answeredBy.contract:"declared"` that declares a record-typed
  input (`input` names which when several are declared) — the
  PARAMETER-relative follow, its own slot beside `scope`: the corpus starts at the selected
  input record and follows its own `field` links forward to records of the same type (again
  from each reached record when `transitive`), a link counting only where the reached
  record's `reciprocal` field points back at the record that reached it; the gathered records
  dedupe by `dedupeBy` (`"author"` or `{field}` of the returned type). `field` and
  `reciprocal` each name a `reference` or `list-of-reference` field of the INPUT's type whose
  `refTarget` is that same type, and must be different fields. #24's supporters across
  merges: `{field:"mergedFrom", transitive:true, reciprocal:"mergedInto", dedupeBy:"author"}`
  on `inputs:[{name:"request", type:{dataTypeId:"dt-request"}}]`. Static like `scope` — no extra `parameterizes` edge,
  no extra T11. Refused on a derived read, on an external contract, on a set read, without an
  input, on an unmodeled input type, on a field the input's type lacks, on a followed or
  reciprocal field that is not a (list of) reference back to the input's own type, when
  field = reciprocal, or on a dedupe field the returned type lacks. Presented under TWO
  role headers — *The link to follow* (`input follows: <type>.<field>`) and *The link they
  must point back with* (`points back with: <type>.<field>`) — the same self-referencing
  links under each (a sort, never a filter); the JSON keys `transitive`/`dedupeBy` have no
  choice entry (raw-JSON driver; a form UI would carry them). **Scope (DQ-67/68, transplanted):**
  `scope:{by:"author"|{field}, in:{dataTypeId, field?}}` rides the authoring arm of a
  network read only — "keep only records whose author (or named field) is a
  value of the CALLER's own `in.dataTypeId.in.field`" (#22's follows lens: `{by:"author",
  in:{dataTypeId:"dt-follow", field:"person"}}`). Static like `derivesFrom` — no
  `parameterizes` edge, no T11; the engine refuses it on a derived read, on an
  unmodeled or foreign (someone else's network data) collection, or on a field the type
  lacks. `in.field` may be ABSENT — `scope:{by:{field},
  in:{dataTypeId}}` — "the records themselves": keep records whose `by` field points at one
  of the CALLER's own `in.dataTypeId` records (match by record identity; #24's asks-aimed-
  at-my-requests: `{by:{field:"request"}, in:{dataTypeId:"dt-request"}}`). The `by` side
  must then be a `reference` field of the returned type whose `refTarget` is
  `in.dataTypeId`; `by:"author"` with no `in.field` is refused. Presented as the
  per-collection choice `scope in: <type> (the records themselves)`.
- **T15** `{groups:[{componentId, name, requirementIds, dataTypeIds?}],
  joins?:[{componentId, requirementIds}], wire?:{inputComponentId}}` — targets one
  requirement but its groups may bind several. A group's optional `dataTypeIds` narrows
  the formation copy (DQ-64: subset-only, non-empty — the engine throws otherwise), and a
  requirement may appear in SEVERAL groups whose subsets partition its type set — the
  fan-out (#8's five per-kind forms over one requirement): one group per component, each
  narrowed to its one member type, covering all with no overlap. The overlap side of that
  bound means TWO components over one single-type requirement (#2's checklist+form split
  done in one round — #20's r1/r3) cannot ride one answer: split them across two T15
  dispatches (the second fires on a later still-unbound seat, and its groups may freely
  name already-bound requirements). A group binding ONLY do-ui requirement(s) beside a
  read group queues the species-B T11 at that group's component even when it's a composite
  (#20's c-tabs) — decline it `{species:"drill-down", open:false}` when the fixture has no
  `parameterizes`; a join merges bindings and **re-opens the component's T12**
  (re-confirm the realization — the DQ-53 accepted cost). `wire` is the late-arrival wire
  arm (DQ-62): when the pair's second half arrives after the first half's component
  formed, the answer forms its own group AND pins the wire's **input end** (the new
  component when the input arrived late; the named existing one when the read did) — the
  engine routes species B there.
- **T12** `{realization:"componentType", componentType, componentConfig?,
  union?:{memberTypeIds, renderBy}, inputs?}` (`union` = the DQ-31 heterogeneous render, written to
  `bindings.union`; it does NOT touch `dataTypeIds`; `inputs:[{name, type, startsFrom?}]` = the
  component's OWN typed inputs — same shape and checks as a read's, on any realization but
  composed content; a name may not collide with an input of a read the component binds.
  #25's picker: `{realization:"open", …, inputs:[{name:"division", type:{field:{dataTypeId:
  "dt-resource", field:"division"}}, startsFrom:{dataTypeId:"dt-settings", field:
  "defaultDivision"}}]}` — a control's own input starting from the same saved field the feed
  it drives starts from) |
  `{realization:"contentNodes", contentNodes}` | `{realization:"inlay", inlayComponentRef,
  slots?}` | `{realization:"open", description, acceptAsTerminal:true}` (open ⇒ no origin;
  `list` queues T11). `slots` (DQ-49, #20) is the composite's contract-fill map — each fill
  `{value: "text"}` (value-shaped) or `{componentIds: [...]}` (component-shaped, ORDERED;
  the ids are already-formed components) — written verbatim to `bindings.slots`; the
  mutate strips every slotted child from every view's top-level `componentIds` (a no-op
  under defer-placement — the children just never enter it), and a slot seat counts as
  PLACED thereafter, shrinking the T20 pass (and satisfying T19) to top-level components
  only. Any data-binding realization (componentType/inlay/open — DQ-56) may
  carry `lexiconFieldPicks:[{dataTypeId, fields, cardinality}]` — the DQ-19 projection +
  finding-15 cardinality snapshot for an existing-lexicon type, riding the T12 where the
  type first binds (after a join, the re-asked T12 — #5's shape).
- **T11** (target = the list component) `{species:"drill-down", open:true, detailViewId,
  detailViewName?}` — creates the detail view directly; naming an EXISTING view writes the
  edge only (no view created, name unneeded — #9's two drill-downs into one detail view) —
  or `{species:"drill-down", open:false}` ("nothing", ledger-only). Species B `{species:"input-to-read",
  readComponentId, input?}` targets the **do-ui input**: T15's two-linked answer routes the queued
  item at the pure-do-ui group's component (DQ-58(b)) — as does a late-arrival T15's
  `wire` answer (DQ-62), which pins the input explicitly — the routed item survives
  sweeps, and its answer writes the input's `parameterizes`. Typed (DQ-69 + DQ-70,
  2026-09-04): `input` names the target's typed input this value fills (the target's own
  inputs plus those of the reads it binds) and is REQUIRED when the target declares any —
  the edge is then `{target, input}` (#25's `c-division-picker.parameterizes = {target:
  "c-division-feed", input:"division"}`); where the target declares none, leave `input` out
  and the edge is the bare id as before (#6/#9's search over a plain self read, #21's
  `c-handle-picker.parameterizes = "c-feed"`). The source must realize a do-ui requirement
  and no do-data one (a form is refused by name); a source with its own typed inputs must
  hold one of the same type as the input it fills.
- **T20** `{decision:"split", views:[]}` to **defer placement** (the standing idiom: defer
  every component, then the last component's T20 supplies all views with full, ordered
  `componentIds`; a view entry may carry `inputs?` — its own typed inputs, same checks as a
  read's, no example yet); `{decision:"keep-default", viewId, viewName}` for one-view apps. The
  same component id may appear in several views' `componentIds` (`card:component-reuse` —
  #10's shared display in both views).
- **T10** `{decision:"decline"}` unless the fixture has a nav component (a decline leaves
  the document exactly as it is — at a re-offer that means the existing menu stays;
  `{decision:"remove"}` is the explicit removal). The nav arms —
  `{decision:"keep-default"|"customize", componentId, name, nav}` (identical mutate;
  customize when the fixture's labels differ from the view names the default would derive,
  #11) — create the component WHOLE: `componentType` = `nav.navControlType` (the DQ-45
  must-match rule), `bindings.viewIds` derived from the config's view references in
  encounter order (items / pageOrder / links, then `landingViewId`), `bindings.nav`
  verbatim; no T15, no T12, no requirementIds. Menu branch shape: `{navControlType:"menu",
  landingViewId?, items:[{viewId, label}]}` (items order = render order; `menuVisibleOn`
  omitted ⇒ every view). Forward-back branch shape: `{navControlType:"forward-back",
  pageOrder:[viewIds...], landingViewId?, prevLabel?, nextLabel?}` (pageOrder = the fixed
  Next/Back sequence; labels omitted ⇒ framework Back/Next; `customize`, since the
  proposed default is a menu — #12). Direct branch shape: `{navControlType:"direct",
  landingViewId?, links:[{fromViewId, toViewId, label?}]}` (per-edge asymmetric graph;
  `viewIds` derives from each link's from-then-to in encounter order; label omitted ⇒
  derived from the target view's name; `customize` again — #13). The new component lands realized-but-unplaced, so **T20 re-fires
  targeting it** as the session's last question: its split answer re-supplies every
  existing view's full ordered `componentIds` (#11's `[content, c-nav]` × 3 — the nav
  reuse placement). Every view a nav answer names must exist (no forward references).
  The presented question carries the wizard's `proposal` (a menu over the top-level views;
  at a re-offer, the CURRENT config with the new top-level views appended) — a
  `keep-default` may omit `nav` to take it, and at a re-offer may omit `componentId`/`name`
  too (the component keeps its id; a different id is refused). A re-offer's keep/customize
  supersedes the nav whole, keeps its placement, and also places it on the newly added
  views (unless an explicit `menuVisibleOn` says otherwise) — no T20 re-fire.
- **T19** (armed only by `{event:"request-generation"}` — script it at the authored
  graph's quiescence; chainless, target = the gate item) `{subject:"requirement",
  action:"build"|"remove"|"already-covered"}` | `{subject:"component",
  action:"place"|"remove"}` | `{subject:"view", action:"link"|"remove"}`. `already-covered`
  writes `realization:"implicit"` — the only writer of that slot (#20's r6, the structural
  read T6 skipped); `build` queues T15, `place` queues T20, the rest mutate/queue nothing
  further. The `view` item (note `unreachable view`, DQ-66) names a view no menu item,
  page-order entry, direct link, or `parameterizes` edge reaches and that is not the
  landing view — reported only when a nav component exists (several views with no chrome
  is DQ-34's legal state): `link` re-opens T10 with the page appended to the current menu
  (a second decline reports it again); `remove` drops the view and its components return
  to T20. A clean graph surfaces no items and the event alone changes nothing.

## Established idioms

- **Two intake shapes per round (DQ-61).** A session that forms components between
  intents (the #1/#2/#3/#5 narratives) exits each round — `{done: true}` right before the
  round's first T15 — and re-enters through `{event:"new-line-of-thought"}`. A session
  that defers grouping across intents (#21) answers the re-offer with the next intent
  directly (no event) and exits once, before the single T15 — which targets the LATEST
  unbound requirement (its chain holds the floor; the earlier requirement's deferred T15
  goes stale once the group binds it — #21, #8's r1+r2 fold). Match the co-spec's
  narrative; the exit's position is always "where the chain drains" and the harness error
  pinpoints it.
- **Dataless show rounds (#11):** a `non-data` T3 never routes T6 — each show's T5 queues
  its T15 directly, so the round runs T5×n → re-offer exit → T15×n → T12×n → T20×n
  (defer-placement as usual). The `contentNodes` realization derives `origin:"first-party"`
  and writes no componentType; `bindings` stays `requirementIds` alone (empty dataTypeIds
  is omitted, not `[]`).
- **Late references ride `revisit-fields`** (DQ-52): a field referencing a type that
  doesn't exist yet is authored honestly later — `{event:"revisit-fields", dataTypeId}`
  then the normal T9 loop (#1's `list` ref, #2's `status` enum, #3's `intervals`).
- **A declared read's late input rides `revisit-read`** (DQ-60, the DQ-52 mirror): a read
  whose `input` type isn't modeled yet is authored WITHOUT input at its natural T16, then
  `{event:"revisit-read", readId}` once the type exists; the fill T16 (see the arms
  above) is fill-empty-only. The event's enqueued item takes no cuts — already-queued
  chain items (T12/T20 etc.) dispatch first; #6 fires it at a between-rounds quiescent
  seam, beside its `revisit-fields`.
- **A saved default reaches a read as its input's starting source, through the same door**
  (DQ-69 + DQ-70, 2026-09-04): a read declared before the Settings singleton exists declares
  its typed input without `startsFrom` (or, #24, no input at all — the filter was prose);
  once the singleton is modeled, `{event:"revisit-read", readId}` and `{arm:"fill",
  starts:[{input, startsFrom:{dataTypeId:"dt-settings", field}}]}` (or `inputs:[…]` with the
  starting source in the entry). The settings form is a PLAIN T15 group — never a wire: the
  engine refuses a form as a live source. A switcher, if the co-spec has one, is its own
  do-ui piece wired the DQ-62 way; its own `inputs` at T12 may start from the same field.
- **A crossing count revises the existing read through the same door** (DQ-71, 2026-09-03):
  at the later requirement's T16, bind the existing read (`{arm:"existing", readId}`), then
  `{event:"revisit-read", readId}` and answer its T16 with `{arm:"fill", inputFollows,
  description}` — one read, the slot on it, its prose true; never a twin (#24's
  `m-get-supporters`, `sessions/24-demand-sites.refactor.json`).
- **Late requirements ride T15 joins** (DQ-53): a component accretes across answers; each
  join re-asks T12 and the script re-confirms the same realization.
- **A fixture state no session reaches is a Red, not a scripting puzzle** — queue a DQ in
  the design repo (precedents: DQ-51, DQ-53, DQ-54, DQ-55, DQ-56) and stop.
- Emission is authorless; `app.name`/`description` come from T1.

## Remaining fixtures — the first-exercise each brings

None — every committed fixture has a replay.
