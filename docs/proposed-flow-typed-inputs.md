# Proposed wizard-flow.md prose — typed inputs (DQ-69 + DQ-70, landing draft, 2026-09-04)

Replacement text for `notes/wizard-flow.md` (design repo), ready to paste when the branch
lands. Written to sit ON TOP of `docs/proposed-flow-reads-refactor.md` (the reads refactor +
DQ-71 draft, still unpropagated): where a section below replaces a bullet that draft
introduced, the bullet is quoted whole; where it adds, only the addition is given. Sections
covered: T16 (the read declaration — its inputs, two sources, multi-type return, per-row
facet, declared sort, the narrowed candidate list, and the widened revisit door), T13 (the
same input shape), T11 (the typed live source), T15 (the wire arm's do-ui rule), T12 (a
component's own inputs), T20 (a view's inputs), T6 (one note), and the consequential edits;
at the end, the `schema/v0.md` deltas. The prose matches what the branch engine does.
Grounding: `decisions.md` § 2026-09-04 ("DQ-69 + DQ-70, ruled together").

---

## Edit inside T6 — the whose-records follow-up's silence note

Replace the parenthetical "(or, should DQ-69 rule it, a field-value filter — today that
need lives in prose)" with:

> A filter by a field value is a **typed input** of the read (DQ-69 + DQ-70, 2026-09-04):
> one value of a fixed-value field, declared at the read question with its starting source,
> and filled live by a do-ui piece's `parameterizes` edge. It is never silence and never prose.

## T16 — Declare a network/derived read and bind it  *(add to the grounding tag: "typed inputs with two sources, the multi-type return, the per-row facet, the declared sort and the fixed-value candidate rule — DQ-69 + DQ-70, ruled together 2026-09-04")*

Insert, after the intro paragraph:

> A read, like a UI component, takes **inputs** — the values it needs beyond its data —
> and the spec's job is to say where each input's value comes from: not how the code
> fetches it, but enough that a generator can build the fetch from the document alone. For
> any one input there are two separate questions: what supplies its **live** value while the
> app runs (a control the reader operates), and what its **starting** value is before the
> reader does anything (a saved field, or a constant). An input must be **typed** for either
> source to be checkable. The board's read declares a *kind* input; the division page's a
> *division* input; a profile picture's component a *size* input.

Replace the **returns / input** bullet of the declaration with these three:

