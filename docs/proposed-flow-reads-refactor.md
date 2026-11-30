# Proposed wizard-flow.md prose — the reads refactor + DQ-71 (landing draft, 2026-09-03)

Replacement text for `notes/wizard-flow.md` (design repo), ready to paste when the branch
lands. Sections covered: the T6 follow-up clause, T9 (the field menu's two new entries),
T13 (rewritten whole), T14 (rewritten whole, with the ruled external-contract exemption),
T16 (rewritten whole, with DQ-71's follow slot, its two role headers, and the widened
revisit door), plus the small edits other sections need, and — at the end — the
`schema/v0.md` deltas DQ-71 adds. The prose matches what the branch engine actually does;
grounding lines cite the 2026-09-01 ratification (`notes/reads-refactor.md`), its
2026-09-03 trial review (the eight riders), and the DQ-71 ruling (2026-09-02/03).

---

## Edit inside T6 — the loop-end follow-up (replaces the "read-serving follow-up" clause)

> **Whose-records follow-up** (reads refactor, 2026-09-01 — re-shapes finding 13's
> read-serving follow-up): asked for EVERY read, once, on the answer that concludes the
> attach loop (the DQ-64 `nothing-else` decline): *whose records does this show — just
> this user's own, a set of people you can list, everyone on the network, or something
> worked out from other data?*
>
> - **self** — the signed-in user's own repo. The unmarked default: nothing is written,
>   no further question; a plain read stays exactly as light as before the refactor.
>   **Silence has a defined meaning** (trial-review rider 4, 2026-09-03): a read with no
>   `reads[]` entry shows the **whole collection** of the user's own records of the type,
>   answered by the client. A drill-down or search selection narrows it through the
>   component's `parameterizes` edge (DQ-24), never through an entry; an entry appears the
>   moment a read declares anything beyond that — beyond-self repos, an `input`, a scope
>   (or, should DQ-69 rule it, a field-value filter — today that need lives in prose).
> - **a set** — a listable set of people. Routes **T13** (the set question).
> - **the network** — repos that cannot be enumerated. Routes **T16** (who answers it).
> - **worked out (derived)** — values present in no source record. Routes **T16** (the
>   derivation declaration).
>
> An external publisher's own aggregation (#5's Bluesky feed) answers **network** — T16
> then records the external contract (the old `topology:"read-appview"`). Records the
> user writes to their own repo in someone else's lexicon (#9's follows) answer **self**
> — the old flow's read-appview label entangled someone-else's-format with
> someone-else's-service. The `already-on-network` arm no longer queues any type-level
> question: where the records come from is the read's own declaration at the loop's end.

## Edit inside T9 — the field menu (DQ-71, ruled 2026-09-03)

> - **Field kinds:** the closed set gains **`list-of-reference`** — typed like `reference`
>   (`refTarget` names the data type) but list-valued: an array of references, each possibly
>   to a record in another user's repo. It is `reference`'s sibling on the menu, not a
>   sub-flow: *a list of references to <T>*, authored in one beat. It is **not** an
>   object-list wrapping one reference sub-field — that reading (the DQ-71 forward-form
>   trial's `mergedFrom.request` path) was ruled a reading, not the shape. DQ-16's precedent:
>   the closed kind set grows per forcing example; #24's `Request.mergedFrom` (the requests
>   this one absorbed) is the forcing field.
> - **Self-reference:** the *reference to <T>* and *a list of references to <T>* entries are
>   offered for **every** modeled type, **the one being edited included** (shown as
>   *reference to Request (another one of these)* while Request is on the floor). A record
>   may link to others of its own kind — #24's `mergedInto` and `mergedFrom`. Before this
>   ruling the menu excluded the current type, so a self-link was reachable only by typing
>   it from the catalog (#24's first run, finding 4).
> - The object-list recursion (T9-object) offers whatever T9 offers, so `list-of-reference`
>   joins the sub-object menu automatically (the 2026-07-12 rule).

## T13 — Declare whose records a shared read shows (the set question)  *(reads refactor, ratified 2026-09-01 — replaces the DQ-8/DQ-12 type-topology question)*

- **Trigger:** queued-only — reached from T6's whose-records follow-up when the builder
  answers *a set of people*. Target = the read requirement. A read that is plainly
  `from:"self"` never costs this question.
- **Prompt:** "Which set of people does this read draw from? Specific people you name
  now — decided at setup — or the app manages membership itself?" *(phrasing TBD —
  OQ-flow-3)*
