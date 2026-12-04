import { article } from "../engine/names";
import { checkAnswer } from "../engine/answer-checks";
import { idMaker, takenIdProblems } from "../engine/ids";
import type { Card } from "./cards";
import { typeNameInUse } from "./data-cards";
import { createdField, type Template, type WorkingAppSpec } from "./support";

// No drawing (`notes/build-log.md` entry 3): pre-filled text to confirm or edit (§ 1
// item 15), beside Data, where the new type lands. The first card holds the two things the
// app will now do, worded from the type's name (the flow's attributive pattern); the second
// the names of the new type, its two fields and the two components.
const T18_TITLE = "Reviewing changed records";

function wordsCard(typeName: string): Card {
  return {
    step: "two-requirements",
    title: T18_TITLE,
    counter: "What the app does",
    prompt: "The app sets aside each change the source makes to a record the person has edited. It does two new things for this; keep or edit their words.",
    controls: [
      {
        kind: "box",
        key: "inbox",
        label: "Something the app shows",
        prefill: `see the source changes waiting on ${typeName} records you’ve edited`,
      },
      {
        kind: "box",
        key: "resolver",
        label: "Something the person does",
        prefill: `resolve a proposed update to ${article(typeName)} ${typeName} record: keep your value or take the source’s, field by field`,
      },
    ],
    button: "Next",
    place: { beside: "data" },
  };
}

function namesCard(doc: WorkingAppSpec, typeName: string): Card {
  return {
    step: "names",
    title: T18_TITLE,
    counter: "Names",
    prompt: "A new data type holds each waiting change. Keep or edit the names.",
    controls: [
      { kind: "line", key: "typeName", label: "The data type of waiting changes", required: true, prefill: `${typeName} update`, refuse: typeNameInUse(doc) },
      { kind: "line", key: "referenceFieldName", label: "Its field pointing to the edited record", required: true, prefill: "record" },
      { kind: "line", key: "snapshotFieldName", label: "Its field holding the source’s values", required: true, prefill: "incoming" },
      { kind: "line", key: "inboxComponentName", label: "The list of waiting changes", required: true, prefill: "Waiting changes" },
      { kind: "line", key: "resolverComponentName", label: "The screen that reviews one", required: true, prefill: "Review a change" },
    ],
    button: "Next",
    place: { beside: "data" },
  };
}

/**
 * The four ids are of the items the answer creates, each optional: without one the engine
 * makes it (`schema/v0.md` § Validity, *Ids*).
 */
export interface T18Answer {
  /** The proposed-update type — confirmed/named by the user (or framework-derived, the #2 id precedent). */
  typeId?: string;
  typeName: string;
  /** Field names on the proposed-update type (fixture #18: `event` + `incoming`). */
  referenceFieldName: string;
  snapshotFieldName: string;
  /**
   * The two requirements are T18-derived, user-confirmed (finding 18 ruling, 2026-07-30):
   * a product run's user declares the review intent by picking ask-user from T17's closed
   * menu, so nothing upstream authors them. Descriptions arrive pre-filled from the
   * attributive type-name templates ("see the source changes waiting on [type] records
   * you've edited" / "resolve a proposed update to a [type] record: keep your value or
   * take the source's, field by field"), edited or accepted by the user.
   */
  inboxRequirementId?: string;
  inboxRequirementDescription: string;
  inboxComponentId?: string;
  inboxComponentName: string;
  resolverRequirementId?: string;
  resolverRequirementDescription: string;
  resolverComponentId?: string;
  resolverComponentName: string;
}

/** The keys of a T18 answer that hold the id of an item it creates. */
const T18_IDS = [
  "typeId",
  "inboxRequirementId",
  "inboxComponentId",
  "resolverRequirementId",
  "resolverComponentId",
] as const;

/**
 * T18 — Conflict-review flow: set up the proposed-update inbox + per-field resolver.
 *
 * Models the machine-proposes / user-reviews loop as data + UI + action — never the
 * field-diff computation (implementation, meta-pattern). Derives three things: (1) a
 * proposed-update data type — ordinary owned single-writer collection (the #8 settings
 * precedent) with a `reference` to the edited target + a `record-snapshot` of the incoming
 * differing values; (2) an inbox read component (a list over pending proposals); (3) the
 * resolver component, realized at T12 as a reconcile-`form`. The requirements the two
 * components bind are T18-derived and user-confirmed (finding 18 ruling, 2026-07-30).
 */
