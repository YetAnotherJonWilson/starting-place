# Driving a new app (the headless driver)

The working notes for C4 step 4. Goal: take an app that has **never been run** — no
fixture, no committed AppSpec — from intent to an emitted document through the real
engine, with any wall reported as a structured outcome. This is the instrument for the
app-list field-testing phase (roadmap B in the design repo): the engine leads with its
questions, the driver answers with the app's intent, and what the flow cannot express
becomes evidence instead of improvisation.

Where replay authoring (`replay-authoring.md`) checks the engine against a known
destination, driving has no destination: **the engine is the interviewer**. Do not
plan the session's question order — read each question as it comes and answer it from
the app's agreed intent. The co-spec discipline carries over: the app's intent is
agreed with the user *before* the session; the driver expresses that intent, it does
not invent product decisions mid-session.

## The two ways to drive

- **In-process** (`src/driver/driver.ts`): `DriverSession.start()` →
  `question()` / `answer()` / `event()` → `finish()`. What the tests and any scripted
  session use.
- **The CLI** (`src/driver/cli.ts`, run as `npm run wizard -- …`): the same session
  file-backed, one invocation per step — for an agent or a person driving across
  processes. One session = one JSON file; every command rewrites it.

```
npm run wizard -- start    session.json          # fresh session; prints T0
npm run wizard -- question session.json          # the question on the floor
npm run wizard -- answer   session.json '{"fit":"core"}'
npm run wizard -- event    session.json '{"event":"new-line-of-thought"}'
npm run wizard -- status   session.json          # status, doc counts, floor, pending queue
npm run wizard -- wall     session.json "what the app needs that the flow cannot express"
npm run wizard -- abandon  session.json "why the builder walked away"
npm run wizard -- finish   session.json [authorDid]   # writes session.appspec.json
```