- **Response mode:** `closed-choice` + the form's own follow-through (`free-text` /
  `select-from-prior`).
- **Options — the three ratified set forms (point 8, none prohibited):**
  - **specific people I'll name** → `set: ["did:…", …]` — a literal, non-empty list of
    identities, DID-only (the `servedBy` reasoning: portable, verifiable). An
    instance-specific spec is the builder's legitimate choice (a hardcoded family app).
  - **decided at setup** → `set: "configured"` — whoever deploys the app configures the
    roster (the bare-URL-behind-`servedBy` pattern's sibling).
  - **the app manages membership itself** → `set: { of: "input", field }` — the members
    are derived from the app's own records: start at the read's `input` record (the
    read must declare `input`, and its type must already be modeled — the DQ-60
    no-forward-reference mirror) and follow the named declared field. Only the
    single-field follow is admitted; longer paths would prejudge DQ-71, which stays
    queued. Removal falls out free: the corpus is the membership as it stands, so a
    removed member's records drop out of scope on the next merge.
- **Mutation:** creates the `reads[]` node — `{ id, returns, input?, from: { set } }` —
  and writes both edges (the requirement's own `readIds` always; the consuming
  component's `bindings.readIds` when already formed — T15's copy rule lands it
  pre-formation). No `answeredBy` is authored: a set is enumerable (after at most one
  extra read for the data-derived form), so the client answers — the DQ-44 floor holds.
- **Queues:** T11 when `input` is present (the parameter's runtime value comes from a
  selection affordance, as for T16). Nothing else — but note the sweep: the moment this
  node lands, a written returned type meets T14's structural condition and the identity
  question dispatches next (family).

## T14 — Set the data type's merge identity  *(grounded — DQ-9, subtractive identity 2026-05-30; trigger made STRUCTURAL by the reads refactor, 2026-09-01 point 5)*

- **Trigger:** structural, no longer an enum value — a type the app WRITES (some
  `do-data` requirement carries it) that some read draws from BEYOND `self` (a `reads[]`
  node with `from` set/network returning it, or a derivation corpus entry naming it
  beyond self), with `mergeIdentity` still unset. Fires the moment both halves first
  hold — typically right after the T13/T16 that mints the beyond-self read, which may be
  rounds after the type was modeled (the deliberate re-seating: the sharing question
  follows the READ that shares the type, not the type's creation). It is data-modeling
  family, so it defers pending T6 re-offers in its chain.
- **One-step closed template** (unchanged): *"If two users each have a <Type Name>,
  should they be able to collaborate on the same <Type Name> — see each other's via
  merge, update each other's, mark each other's done/removed?"*
  - **yes** → `mergeIdentity:"system-id"`; auto-adds the reserved
    `{name:"id", type:"id", required:true}` field (values framework-supplied).
  - **no** → `mergeIdentity:"per-record"`.
- **New reach:** formerly-"aggregated single-writer" types now answer it too — reviews
  and ratings answer *no* ("each record distinct"), grocery items answer *yes* ("same
  logical thing"). Emission enforces the answer as a hole (`required & explicit`, the
  DQ-9 posture under the structural condition).
- **Not asked** for unwritten types (someone else's network data has someone else's
  identity semantics), for self-only types (nothing merges), or — **ruled 2026-09-03
  (trial-review rider 1)** — for a written type whose only beyond-self reads are answered
  by an **external contract** (`answeredBy.contract:"external"`): the client fetches no
  copies to reconcile, so merge identity has nothing to say; the composer's
  `app.bsky.feed.post` is never asked and carries no `mergeIdentity`. The same exemption
  governs emission's "written and read beyond self needs a merge identity" hole and
  T9-enum's tombstone gate (a tombstone means nothing where nothing merges). A **derived**
  read's `returns` does not count either (rider 6) — its corpus entries do.

## T16 — Declare a network/derived read and bind it  *(reads refactor, ratified 2026-09-01 — absorbs the old "author an appview/computed method" template; mechanics inherited from DQ-21/23/26/28/60 and DQ-67/68; the parameter-relative follow, its two role headers and the widened revisit door — DQ-71, ruled 2026-09-03)*

Fires when a read's records come from the whole **network** (repos that cannot be
enumerated — the rung where a standing service becomes physically unavoidable) or are
**derived** (values present in no source record — DQ-26's collect-vs-derive line,
surviving as the read's `derived:true`). Queued-only: reached via T6's whose-records
follow-up (`network` / `derived`), or via the **revisit-read** user event (was
revisit-method; target = the read; its widened door is described below). Following a
link is still collecting — existing records, more of them — relative to the **parameter**
the read was given, not to the caller (DQ-71's line against the scope slot).

- **The declaration (the `new` arm):** `{ readId, name?, description?, returns?,
  input?, derived?, derivesFrom?, answeredBy, scope?, inputFollows? }` — creating the
  `reads[]` node:
  - **returns / input** — unchanged (DQ-23): the output shape the component's render
    derives from, and the one per-call caller parameter. Input may not
    forward-reference an unmodeled type (DQ-60); the revisit-read fill remains the
    late door, fill-empty-only.
  - **from** — written by the template: `"network"` for a non-derived declaration; a
    derived read carries NO `from` — its corpus locations ride the `derivesFrom`
    entries, each `{ dataTypeId, from: "self" | "network" | {set} }` (point 6: types no
    longer say where their records live, so the corpus is (type, from) pairs).
  - **answeredBy** — REQUIRED here (point 4); the template's central question:
    - `{ contract: "declared", servedBy? }` — the contract is authored in THIS spec.
      `servedBy` absent = the app's own deployment, the **runnable-default guarantee**
      applying exactly as before (was `served:"appview"` / `served:"computed"`);
      `servedBy: <DID>` names a published external fulfiller (DID-only — a bare URL is
      deploy config; DQ-26 re-resolved, unchanged).
    - `{ contract: "external", servedBy?, method? }` — someone else's existing API (was
      `topology:"read-appview"`): the spec records the service DID and the callable
      method name and generates only the call; NO method is authored — the external
      service's aggregation is its business (the DQ-19/#5 posture). A derived read
      refuses an external contract (an external API's derivation is likewise its own
      business — record it as a plain external network read instead).
  - **scope** — the DQ-67/68 grammar transplanted UNCHANGED onto network reads (point
    7): `{ by: "author" | {field}, in: { dataTypeId, field? } }`, with the DQ-68
    records-themselves form and its reference-typing rule intact. The caller-owned
    check is structural now: `in` may not name a type that is someone else's network
    data (never written by the app AND returned by a network read) — the heir of the
    old not-read-appview check. Still a static declaration: no `parameterizes` edge,
    distinct from `input`. Anything relative to the parameter is **not** a scope — it is
    the next slot.
  - **inputFollows** (DQ-71, ruled 2026-09-03) — the **parameter-relative follow**, its
    own slot beside `scope` (DQ-28's separate-slot precedent: one slot never means two
    things; and the follow yields *records to join on*, not *repos to fetch*, so it is not
    a form of the `from` set grammar either): `{ field, transitive, reciprocal?, dedupeBy? }`.
    Legal only on a `from:"network"` read with `answeredBy.contract:"declared"` that
    declares an `input` — the corpus starts at the selected `input` record and follows its
    own `field` (a `reference` or `list-of-reference` from the input's type back to that
    **same** type, so chains are well-defined) to other records of that type, repeating
    when `transitive`; a link counts only where the reached record's `reciprocal` field (a
    reference or list of references of the same type, **different from `field`**) points
    back at the record it was reached from — both signed records say so; the gathered
    records dedupe by `dedupeBy` (`"author"`, one per writer identity, or a field of the
    returned type). Computed at read time by construction — the slot rides a read whose
    aggregation is evaluated per call over live records. Static like `scope`: no extra
    `parameterizes` edge. #24: supporters of this request plus of every request it
    absorbed — `{ field:"mergedFrom", transitive:true, reciprocal:"mergedInto",
    dedupeBy:"author" }` on `input: dt-request`. **Refused, naming the fix:** on a derived
    read; on an external contract (someone else's API will not follow this spec's links —
    prose behind a reference stays the honest form there, DQ-71 point 2); on a set read;
    without an `input`; on an unmodeled input type; on a field the input's type lacks; on
    a followed or reciprocal field that is not a (list of) reference back to the input's
    own type; when the followed link and the back-pointer are the same field; on a dedupe
    field the returned type lacks.
  - **Presentation of the follow — two role headers** (DQ-71 question 5): every
    self-referencing link of every modeled type is offered under **The link to follow**
    and again under **The link they must point back with** — the same links under each
    header, a sort never a filter (DQ-68's device; OQ9(b)'s lean untouched). The typing
    rule bounds the list exactly (only links from a type back to itself), so nothing
    acceptable is hidden and nothing unacceptable is shown; #24 sees two entries under
    each header (`mergedInto`, `mergedFrom`), both true — one per role. The chains flag
    and the dedupe rule are parts of the same answer, rendered as controls by the browser
    UI; the raw-JSON driver carries them as keys.
- **Bind-existing arm** (DQ-60, unchanged): prior declared reads are offered; picking
  one writes only the edges. When a later requirement's read is an existing read whose
  meaning must grow (#24's crossing count), the honest path is **bind it here, then
  revise it through the revisit door** — never author a twin (DQ-71 question 4).
- **The revisit door — widened (DQ-60, then DQ-71 on 2026-09-03):** the revisit-read
  event re-fires this question targeted at the read; its screen says what it can do
  (fill, set the follow, reword) instead of re-asking the whole declaration. The fill
  answer `{ arm:"fill", input?, inputFollows?, description? }` does exactly three things:
  fills an **empty** `input` (unchanged — a set input is never overwritten); **sets** an
  absent `inputFollows` (a follow already set is not edited — fill-empty-only governs the
  slot); **rewords** `description` so it stays true once the follow is added ("pointing at
  the given request" becomes false the moment the corpus crosses merges). Nothing else:
  a `scope` key is refused, and unbinding or retiring a read has no shape — those stay
  OQ-flow-4's open slivers (DQ-60 left them open; DQ-71 rules only this widening). A
  follow-only fill queues nothing; a fill supplying `input` queues T11 as before.
- **Step 2 — bind it, both edges** (DQ-60 2b, unchanged; mechanical rename): the
  requirement's own `readIds` always, the consuming component's `bindings.readIds` when
  already formed; pre-formation, T15's copy rule lands the component side.
- **Queues:** T11 when `input` value comes from a selection affordance — never for
  `derivesFrom` corpora, a scope's caller collection, or a follow's links (no edge; the
  follow is declared shape).

## Consequential edits elsewhere in the flow doc

- **The "Revisit a method" user-event bullet** (flow doc § user events): renamed
  **revisit a read**; its last sentence no longer says "fills the empty input only" — the
  door does the three things above and nothing else.
- **T9-object:** the sub-object menu gains `list-of-reference` automatically (whatever T9
  offers).
- **Open-questions cross-references:** OQ9's DQ-71 note closes (parameter-relative
  corpora have a slot; it is not a scope); OQ-flow-4 records the door's widening and lists
  scope-edit, unbind and retire as still open, plus the tombstone late-door sliver
  (trial-review rider 2, #24 session two as the forcing run).

- **T8:** drop "queues T13" — no type-level question follows creation; the family
  sequence is now T9 → T17 (one seat shorter).
- **T9-enum:** the tombstone gate reads the structural merge condition (written + read
  beyond self) at ANSWER time; the "T13 before the enum's second beat" ordering
  invariant (DQ-50 invariant 3) is retired. Known gap: an enum authored before the
  first beyond-self read cannot take a tombstone at authoring and no late door exists
  (#2's enum happens to arrive after the shared reads; a forcing example would need a
  revisit ruling).
- **Two layers / worklist:** invariant 3 retired; T13 leaves the data-modeling family
  (it is a read question now, T16's peer); T14 stays family.
- **T18:** the minted proposed-update type carries no topology (nothing to say — its
  reads are plain self reads).
- **Emission completeness:** the "every type has a topology" hole is replaced by "a
  written type read beyond self has `mergeIdentity`".
- **Vocabulary sweep:** `methodIds` → `readIds` (requirements and bindings);
  `methods[]` keeps only the never-exercised procedure door; the revisit-method user
  event is renamed revisit-read.


## `schema/v0.md` deltas — what DQ-71 adds (draft, 2026-09-03)

To be applied with the reads refactor's own schema propagation (`reads[]`, the deleted
`topology`, `readIds`); these are the DQ-71 additions only, worded to sit inside that.

1. **`fields[].type` — the closed set grows:** `"text" | "number" | "yes-no" | "date" |
   "reference" | "list-of-reference" | "enum" | "id" | "blob" | "object-list" |
   "external-id" | "provenance" | "record-snapshot"`. `list-of-reference` (DQ-71,
   2026-09-03; DQ-16's grow-per-forcing-example precedent): an array of strong references
   to records of `refTarget`, each possibly in another user's repo (AT-URIs, as for
   `reference`). `refTarget` is REQUIRED when type = `reference` or `list-of-reference`. A
   type may target itself with either kind (#24's `Request.mergedInto: reference(Request)`,
   `Request.mergedFrom: list-of-reference(Request)`). Lexicon mapping: `reference` → a
   strong ref; `list-of-reference` → an array of strong refs — NOT an array of objects each
   holding one ref (that shape is an `object-list` and means something else).
2. **`reads[].inputFollows?`** — a new optional slot on a read, beside `scope`:
   ```jsonc
   "inputFollows"?: {
     "field": string,                       // a reference | list-of-reference field of the INPUT's type
                                            // whose refTarget is that same type — followed from the
                                            // selected input record outward
     "transitive": boolean,                 // follow again from each reached record (chains)
     "reciprocal"?: string,                 // a different reference | list-of-reference field of the same
                                            // type; a link counts only where the reached record's
                                            // reciprocal points back at the record that reached it
     "dedupeBy"?: "author" | { "field": string }   // one gathered record per writer identity, or per
                                                   // value of a field of the RETURNED type
   }
   ```
   **Rules:** legal only where `from:"network"` AND `answeredBy.contract:"declared"` AND
   `input` is present (a derived read, an external contract, a set read, or a read with no
   caller parameter may not carry it); `field` ≠ `reciprocal`; `dedupeBy.field` names a
   field of `returns.dataTypeId`. Meaning: the corpus is the records of `returns.dataTypeId`
   about the selected input record AND about every record reached from it (the relation
   between the returned type and the input stays as implicit as it is for every `input`
   today — the returned type's reference to the input's type). Computed at read time; the
   slot is declared shape — no `parameterizes` edge beyond the one `input` carries. Not a
   scope: `scope` is relative to the CALLER's own records, `inputFollows` to the PARAMETER
   (OQ9(a)'s boundary); the two may coexist (untested in any session so far).
3. **The revisit-read door's scope (a validator-facing note, not a slot):** a session may
   change an existing read in exactly three ways after authoring — fill an absent `input`,
   set an absent `inputFollows`, replace `description`. `scope`, `returns`, `from`,
   `answeredBy`, the edges, and the node's existence are not editable post-authoring
   (OQ-flow-4's open slivers). A document is never wrong for having been revised this way;
   the constraint is on the flow, recorded here so the schema's reader knows why a read's
   description may postdate its declaration.
