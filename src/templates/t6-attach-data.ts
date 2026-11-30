import { checkAnswer } from "../engine/answer-checks";
import { newId, takenIdProblems } from "../engine/ids";
import { findDuplicateNsidAdoption } from "../engine/name-collision";
import { Refusal } from "../engine/problems";
import type { Card, CardValue, ChoiceOption, ChoiceSection } from "./cards";
import { adoptRun } from "./t6-adopt-cards";
import {
  boundRequirementIds,
  offeredValueProblems,
  repointComponents,
  type Choice,
  type PublishedDefinition,
  type Template,
  type WorkingAppSpec,
  type WorkingDataType,
} from "./support";

export type T6Answer = (
  | { choice: "existing"; dataTypeId: string }
  | { choice: "new" }
  /** `typeId` is the new data type's id; without one the engine makes it (`schema/v0.md` § Validity, *Ids*). */
  /**
   * `published`, given by the card path, is the definition as the search fetched it: kept in
   * the session for T12's field pick, never in the document.
   */
  | { choice: "already-on-network"; typeId?: string; name: string; nsid: string; published?: PublishedDefinition }
  /** The attach loop's decline (DQ-64, decisions.md 2026-08-20): "nothing else" ends it. */
  | { choice: "nothing-else" }
) & {
  /**
   * Whose-records follow-up (TRIAL, reads refactor — re-shapes finding 13's read-serving
   * follow-up) — asked for EVERY read, ONCE, on the answer that concludes the attach loop
   * (the `nothing-else` decline): whose records does this show? `self` — just this user's
   * own repo (the unmarked default; nothing is written, the plain read stays as light as
   * before) · `set` — a listable set of people (→ T13, the three-form set question) ·
   * `network` — everyone, repos that cannot be enumerated (→ T16, who answers it) ·
   * `derived` — worked out from other data (→ T16, the derivation declaration).
   * Absent for do-data; a skip (`Engine.skip`) defers it with the type question.
   */
  readFrom?: "self" | "set" | "network" | "derived";
};

/**
 * The choices offered: the data types not yet attached to the requirement, enumerated,
 * plus the fixed routes; a re-offer (the requirement already has an attachment) leads with
 * the decline. A type already attached is not offered (roadmap C4, the second path step,
 * card 5). Skip for now is not a choice (`notes/wizard-flow.md`, "Skip for now",
 * 2026-11-28): it is the engine's one skip step, after which T6 names T15 to follow.
 */
function t6Choices(doc: WorkingAppSpec, target?: string): Choice[] {
  const req = doc.requirements.find((r) => r.id === target);
  const attachedIds = new Set(req?.dataTypeIds ?? []);
  return [
    ...(attachedIds.size > 0 ? [{ value: { choice: "nothing-else" }, label: "nothing else" }] : []),
    ...(doc.dataTypes ?? [])
      .filter((t) => !attachedIds.has(t.id))
      .map((t) => ({ value: { choice: "existing", dataTypeId: t.id }, label: t.name })),
    { value: { choice: "new" }, label: "new" },
    { value: { choice: "already-on-network" }, label: "already out on the network" },
  ];
}

// The card of scenario K (`mockups/ui-09-question-cards.html`; `builder/ui-spec.md` § 1
// item 15, "Attaching saved information", ruled as drawn 2026-11-28), beside the
// requirement, and the whose-records card of scenario A's first step after "Nothing else"
// for a read. "Something already out on the network" opens scenario C's two cards beside
// Data (`./t6-adopt-cards.ts`): the search, then the preview with "Adopt this type".
const T6_TITLE = "Attaching saved information";

/** A data type's second line on the card: its kind and field count, or its published name. */
function typeLine(t: WorkingDataType): string {
  if (t.source === "existing-lexicon" && t.lexicon?.nsid !== undefined) return `${t.lexicon.nsid} · published`;
  const n = t.fields.length;
  return `record · ${n} ${n === 1 ? "field" : "fields"}`;
}