Every command prints one JSON object. While the session is active the result carries
the question now on the floor (`title`, `prompt`, `responseMode`, `choices`, plus a
`guidance` hint, `groups` — labeled headers over part of `choices`, a sort never a filter
(T16's scope entries) — and a `proposal` — the wizard-led default as data — where the template
has them; T10's prompt names the pages its proposal links and says when it is a
re-offer) or
`quiescent: true` with `readyToFinish`/`holes`. A hole is something the document still
lacks before the engine will write the finished AppSpec; `holes` is a list of records of the
same form as a refusal's `problems` (below): `where` `"document"`, the `path` to the item or
slot, as in `["dataTypes", 0, "cardinality"]`, and the `sentence` saying what is missing
(`schema/v0.md` § Validity, "The finished AppSpec", in appspec-design, lists the fifteen).

A question has one `title`: the card's title where its template carries finished words
(T0, T1 and T2 so far; the words are `notes/wizard-flow.md`'s in appspec-design), the
template's own title otherwise.

A question's `choices` are one list. Each choice is an object:

- `label`: the choice's words;
- `secondLine`: a second line under the label, when the choice has one;
- `value`: the piece of the answer the choice settles, as an object of the answer's own
  keys: `{ "fit": "core" }`, `{ "fieldType": "reference", "refTarget": "dt1" }`.

Build an answer by taking the picked choice's `value` and adding what the person typed:
at T1, `{ "archetype": "do-led" }` and `"name": "Reading Log"` make
`{ "archetype": "do-led", "name": "Reading Log" }`. A choice with no `value` is one whose
piece of the answer is not settled yet (T3, T8, T9-enum, T10, T11, T13, T15 and T16 for
now); its label is a draft phrase, and the answer is written from the answer shapes. A
`groups` header names its choices by their `label`.

A question whose template carries finished words has more, each present only when the
template gives it:

- `prompt`: the question itself, in its finished words.
- `explanation`: the text shown under the question.
- `partLabels`: a label for each part of an answer that has more than one part, keyed by
  the answer's key (T1: `name`, `description`, `archetype`).
- `buttonLabel`: the label of the card's button, when it is not Next.
- `exitLabel`: the label of an exit the question offers apart from `choices` (T2's
  re-offer; the exit's answer is still `{"done":true}`).

T2's words differ by how it came to be asked (its first asking, a re-offer, a new line of
thought) and its question by the kind of app. A **rejected** answer or event comes
back `accepted: false` with `problems`, a list of records. Each record has `where`
(`"answer"` or `"document"`: which of the two it is about; the browser session alone also
gives `"engine"`, the engine itself failed, which the engine and the driver never do), `path` (the keys and positions
from the top of that, as a list; empty when the record is about the whole) and `sentence`
(one sentence for a person). The session's transcript keeps the same `problems` on the
refusal's entry (`rejected` for an answer, `event-rejected` for an event). An answer is
refused in two places: by its question, before anything is written, and by the check of
the whole document, which the engine runs after every answer (`src/engine/validate.ts`, the
rules of `schema/v0.md` § Validity in appspec-design). The first kind's records have `where`
`"answer"` and a `path` into the answer, as in `["name"]`. Every question checks its
answer's values: a key the answer must have is there, a name is not empty once trimmed,
and an id names an item that exists. Where every choice of a question has a `value`, the
answer must hold one of them: each key of that value in the answer, with that content
(`{ "fit": "zzz" }` is refused at T0; at T19 asked about a component,
`{ "subject": "view", "action": "remove" }` is refused). Two exceptions: T0 takes `{}`,
and T9's loop end `{ "done": true }`, an exit and not a choice, passes. Two questions take
an answer with no key at all, T0 and T9-external-id, and check a key only when it is
present.
The second kind's records have `where`
`"document"` and a `path` into the document, as in `["dataTypes", 0, "origin", "kind"]`; an
answer that leaves the document wrong is refused even when its question took it. A question
can also refuse as it writes; that record has `where` `"answer"` and the path of the part of
the answer it is about, or an empty path when it is about the answer as a whole or about the
document's state. An event's refusal has `where` `"answer"` and the path of the event's key
it is about, as in `["dataTypeId"]`. The session is exactly as it
was — the driver snapshots before applying and restores on a refusal. Fix the payload and
continue, or declare a wall if no legal payload exists.

A refusal and a bug are two different things. Only a refusal (a `Refusal`, the engine's
error carrying records) comes back as `accepted: false`. Any other error thrown while an
answer or event is applied, a `TypeError` for one, is a bug in the engine or a template: the
session puts its document and bookkeeping back as they were before the call, writes nothing
to the transcript, and throws the error to you.

## Answering

Answer **payload shapes** are cataloged in `replay-authoring.md` § *Answer shapes* —
they are the same shapes; that file stays the single catalog. An answer may leave out the
id of any item it creates (an answer, requirement, data type, read, component or view, and
the group of a `combine-components` event): the engine makes it, the kind's letters and one
more than the highest number those letters carry in the session (`a1`, `r2`, `dt1`,
`read1`, `c3`, `v2`; `schema/v0.md` § Validity, *Ids*, in appspec-design). An id you supply,
of any spelling, is used, and is refused when it already appears in the session as an
item's id or a reference to one. An id that names an item that already exists is still
required. Three rules that matter more when there is no fixture:

- **Answer from the co-spec, not from convenience.** Every closed choice is a real
  product judgment (the user's side of the interface). If the co-spec does not settle
  a choice the question forces, that is a gap in the co-spec — stop and ask the user,
  not the dice.
- **Quiescence between rounds is normal, not the end.** After a round's
  "that's everything" exit the engine goes quiet; the next intent enters through
  `{"event":"new-line-of-thought"}`. The other events (`revisit-fields`,
  `revisit-read`, `combine-components`, `request-generation`) are the same
  out-of-loop doors replays use — fire one only when a real builder plausibly would
  (the DQ-63 honesty rule applies to driven sessions too).
- **The revisit-read door does four things** (DQ-60, widened by DQ-71 on 2026-09-03 and
  by the typed-inputs ruling on 2026-09-04): `{"event":"revisit-read","readId"}` re-fires
  the read question targeted at that read; its answer `{"arm":"fill", ...}` may ADD a
  typed caller input the read does not declare yet (`inputs`, each with its starting
  source), SET a starting source on a declared input that has none (`starts`), SET a
  follow the read does not yet have (`inputFollows` — the corpus follows the selected
  record's own links to others of its kind), and REWORD the read's `description`. Every
  one is set-when-absent — nothing declared is edited. It does not edit a scope, a
  returns, a facet or a sort, unbind, or retire a read — those are still open slivers, and
  a session that needs one is a wall, not a workaround.
- **A setting that a display opens on is the read input's STARTING source, not a wire.**
  Declare the read's input typed (one value of the field the setting holds) at the read
  question; once the Settings singleton exists, set `startsFrom` through the door. The
  settings form is a plain group at T15 — the engine refuses a form as a wire's input end
  (DQ-70). Only a control the reader operates (a picker, a search box — a do-ui piece) is
  a live source, and it names the input it fills. When a later requirement is
  served by an existing read whose meaning must grow (#24's supporters count crossing
  merges), the honest sequence is: bind the existing read at the new requirement's
  read question, then fire the revisit and revise it — one read, never a twin.
- **Finish deliberately.** When the app's whole intent is expressed and the engine is
  quiescent: `request-generation` (the T19 gate surfaces unbound requirements and
  unplaced components; answer its items), then `finish`. `finish` with questions
  pending is refused — it is not a way to bail out.

## What the driver may see (allowed, but logged)

The driver is not a blindfolded user — the CLI's raw-JSON interface already forces it to
read the answer-shape catalog — but a driven session is evidence for two different
questions: whether the flow's vocabulary can express the app (**expressiveness**), and
whether the questions as presented would get an ordinary builder there (**legibility**).
Consulting material a real user couldn't see is harmless to the first and contaminates
the second. So consultation is priced, not banned (ruled 2026-08-24, during #22 — the
first driven run; its run record carries the first log, written retroactively):

- **Free, unlogged:** this page and the answer-shape catalog (the driver's stand-in for
  the UI a real user would get), and the session file / transcript (the driver's own
  harness).
- **Allowed, but logged:** anything beyond that — a fixture consulted for precedent,
  engine or template source read to understand a question's semantics or trigger,
  design-repo notes beyond the app's co-spec. The run record lists each consultation:
  what was on the floor, what was read, and why the question's own presentation wasn't
  enough. Each entry is a **legibility finding** — a spot where a real builder would
  have stumbled — and reviewing the log is part of reviewing the run.

## Walls (the Red analog — the point of this instrument)

A session ends in exactly one of: **emitted**, **wall**, **abandoned**.

- `no-legal-answer` — a question is on the floor and none of its options can express
  what the app needs. Declare it with the need in prose (`wall` command); the
  outcome captures the question as presented.
- `no-question-applies` — the engine is quiescent, part of the intent is still
  unexpressed, and no user event opens a door to it. Declare it the same way.
- `incomplete-document` — the engine went quiescent but emission refuses; `finish`
  returns this wall with the engine-computed holes, the same records as the floor's
  `holes`. Not driver-declared.
- **abandoned** is not a wall: the builder walks away (e.g. the T0 fit framing was
  honest and the app is a poor fit) — a legitimate app-list finding.

The block-on-Red discipline is unchanged: a wall stops the run and goes to the design
repo's `notes/decisions-queue.md` with full context — the session file's `transcript`
(every question as presented, every answer, every rejection) is that context; quote
the wall's `need` or each hole's `path` and `sentence`, and the floor, verbatim. Never script around a wall, and
never re-answer the flow into a shape the co-spec did not agree to. The same rule as
replays: *a state no honest session reaches is a Red, not a driving puzzle.*

## Done

A driven app is done when its outcome is recorded: an emitted
`<session>.appspec.json` (plus, for a B-phase app, whatever ledger the phase keeps),
or a wall/abandon queued with its transcript. Update this file when driving
establishes a pattern this page does not cover.