> - **returns** — the output shape the component's render derives from (DQ-23): one record
>   type `{ dataTypeId, list }` — or, on a gathered read, **several record types as one
>   list** `{ dataTypeIds: [...], list: true }` (DQ-69 point 4): at least two distinct
>   modeled types, always a list. The interleaving is done where the records are gathered;
>   every timeline, notifications feed and search result has this shape. DQ-31's client-side
>   union over the reader's *own* collections is the display-time sibling — a multi-type
>   return's component is a plain `list` with **no** `bindings.union`. Every rule that read
>   "the returned type" now reads *every* returned type: `scope.by`, the follow's `dedupeBy`,
>   `orderBy`, the facet's pointing rule, T14's structural trigger and the scope headers'
>   sort.
> - **inputs** — the read's typed inputs (DQ-69 + DQ-70), `[{ name, type, startsFrom? }]`;
>   DQ-23's single record-typed `input` is now one case of this list and the old slot is
>   gone. `type` is one of: a **record** of a modeled type `{ dataTypeId }` ("a place");
>   **one value of a fixed-value field** `{ field: { dataTypeId, field } }` — an enum, a
>   reference, or a list of references ("which kind", "which division"; free text is
>   refused — "which *why*" is not a parameter anyone asks for); or a **fixed list** declared
>   in place `{ enum: [...] }` ("sm | md | lg"). Names are unique on the read; several inputs
>   are legal. **The question that declares an input also asks its starting source**
>   (point 3 — a declared fact, not prose: "the board opens on my default kind" is part of
>   what the app is, DQ-44's honest-map test): `startsFrom` is `{ dataTypeId, field }` — a
>   field of a **singleton** type, the reader's one saved record (`Settings.defaultKind`),
>   whose kind and value set fit the input's type — or `{ constant }`, a legal value of a
>   closed-list input (a record is never a constant). The **live** source is not declared
>   here: it is the existing "keep it separate, and wire it" connection — a do-ui piece's
>   `parameterizes` edge, drawn at T11/T15 and now naming the input it fills. Both sources
>   are optional and both are allowed at once: with only a starting source the input is a
>   filter the reader cannot change on the page; with both, the page opens on the saved
>   default and changes when the reader uses the control. An input may not
>   forward-reference an unmodeled type, and a starting source may not name a singleton
>   that does not exist yet (DQ-60): the revisit door adds them later.
> - **rowFacet** — a **per-row derived facet** on a gathered collect (DQ-69 point 5):
>   `{ dataTypeId, count?, authors? }` — each returned row also carries the count and/or the
>   authors of the records of that type that point at it ("N people marked this, and who").
>   Part of the same read, not a second one — the server gathering the rows has the pointing
>   records in hand. DQ-21/DQ-26's collect-versus-derive line is redrawn at the row: a
>   collect may carry a per-row derived value; a read that *returns* derived values is still
>   `derived`. **Refused:** on a derived read; without a `returns`; on a singleton; on a type
>   with no reference (or list of references) at *every* returned type; carrying neither
>   count nor authors. The facet's type is not itself "read beyond self" — no copies reach
>   the client — so it does not trigger T14. Known softness (from the trial): a type with two
>   reference fields at the same target gives the facet no way to say which counts.
> - **orderBy** — the **declared sort** (DQ-69 point 6): `{ field, direction: "asc" | "desc" }`
>   rather than "newest first" in prose; the field must exist on every returned type; refused
>   on a derived read. atproto records carry no guaranteed creation time of their own — the
>   record key's timestamp is a convention and `indexedAt` is the gatherer's clock — so a
>   sort by time needs an author-stated field (#25's `createdAt`). An implicit
>   "creation order" facet was rejected as dishonest.

Replace the **Presentation of the follow** bullet's opening with (the rest unchanged):

> - **Presentation — the typed headers, then the scope's, then the follow's.** Before the
>   scope's two headers the screen offers four more, each a sort and never a filter — with
>   one typing rule applied to the candidate list itself (**point 8**): *Returns* (every
>   modeled type, plus "several types as one list"); *Per-row facets* (every collection
>   with a reference at some modeled type, as `row facet: <type> pointing at <T1> / <T2>
>   (count / authors)`); *Caller parameters — typed inputs* (`input record: <type>` for each
>   type, and `input field: <type>.<field>` for **fixed-value fields only** — enum,
>   reference, list of references; never free text — which cuts #25's nine field-value
>   entries to five); *Starting sources* (`starts from: <singleton>.<field>` for every
>   fixed-value field of every singleton type). A fixed list, a constant, and the sort ride
>   the answer as keys (a form UI would carry them as controls). This is a *typing* rule,
>   not the communal-versus-caller-kept test OQ9(b) declined; OQ9(b)'s over-inclusive lean
>   is untouched for scope candidates.

Replace the **revisit door** bullet:

> - **The revisit door — widened again (DQ-60; DQ-71 on 2026-09-03; typed inputs on
>   2026-09-04):** the revisit-read event re-fires this question targeted at the read; its
>   screen says what it can do. The fill answer `{ arm:"fill", inputs?, starts?,
>   inputFollows?, description? }` does exactly **four** things, each **set-when-absent**,
>   never an edit: `inputs` **adds** inputs the read does not yet declare, each with its
>   starting source (the DQ-60 door, now per named input — an input already declared is
>   refused, never overwritten); `starts: [{ input, startsFrom }]` **sets** a starting
>   source on a declared input that has none (#24's default kind: the board read's `kind`
>   input exists from round 1, its Settings singleton from round 4; #25's `division` the
>   same way); `inputFollows` **sets** an absent follow; `description` **rewords** the
>   prose. `scope`, `returns`, `rowFacet` and `orderBy` keys are refused; unbinding or
>   retiring a read has no shape — OQ-flow-4's open slivers. A follow-only or starts-only
>   fill queues nothing; a fill supplying `inputs` queues T11 as before (it materializes
>   only where a list/input seat exists).

Replace the **Queues** bullet:

> - **Queues:** T11 when an input's value comes from a selection affordance (its live
>   source) — never for `derivesFrom` corpora, a scope's caller collection, a follow's links,
>   or a starting source (a saved field draws no edge).

## Edit inside T13 — the set question's declaration

In the **Mutation** bullet, `{ id, returns, input?, from: { set } }` becomes `{ id, returns,
inputs?, from: { set } }` — `returns` and `inputs` exactly as T16's (a multi-type return is
legal; the same input typing and starting-source checks apply). The data-derived set form
becomes `set: { of: "input", input?, field }`: it starts at the read's **record-typed** input,
`set.input` naming which when several are declared. `inputFollows.input` does the same for
the follow. A per-row facet and a declared sort are not offered on a set read (no example has
needed them).