export const t18: Template<T18Answer> = {
  id: "T18",
  title: "Conflict-review flow: proposed-update inbox + per-field resolver",
  grounding: "authored-ahead — decisions.md 2026-06-28 / DQ-43; trigger live since DQ-42 (same day)",
  trigger: (doc) =>
    (doc.dataTypes ?? [])
      .filter(
        (t) =>
          t.origin?.onConflict === "ask-user" &&
          // Not yet set up: no type carries a record-snapshot of this one.
          !(doc.dataTypes ?? []).some((pt) =>
            pt.fields.some((f) => f.type === "record-snapshot" && f.snapshotOf === t.id),
          ),
      )
      .map((t) => ({ target: t.id })),
  prompt:
    "When the source proposes a change to a record you've edited, the app will set it aside for your review. Let's name the record that holds a pending proposed update. Your app will also do two new things — keep or edit the wording: \"see the source changes waiting on [type] records you've edited\" and \"resolve a proposed update to a [type] record: keep your value or take the source's, field by field\".",
  responseMode: ["closed-choice", "free-text"],
  run: ({ doc, target }, sofar) => {
    const typeName = (doc.dataTypes ?? []).find((t) => t.id === target)?.name ?? "";
    const [words, names] = sofar;
    if (words === undefined) return { card: wordsCard(typeName) };
    if (names === undefined) return { card: namesCard(doc, typeName) };
    const text = (v: unknown): string => String(v ?? "").trim();
    return {
      done: {
        typeName: text(names.typeName),
        referenceFieldName: text(names.referenceFieldName),
        snapshotFieldName: text(names.snapshotFieldName),
        inboxRequirementDescription: text(words.inbox),
        inboxComponentName: text(names.inboxComponentName),
        resolverRequirementDescription: text(words.resolver),
        resolverComponentName: text(names.resolverComponentName),
      },
    };
  },
  checks: (doc, session, answer) => [
    ...checkAnswer(answer, (a) => {
      a.id("typeId", true);
      a.name("typeName");
      a.name("referenceFieldName");
      a.name("snapshotFieldName");
      a.id("inboxRequirementId", true);
      a.text("inboxRequirementDescription");
      a.id("inboxComponentId", true);
      a.name("inboxComponentName");
      a.id("resolverRequirementId", true);
      a.text("resolverRequirementDescription");
      a.id("resolverComponentId", true);
      a.name("resolverComponentName");
    }),
    ...T18_IDS.flatMap((key) => takenIdProblems({ doc, session }, answer, [key])),
  ],
  mutate: (doc, session, a, target) => {
    if (target === undefined) return;
    const make = idMaker({ doc, session }, T18_IDS.map((key) => a[key]));
    const typeId = make("dataType", a.typeId);
    const inboxRequirementId = make("requirement", a.inboxRequirementId);
    const resolverRequirementId = make("requirement", a.resolverRequirementId);
    const inboxComponentId = make("component", a.inboxComponentId);
    const resolverComponentId = make("component", a.resolverComponentId);
    doc.dataTypes = doc.dataTypes ?? [];
    doc.dataTypes.push({
      id: typeId,
      name: a.typeName,
      cardinality: "collection",
      source: "new",
      fields: [
        createdField(),
        { name: a.referenceFieldName, type: "reference", refTarget: target, required: true },
        { name: a.snapshotFieldName, type: "record-snapshot", snapshotOf: target, required: true },
      ],
    });
    // Provenance: the ask-user choice at T17 is the intent declaration, so the derived
    // requirements hang off the answers behind the re-syncing type (finding 18 ruling).
    const answerIds = [
      ...new Set(
        doc.requirements.filter((r) => r.dataTypeIds?.includes(target)).flatMap((r) => r.answerIds),
      ),
    ];
    doc.requirements.push(
      {
        id: inboxRequirementId,
        type: "read",
        answerIds,
        description: a.inboxRequirementDescription,
        dataTypeIds: [typeId],
      },
      {
        id: resolverRequirementId,
        type: "do-data",
        answerIds,
        description: a.resolverRequirementDescription,
        dataTypeIds: [typeId],
      },
    );
    doc.components.push(
      {
        id: inboxComponentId,
        name: a.inboxComponentName,
        bindings: { requirementIds: [inboxRequirementId], dataTypeIds: [typeId] },
      },
      {
        id: resolverComponentId,
        name: a.resolverComponentName,
        bindings: { requirementIds: [resolverRequirementId], dataTypeIds: [typeId] },
      },
    );
  },
  queues: () => ["T12"],
  mayQueue: ["T12", "T11"],
  notes: [
    "The proposed-update collection persists between the re-pull that found the conflicts and each resolution (many at once, resolved one at a time). No origin on it — the runtime's create-on-conflict / clear-on-resolve is implementation.",
    "An inbox→resolver drill-down re-uses the parameterizes edge (T11, view-target species); folding the resolver inline is an acceptable alternative.",
    "Scope: declares the record + screen + choice only — not how differing fields were detected, how chosen values apply to the target, or how the proposal clears on submit. The incoming values are a stored snapshot, never a live re-fetch.",
    "The proposed-update type is created whole — its cardinality is the DQ-43 ruling's, not re-elicited through T7; its reads are plain self reads (no reads[] node); the fixture (#18) confirms the shape.",
    "The derived requirements hang off the answers behind the re-syncing type (the ask-user choice at T17 is the intent declaration) and carry dataTypeIds of the proposed-update type — the finding-9 requirement-level edge (finding 18 ruling, 2026-07-30).",
  ],
};