/** Names joined as a sentence lists them: “A”, “A and B”, “A, B and C”. */
function listed(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]!}`;
}

function t6AttachCard(doc: WorkingAppSpec, requirementId: string): Card {
  const req = doc.requirements.find((r) => r.id === requirementId);
  const words = req?.description ?? "";
  const attachedIds = new Set(req?.dataTypeIds ?? []);
  const types = doc.dataTypes ?? [];
  const reoffer = attachedIds.size > 0;
  const sections: ChoiceSection[] = [];
  if (reoffer) {
    const names = types.filter((t) => attachedIds.has(t.id)).map((t) => t.name);
    sections.push({
      options: [{ label: "Nothing else", secondLine: `just ${listed(names)}`, value: { choice: "nothing-else" }, wayOut: true }],
    });
  }
  if (types.length > 0) {
    sections.push({
      header: "Already in this app",
      options: types.map((t): ChoiceOption =>
        attachedIds.has(t.id)
          ? { label: t.name, secondLine: "already attached", value: null, disabled: true }
          : { label: t.name, secondLine: typeLine(t), value: { choice: "existing", dataTypeId: t.id } },
      ),
    });
  }
  const something: ChoiceOption[] = [
    { label: "Something new", secondLine: "you describe it, field by field", value: { choice: "new" } },
    { label: "Something already out on the network", secondLine: "find a published kind and use it", value: { choice: "already-on-network" } },
  ];
  sections.push(sections.length > 0 ? { header: "Or", options: something } : { options: something });
  return {
    step: reoffer ? "attach-another" : "attach",
    title: T6_TITLE,
    counter: "Saved information",
    prompt: reoffer
      ? `Does “${words}” involve any other saved information?`
      : `What saved information does “${words}” involve?`,
    explanation: reoffer
      ? "Some requirements use more than one kind, such as a list that shows items and the shops they come from. Most use one."
      : "Pick the kind of saved records this uses. An app can make a new kind, or use one someone has already published, so it reads and writes the same records as their app.",
    controls: [{ kind: "choice", key: "pick", sections }],
    button: "Next",
    place: { beside: "requirements", item: requirementId },
  };
}

function t6WhoseCard(doc: WorkingAppSpec, requirementId: string): Card {
  const words = doc.requirements.find((r) => r.id === requirementId)?.description ?? "";
  const option = (label: string, value: CardValue, secondLine?: string): ChoiceOption => ({
    label,
    value,
    ...(secondLine !== undefined ? { secondLine } : {}),
  });
  return {
    step: "whose-records",
    title: T6_TITLE,
    counter: "Whose records",
    prompt: `Whose records does “${words}” show?`,
    explanation: "Your own records are the usual case and need no setup. Anything else is a read the app has to declare.",
    controls: [
      {
        kind: "choice",
        key: "from",
        sections: [
          {
            options: [
              option("Just this person’s own", "self"),
              option("A set of people you can list", "set", "you name them, or the app keeps the list"),
              option("Everyone on the network", "network", "the app collects them"),
              option("Something worked out from other data", "derived"),
            ],
          },
        ],
      },
    ],
    button: "Next",
    place: { beside: "requirements", item: requirementId },
  };
}

/**
 * T6 — Attach a data type to a data-bound requirement (`do-data` or `read`).
 *
 * The attachment is the requirement's OWN document edge (finding 9 resolved, decisions.md
 * 2026-07-22): T6 writes `requirements[].dataTypeIds` directly — restoring the inherited
 * wizard's primary edge — and T15 copies the edges onto the formed component's bindings.
 *
 * The attach loop (DQ-64, decisions.md 2026-08-20): after every attaching arm T6 re-offers
 * on the same requirement ("does this involve another thing?"), so one requirement may
 * accumulate several data types (#8's fan-out and union read). The re-offer is the
 * engine's T6→T6 self-route (the T9-loop pattern — the trigger covers only the empty
 * state); a leading `nothing-else` decline ends the loop, ledger-only. Every data-bound
 * requirement pays the one extra beat — the accepted cost. Reads then get the
 * whose-records follow-up on the decline (finding 13 re-shaped by the reads refactor):
 * `self` proceeds unmarked, `set` routes T13, `network`/`derived` route T16; a declared
 * read keeps its dataTypeIds edge and T13/T16 add readIds (the #6/#9 shape, renamed).
 */
export const t6: Template<T6Answer> = {
  id: "T6",
  title: "Attach a data type to a data-bound requirement",
  grounding: "extrapolated; generalized 2026-05-31; already-on-network branch DQ-48 (2026-07-03); attach loop DQ-64 (2026-08-20)",
  trigger: (doc, session) => {
    // A requirement with no data is asked, formed into a component or not; the ledger keeps it
    // from being asked twice, and a deletion of its only data type forgets the question, so it
    // comes back (`builder/ui-spec.md` § 3 item 3, *Deletion*; experiment-log entries 36 and 37),
    // whatever its component binds by then. A formed requirement's is asked in the chain of its
    // first answer.
    const folded = boundRequirementIds(doc);
    return doc.requirements
      .filter(
        (r) =>
          (r.type === "do-data" || r.type === "read") &&
          (r.dataTypeIds === undefined || r.dataTypeIds.length === 0) &&
          (r.readIds === undefined || r.readIds.length === 0) &&
          session.draftDataType?.forRequirementId !== r.id &&
          r.realization !== "implicit",
      )
      .map((r) => (folded.has(r.id) && r.answerIds[0] !== undefined ? { target: r.id, chain: r.answerIds[0] } : { target: r.id }));
  },
  prompt:
    "What thing in the app does this involve? An existing one, or something new? On a re-offer: does this involve another thing? — then, for a read, at the loop's end: whose records does this show — just this user's own, a set of people you can list, everyone on the network, or something worked out from other data?",
  responseMode: "closed-choice",
  run: ({ doc, target }, sofar) => {
    const requirementId = target ?? "";
    const pick = sofar[0]?.pick as T6Answer | undefined;
    if (pick === undefined) return { card: t6AttachCard(doc, requirementId) };
    if (pick.choice === "already-on-network") return adoptRun(doc, T6_TITLE, sofar.slice(1));
    if (pick.choice !== "nothing-else") return { done: pick };
    // The whose-records part: asked of a read only, on the answer that ends the attach loop.
    if (doc.requirements.find((r) => r.id === requirementId)?.type !== "read") return { done: pick };
    const from = sofar[1]?.from;
    if (from === undefined) return { card: t6WhoseCard(doc, requirementId) };
    return { done: { choice: "nothing-else", readFrom: from as NonNullable<T6Answer["readFrom"]> } };
  },
  options: {
    kind: "computed",
    describe:
      "existing data types in this spec, enumerated, plus the fixed routes; a re-offer (the requirement already has an attachment) leads with the decline",
    choices: (doc, _session, target) => t6Choices(doc, target),
  },
  // `readFrom` is offered nowhere in the choices, so its value is not checked; `choice` is
  // read to know which other keys its arm needs.
  checks: (doc, session, answer, target) => [
    ...checkAnswer(answer, (a) => {
      if (a.value("choice") === "already-on-network") {
        a.id("typeId", true);
        a.name("name");
        a.id("nsid");
      }
    }),
    ...((answer as { choice?: unknown } | null)?.choice === "already-on-network"
      ? takenIdProblems({ doc, session }, answer, ["typeId"])
      : []),
    ...offeredValueProblems(answer, t6Choices(doc, target)),
  ],
  mutate: (doc, session, a, target) => {
    if (target === undefined) return;
    const req = doc.requirements.find((r) => r.id === target);
    switch (a.choice) {
      case "existing":
        if (req) req.dataTypeIds = [...(req.dataTypeIds ?? []), a.dataTypeId];
        repointComponents(doc, target, a.dataTypeId);
        break;
      case "new":
        session.draftDataType = { forRequirementId: target };
        break;
      case "already-on-network": {
        // The #5 situation: capture the published lexicon's NSID; the data-modeling
        // sub-flow (T7/T8/T9) does NOT run — the field projection accretes at T12 (DQ-19),
        // cardinality is snapshotted there too from the consulted lexicon, never asked
        // (finding 15 resolved, decisions.md 2026-07-27), and where the records come
        // from rides the READ's own declaration at the loop's end (the whose-records
        // follow-up — no per-type topology exists anymore). Until T12, cardinality is
        // unset on the working type — the same kind of hole its fields[] carries.
        // Adopting the same published lexicon twice is refused, the sentence naming the
        // type that has it (`schema/v0.md` § Validity, "The name rule"; the flow's
        // "Proposed name" bullet gives the sentence).
        const typeId = a.typeId ?? newId({ doc, session }, "dataType");
        const has = findDuplicateNsidAdoption(a.nsid, typeId, doc.dataTypes ?? []);
        if (has !== undefined) {
          throw new Refusal([
            {
              where: "answer",
              path: ["nsid"],
              sentence: `This app already uses that data type, as “${has.name}”.`,
            },
          ]);
        }
        doc.dataTypes = doc.dataTypes ?? [];
        doc.dataTypes.push({
          id: typeId,
          name: a.name,
          source: "existing-lexicon",
          lexicon: { nsid: a.nsid },
          fields: [],
        });
        if (req) req.dataTypeIds = [...(req.dataTypeIds ?? []), typeId];
        repointComponents(doc, target, typeId);
        if (a.published !== undefined) session.publishedTypes.set(typeId, a.published);
        break;
      }
      case "nothing-else":
        // The decline: ledger-only (like DQ-61's exit) — the loop simply stops re-queueing.
        // A read worked out from other data is remembered, so T16's cards ask for the derivation.
        if (a.readFrom === "derived") session.derivedReads.add(target);
        break;
    }
  },
  // A repeat `new` on the same requirement re-runs the modeling sub-flow: T7/T8's ledger
  // keys are per-requirement (finding 20), so the first type's answers would block the
  // second draft's questions forever. The DQ-53 reopens mechanism un-ledgers them — the
  // attach loop's multi-new case is DQ-64's headline (#8's r3 creating five types); the
  // gap and mechanism are DQ-65's record.
  reopens: (_doc, _session, a, target) =>
    a.choice === "new" && target !== undefined
      ? [{ templateId: "T7" as const, target }, { templateId: "T8" as const, target }]
      : [],
  queues: (_doc, _session, a) => {
    // Attaching arms re-queue the loop (the T6→T6 self-route); the decline releases
    // formation — and, for a read, routes the read's declaration per the whose-records
    // follow-up (reads refactor): a set → T13, network/derived → T16, self → nothing.
    switch (a.choice) {
      case "new":
        return ["T7" as const, "T6" as const];
      case "already-on-network":
        return ["T6" as const];
      case "existing":
        return ["T6" as const];
      case "nothing-else":
        if (a.readFrom === "set") return ["T15" as const, "T13" as const];
        if (a.readFrom === "network" || a.readFrom === "derived") return ["T15" as const, "T16" as const];
        return ["T15" as const];
    }
  },
  // A skip writes nothing and releases formation, as the decline does (`notes/wizard-flow.md` T6).
  afterSkip: ["T15"],
  mayQueue: ["T6", "T7", "T13", "T15", "T16"],
  notes: [
    "Attach loop (DQ-64, 2026-08-20): every attaching arm re-queues T6 on the same requirement via the engine's self-route; the pending re-offer rides out a `new` arm's modeling sub-flow (invariant 5 defers it) and fires when the family drains. `nothing else` is offered only once something is attached.",
    "Whose-records follow-up (TRIAL, reads refactor — re-shapes finding 13's serving follow-up): asked once per read, on the decline — self is the unmarked default (no reads node, no further question); a set routes T13 (the three-form set question); network/derived route T16 (who answers it / the derivation).",
    "Silence has a defined meaning (trial-review rider 4, 2026-09-03): a read with NO reads[] entry shows the WHOLE collection of the signed-in user's own records of the type, answered by the client. A drill-down or search selection narrows it through the component's `parameterizes` edge (DQ-24), never through an entry; an entry appears the moment a read declares anything beyond that — beyond-self repos, a typed input, a scope. A filter by a field value is a typed input of the read (DQ-69 + DQ-70, 2026-09-04: `inputs[]`, one value of a fixed-value field, with a starting source and/or a live source).",
    "An external publisher's own aggregation (#5's Bluesky feed) answers `network` now — T16 records the EXTERNAL contract (the spec names the service and call; nothing is authored). The old read-appview topology is gone.",
    "A deleted data type's question comes back (`builder/ui-spec.md` § 3 item 3, *Deletion*; experiment-log entries 36 and 37): every requirement the deletion leaves with no data is asked again, whatever its component binds by then, in its first answer's chain; each attaching answer re-points that component (the gone id replaced, its realization cleared so T12 asks again; `repointComponents`).",
    "already-on-network creates the type with empty fields[] and no cardinality; the declared projection accretes at T12 (DQ-19), which also snapshots cardinality from the consulted lexicon (finding 15, 2026-07-27). No type-level question queues at attach anymore — the read's declaration lands at the loop's end.",
  ],
};