## T11 — Parameter edge: drill-down / input→read  *(add to the grounding: "species B typed — DQ-69 + DQ-70, 2026-09-04")*

Replace the species-B sentence of the mutation:

> - **Species B — the live source of a typed input.** The answer `{ species:"input-to-read",
>   readComponentId, input? }` writes the do-ui component's `parameterizes`. Where the
>   target component declares typed inputs (its own, or those of the reads it binds), the
>   answer **must name the input it fills** and the edge is `{ target, input }`; where the
>   target declares none, `input` is left out and the edge is the bare component id as
>   before — a search narrowing a plain self read (DQ-24; the reads refactor's rider 4:
>   silence is the whole own collection, narrowed through the edge). **The source must be a
>   do-ui piece** (DQ-62, DQ-58(b), DQ-24 stand): a component realizing a do-data
>   requirement — a form that stores something — is refused by name (the unchecked
>   acceptance of the settings form there was the bug DQ-70 reported, not a widening to
>   keep; a generator reads the saved record's field, which is the input's *starting*
>   source, not the form). A source that declares its own typed inputs must hold one of the
>   same type as the input it fills (#25's picker: one value of `Resource.division`, filling
>   the feed's `division`).

## Edit inside T15 — the wire arm

Append to the **wire** bullet:

> The wire's input end must be a do-ui piece (DQ-70, 2026-09-04): a component realizing a
> do-data requirement is refused here by name, before anything lands. The grouping step's
> connection choice keeps its do-ui recognition rule and **is not where a setting is
> attached** (ruling point 3): a saved value a display should start from is the read
> input's `startsFrom`, declared at the read question or through the revisit door; the
> settings form is a plain group. DQ-32's "where a setting drives a read the existing edge
> covers it" is restated — the starting source covers it; the edge is the live half only.
> DQ-20(b)'s "app-level wiring" disposition is superseded for settings.

## Edit inside T12 — a component's own inputs

Add a bullet:

> - **inputs** (DQ-69 + DQ-70): a component may declare its own typed inputs here, with its
>   realization — `inputs: [{ name, type, startsFrom? }]`, the same three types and the same
>   starting-source checks as a read's, on any realization but composed content. A
>   **control's own input** may take the same saved field as its starting value (#25's
>   division picker: one value of `Resource.division`, starting from
>   `Settings.defaultDivision` — so setting → picker's start → feed's live value is what
>   "opens on my default division, switchable" literally says); a display's parameter (a
>   profile picture's `size`, a fixed list). A name may not collide with an input of a read
>   the component binds — the parameter edge resolves names across both. No later door
>   edits a component's inputs (an honest limit: a control modeled before its singleton
>   cannot take the saved field later).

## Edit inside T20 — a view's inputs

Add one sentence to the **split** arm: a view entry may carry `inputs: [{ name, type,
startsFrom? }]` — a view's own typed inputs, same checks — no example declares one yet.

## Consequential edits elsewhere in the flow doc

- **DQ-23's line** ("input = a record type") is *widened*: a record is one case of a typed
  input. **DQ-28 / DQ-68 one-slot-one-meaning** holds, satisfied by two slots (`startsFrom`,
  `parameterizes`). **DQ-32** restated (starting source, not the edge). **DQ-62, DQ-58(b),
  DQ-24** hold (the live source is do-ui). **DQ-20(b)** superseded for settings.
  **DQ-21/DQ-26** redrawn at the row. **DQ-31** holds, gains a server-side twin. **DQ-33**
  untouched (a component's own-data derivation is still rendering).
- **T14 / emission / the tombstone gate:** "the returned type" reads every returned type of
  a multi-type return; the facet's type does not count.
- **Vocabulary sweep:** `input` → `inputs[]` on reads (schema, T13, T16, the revisit-read
  bullet, the #6/#9 fixtures' `place`/`media` inputs); `parameterizes` may be
  `{ target, input }`; the "search input narrowing a self read" case keeps the bare edge.
- **The two-layers section:** nothing — no worklist rule or invariant changed.

## `schema/v0.md` deltas — what the typed-inputs ruling adds (draft, 2026-09-04)

To be applied with the reads refactor's own schema propagation (`reads[]`, `readIds`,
`inputFollows`); these are this ruling's additions only.

1. **`reads[].returns`** widens: `{ dataTypeId, list }` **or** `{ dataTypeIds: [...], list: true }`
   — a multi-type return: ≥2 distinct modeled types, always a list, interleaved where the
   records are gathered. A component serving it is a plain `list`; `bindings.union` stays
   the client-side union over the reader's own collections (DQ-31, restated: its twin).
2. **`reads[].inputs?`, `components[].inputs?`, `views[].inputs?`** — the typed inputs
   (replaces `reads[].input`):
   ```jsonc
   "inputs"?: [{
     "name": string,                                   // unique on the node
     "type": { "dataTypeId": string }                  // a record of that type (DQ-23's input)
           | { "field": { "dataTypeId": string, "field": string } }   // ONE VALUE of a fixed-value field:
                                                       // enum | reference | list-of-reference (never text)
           | { "enum": [string, ...] },                // a fixed list declared in place (non-empty, distinct)
     "startsFrom"?: { "dataTypeId": string, "field": string }   // a field of a SINGLETON type (the reader's
                                                                // own saved record) whose kind and value set
                                                                // fit the input's type
                  | { "constant": string }             // a legal value of a closed-list input; never a record
   }]
   ```
   **Rules:** `type.field` names an enum, reference or list-of-reference field; an enum
   starting source's values must all be legal values of the input; a reference (or list)
   starts a same-kind input at the same target, or a record input at that target (single
   reference only); a constant must be one of the input's legal values. A component's own
   input may not share a name with an input of a read it binds. `inputFollows.input?` and
   `set.of:"input"`'s `input?` name the record-typed input they are relative to (required
   when several are declared).
3. **`components[].parameterizes`** widens: `string | { target: string, input: string }`.
   The object form is the **live source** of a typed input — this do-ui component's value
   fills the named input of the target read component (its own, or a bound read's) — and is
   REQUIRED whenever the target declares any input. The bare string is unchanged: a view id
   (drill-down) or a read component id where the target declares no input (a search over a
   plain self read). **Validator rule:** the source component binds a `do-ui` requirement
   and no `do-data` one — a form that stores something is never a live source (DQ-70); a
   source with its own typed inputs holds one of the same type as the input it fills.
4. **`reads[].rowFacet?`** — `{ "dataTypeId": string, "count"?: true, "authors"?: true }`:
   over the records of `dataTypeId` that point at each returned row (a reference or
   list-of-reference field of that type targeting **every** returned type), the row also
   carries their count and/or their authors; at least one of the two; a collect's slot
   (never on `derived: true`). The collect-vs-derive line, redrawn at the row.
5. **`reads[].orderBy?`** — `{ "field": string, "direction": "asc" | "desc" }`: the field
   exists on every returned type; never on a derived read. Ordering is a declared fact;
   "newest first" needs an author-stated time field (#25's `createdAt`).
6. **The revisit-read door's scope (the validator-facing note, extended):** a session may
   change an existing read post-authoring in exactly four set-when-absent ways — add an
   input (with its starting source), set a starting source on an input that has none, set an
   absent `inputFollows`, replace `description`. `scope`, `returns`, `rowFacet`, `orderBy`,
   the edges and the node's existence are not editable post-authoring.
