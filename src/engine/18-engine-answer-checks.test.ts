/**
 * Task 18's finish line. Each of the 26 questions checks its answer before it writes
 * (`builder/ui-spec.md` § 3 item 8, "Answer checks", in appspec-design): an answer with a
 * required key missing is refused with a record about the answer; the two questions with no
 * required key (T0 and T9-external-id) go on accepting `{}` and refuse a wrong value; the
 * field question (T9) refuses a name the wizard keeps for itself; and a correctly entered
 * answer at each question forms the expected document.
 *
 * Only the conditions that stay true of the tree are tested here. The conditions about the
 * task branch's own changes ("none edited") and the passing of the rest of the suite are the
 * reviewer's.
 *
 * How the tests reach a question. Three lists of answers below (`MAIN`, `NETWORK`, `RESYNC`)
 * are run through the real driver from a fresh session; between them every one of the 26
 * questions comes up. A step marked `tested` is where that question's tests stop: the session
 * is driven to just before it, and the test gives its own answer there.
 *
 * How "a required key missing" is read. Two answers are tried at each of the 24 questions:
 * `{}`, which lacks every key, and, where the answer has more than one key, a correct answer
 * with one key taken out that the question's answer type (`T1Answer` and so on, beside each
 * template) marks as required. Each must be refused.
 *
 * How "refused with a `where: "answer"` record" is read. The driver says `accepted: false`
 * and one of the records has `where: "answer"`. Two more things are held, so that a template
 * falling over on the missing key does not count as a check (a thrown JavaScript error also
 * reaches the driver as a record about the answer): the engine throws a `Refusal`, as
 * `Engine.answer` says it does, and no record's sentence is the message of a `TypeError`
 * that the template's own `mutate` throws when handed the same answer.
 *
 * How "forms the expected document" is read. The document before the answer, with the change
 * written out by hand in the step's `forms`, equals the document after it. Two questions
 * write nothing to the document (T3 and T7 keep their answer in the session); for those the
 * step's `keeps` also says what the saved session holds afterwards.
 */

import { describe, expect, it } from "vitest";
import { DriverSession, type DriverEvent } from "../driver/driver";
import { catalogById, type TemplateId } from "../templates";
import { Engine } from "./engine";

// The documents here are plain JSON, changed by hand; they are read loosely on purpose.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Doc = any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SavedSession = any;

/** What a refusal holds, read loosely. */
interface Refused {
  accepted: boolean;
  error?: unknown;
  problems?: { where?: unknown; path?: unknown; sentence?: unknown }[];
}

interface Tested {
  /** Correct answers with one required key taken out (`{}` is always tried as well). */
  lacking?: Record<string, unknown>[];
  /** The change a correct answer makes, written by hand on a copy of the document before it. */
  forms: (doc: Doc) => void;
  /** What the saved session holds afterwards, for a question that writes nothing to the document. */
  keeps?: (session: SavedSession) => void;
}

interface Question {
  expect: { templateId: TemplateId; target?: string };
  answer: unknown;
  tested?: Tested;
}

type Step = Question | DriverEvent;

const type = (doc: Doc, id: string): Doc => doc.dataTypes.find((t: Doc) => t.id === id);
const field = (doc: Doc, typeId: string, name: string): Doc => type(doc, typeId).fields.find((f: Doc) => f.name === name);
const requirement = (doc: Doc, id: string): Doc => doc.requirements.find((r: Doc) => r.id === id);
const component = (doc: Doc, id: string): Doc => doc.components.find((c: Doc) => c.id === id);
const unchanged = (): void => {};

// ---------------------------------------------------------------------------
// The three lists of answers
// ---------------------------------------------------------------------------

/** A reading log: one data type with every kind of field, a shared read, two pages, a menu. */
const MAIN: Step[] = [
  { expect: { templateId: "T0" }, answer: { fit: "core" }, tested: { forms: unchanged } },
  {
    expect: { templateId: "T1" },
    answer: { archetype: "do-led", name: "Reading Log", description: "A log of finished books." },
    tested: {
      lacking: [{ archetype: "do-led", description: "A log of finished books." }],
      forms: (doc) => {
        doc.archetype = "do-led";
        doc.app = { name: "Reading Log", description: "A log of finished books." };
      },
    },
  },
  {
    expect: { templateId: "T2" },
    answer: { id: "a1", text: "I want to record each book I finish" },
    tested: {
      lacking: [{ id: "a1" }],
      forms: (doc) => {
        doc.answers.push({ id: "a1", text: "I want to record each book I finish" });
      },
    },
  },
  {
    expect: { templateId: "T3", target: "a1" },
    answer: { substrate: "data", actor: "user" },
    tested: {
      lacking: [{ substrate: "data" }],
      forms: unchanged,
      keeps: (session) => {
        expect(session.pendingClassifications).toEqual([["a1", ["do-data"]]]);
      },
    },
  },
  {
    expect: { templateId: "T3.5", target: "a1" },
    answer: { mode: "keep-as-one", requirements: [{ id: "r1", description: "record a finished book" }] },
    tested: {
      lacking: [{ requirements: [{ id: "r1", description: "record a finished book" }] }],
      forms: (doc) => {
        doc.requirements.push({ id: "r1", type: "do-data", answerIds: ["a1"], description: "record a finished book" });
      },
    },
  },
  {
    expect: { templateId: "T4", target: "r1" },
    answer: { description: "record a book I have finished" },
    tested: {
      forms: (doc) => {
        requirement(doc, "r1").description = "record a book I have finished";
      },
    },
  },
  { expect: { templateId: "T6", target: "r1" }, answer: { choice: "new" } },
  {
    expect: { templateId: "T7", target: "r1" },
    answer: { several: true },
    tested: {
      forms: unchanged,
      keeps: (session) => {
        expect(session.draftDataType).toEqual({ forRequirementId: "r1", cardinality: "collection" });
      },
    },
  },
  {
    expect: { templateId: "T8", target: "r1" },
    answer: { id: "dt-book", name: "book" },
    tested: {
      lacking: [{ id: "dt-book" }],
      forms: (doc) => {
        doc.dataTypes = [{ id: "dt-book", name: "book", cardinality: "collection", source: "new", fields: [{ name: "createdAt", type: "created", required: true }] }];
        requirement(doc, "r1").dataTypeIds = ["dt-book"];
      },
    },
  },
  {
    expect: { templateId: "T9", target: "dt-book" },
    answer: { fieldName: "title", required: true, fieldType: "text" },
    tested: {
      lacking: [{ fieldName: "title", required: true }],
      forms: (doc) => {
        type(doc, "dt-book").fields.push({ name: "title", type: "text", required: true });
      },
    },
  },
  { expect: { templateId: "T17", target: "dt-book" }, answer: { kind: "manual" } },
  { expect: { templateId: "T9", target: "dt-book" }, answer: { fieldName: "shelf", required: true, fieldType: "enum" } },
  {
    expect: { templateId: "T9-enum", target: "dt-book.shelf" },
    answer: { values: ["to read", "reading", "finished"] },
    tested: {
      forms: (doc) => {
        field(doc, "dt-book", "shelf").values = ["to read", "reading", "finished"];
      },
    },
  },
  { expect: { templateId: "T9", target: "dt-book" }, answer: { fieldName: "cover", required: false, fieldType: "file-media" } },
  {
    expect: { templateId: "T9-media", target: "cover" },
    answer: { storage: "upload", accept: ["image/*"] },
    tested: {
      forms: (doc) => {
        type(doc, "dt-book").fields.push({ name: "cover", type: "blob", required: false, accept: ["image/*"] });
      },
    },
  },
  { expect: { templateId: "T9", target: "dt-book" }, answer: { fieldName: "quotes", required: false, fieldType: "object-list" } },
  {
    expect: { templateId: "T9-object", target: "dt-book.quotes" },
    answer: {
      fields: [
        { name: "text", type: "text", required: true },
        { name: "page", type: "number", required: false },
      ],
    },
    tested: {
      forms: (doc) => {
        field(doc, "dt-book", "quotes").fields = [
          { name: "text", type: "text", required: true },
          { name: "page", type: "number", required: false },
        ];
      },
    },
  },
  { expect: { templateId: "T9", target: "dt-book" }, answer: { fieldName: "catalogId", required: false, fieldType: "external-id" } },
  {
    expect: { templateId: "T9-external-id", target: "dt-book.catalogId" },
    answer: { authorities: ["isbn"] },
    tested: {
      forms: (doc) => {
        field(doc, "dt-book", "catalogId").authorities = ["isbn"];
      },
    },
  },
  { expect: { templateId: "T9", target: "dt-book" }, answer: { done: true } },
  { expect: { templateId: "T6", target: "r1" }, answer: { choice: "nothing-else" } },
  { expect: { templateId: "T2" }, answer: { done: true } },
  {
    expect: { templateId: "T15", target: "r1" },
    answer: { groups: [{ componentId: "c-add", name: "add-book form", requirementIds: ["r1"] }] },
    tested: {
      forms: (doc) => {
        doc.components.push({
          id: "c-add",
          name: "add-book form",
          bindings: { requirementIds: ["r1"], dataTypeIds: ["dt-book"] },
        });
      },
    },
  },
  {
    expect: { templateId: "T12", target: "c-add" },
    answer: { realization: "componentType", componentType: "form" },
    tested: {
      lacking: [{ realization: "componentType" }],
      forms: (doc) => {
        component(doc, "c-add").componentType = "form";
        component(doc, "c-add").origin = "first-party";
      },
    },
  },
  {
    expect: { templateId: "T20", target: "c-add" },
    answer: { decision: "keep-default", viewId: "v-add", viewName: "Add a book" },
    tested: {
      lacking: [{ decision: "keep-default", viewId: "v-add" }],
      forms: (doc) => {
        doc.views.push({ id: "v-add", name: "Add a book", componentIds: ["c-add"] });
      },
    },
  },
  { event: "new-line-of-thought" },
  { expect: { templateId: "T2" }, answer: { id: "a2", text: "I want to see the books my reading group has finished" } },
  { expect: { templateId: "T3", target: "a2" }, answer: { substrate: "data", actor: "app" } },
  {
    expect: { templateId: "T3.5", target: "a2" },
    answer: { mode: "keep-as-one", requirements: [{ id: "r2", description: "see the group's books" }] },
  },
  {
    expect: { templateId: "T5", target: "r2" },
    answer: { description: "see the books my reading group has finished" },
    tested: {
      forms: (doc) => {
        requirement(doc, "r2").description = "see the books my reading group has finished";
      },
    },
  },
  {
    expect: { templateId: "T6", target: "r2" },
    answer: { choice: "existing", dataTypeId: "dt-book" },
    tested: {
      lacking: [{ choice: "existing" }],
      forms: (doc) => {
        requirement(doc, "r2").dataTypeIds = ["dt-book"];
      },
    },
  },
  { expect: { templateId: "T6", target: "r2" }, answer: { choice: "nothing-else", readFrom: "set" } },
  {
    expect: { templateId: "T13", target: "r2" },
    answer: { readId: "read-group-books", returns: { dataTypeId: "dt-book", list: true }, set: "configured" },
    tested: {
      lacking: [{ readId: "read-group-books", returns: { dataTypeId: "dt-book", list: true } }],
      forms: (doc) => {
        doc.reads = [
          { id: "read-group-books", returns: { dataTypeId: "dt-book", list: true }, from: { set: "configured" } },
        ];
        requirement(doc, "r2").readIds = ["read-group-books"];
      },
    },
  },
  {
    expect: { templateId: "T14", target: "dt-book" },
    answer: { collaborate: true },
    tested: {
      forms: (doc) => {
        type(doc, "dt-book").mergeIdentity = "system-id";
        type(doc, "dt-book").fields.push({ name: "id", type: "id", required: true });
      },
    },
  },
  { expect: { templateId: "T2" }, answer: { done: true } },
  {
    expect: { templateId: "T15", target: "r2" },
    answer: { groups: [{ componentId: "c-list", name: "group books", requirementIds: ["r2"] }] },
  },
  { expect: { templateId: "T12", target: "c-list" }, answer: { realization: "componentType", componentType: "list" } },
  {
    expect: { templateId: "T11", target: "c-list" },
    answer: { species: "drill-down", open: true, detailViewId: "v-book", detailViewName: "One book" },
    tested: {
      lacking: [{ species: "drill-down", detailViewId: "v-book", detailViewName: "One book" }],
      forms: (doc) => {
        component(doc, "c-list").parameterizes = "v-book";
        doc.views.push({ id: "v-book", name: "One book", componentIds: [] });
      },
    },
  },
  {
    expect: { templateId: "T20", target: "c-list" },
    answer: { decision: "split", views: [{ id: "v-list", name: "Group books", componentIds: ["c-list"] }] },
  },
  {
    expect: { templateId: "T10" },
    answer: {
      decision: "customize",
      componentId: "c-nav",
      name: "main menu",
      nav: { navControlType: "menu", items: [{ viewId: "v-add" }, { viewId: "v-list" }] },
    },
    tested: {
      lacking: [{ decision: "customize", componentId: "c-nav", name: "main menu" }],
      forms: (doc) => {
        doc.components.push({
          id: "c-nav",
          name: "main menu",
          componentType: "menu",
          origin: "first-party",
          bindings: {
            viewIds: ["v-add", "v-list"],
            nav: { navControlType: "menu", items: [{ viewId: "v-add" }, { viewId: "v-list" }] },
          },
        });
      },
    },
  },
  // The menu is left off every page, so the gate has something to ask about.
  { expect: { templateId: "T20", target: "c-nav" }, answer: { decision: "split", views: [] } },
  { event: "request-generation" },
  {
    expect: { templateId: "T19", target: "c-nav" },
    answer: { subject: "component", action: "remove" },
    tested: {
      lacking: [{ subject: "component" }],
      forms: (doc) => {
        doc.components = doc.components.filter((c: Doc) => c.id !== "c-nav");
      },
    },
  },
];

/** A book finder: a data type already out on the network, read from everyone. */
const NETWORK: Step[] = [
  { expect: { templateId: "T0" }, answer: {} },
  { expect: { templateId: "T1" }, answer: { archetype: "know-led", name: "Book Finder" } },
  { expect: { templateId: "T2" }, answer: { id: "a1", text: "I want to browse books everyone has finished" } },
  { expect: { templateId: "T3", target: "a1" }, answer: { substrate: "data", actor: "app" } },
  {
    expect: { templateId: "T3.5", target: "a1" },
    answer: { mode: "keep-as-one", requirements: [{ id: "r1", description: "browse everyone's books" }] },
  },
  { expect: { templateId: "T5", target: "r1" }, answer: { description: "browse everyone's books" } },
  {
    expect: { templateId: "T6", target: "r1" },
    answer: { choice: "already-on-network", typeId: "dt-book", name: "book", nsid: "com.example.book" },
  },
  { expect: { templateId: "T6", target: "r1" }, answer: { choice: "nothing-else", readFrom: "network" } },
  {
    expect: { templateId: "T16", target: "r1" },
    answer: {
      readId: "read-all-books",
      name: "getAllBooks",
      returns: { dataTypeId: "dt-book", list: true },
      answeredBy: { contract: "declared" },
    },
    tested: {
      lacking: [{ readId: "read-all-books", name: "getAllBooks", returns: { dataTypeId: "dt-book", list: true } }],
      forms: (doc) => {
        doc.reads = [
          {
            id: "read-all-books",
            name: "getAllBooks",
            returns: { dataTypeId: "dt-book", list: true },
            from: "network",
            answeredBy: { contract: "declared" },
          },
        ];
        requirement(doc, "r1").readIds = ["read-all-books"];
      },
    },
  },
];

/** A calendar kept in step with a source: the origin question and the conflict-review question. */
const RESYNC: Step[] = [
  { expect: { templateId: "T0" }, answer: { fit: "core" } },
  { expect: { templateId: "T1" }, answer: { archetype: "do-led", name: "Event Calendar" } },
  { expect: { templateId: "T2" }, answer: { id: "a1", text: "I want to keep my calendar in step with a source" } },
  { expect: { templateId: "T3", target: "a1" }, answer: { substrate: "data", actor: "user" } },
  {
    expect: { templateId: "T3.5", target: "a1" },
    answer: { mode: "keep-as-one", requirements: [{ id: "r1", description: "edit my events" }] },
  },
  { expect: { templateId: "T4", target: "r1" }, answer: { description: "edit my events" } },
  { expect: { templateId: "T6", target: "r1" }, answer: { choice: "new" } },
  { expect: { templateId: "T7", target: "r1" }, answer: { several: true } },
  { expect: { templateId: "T8", target: "r1" }, answer: { id: "dt-event", name: "Event" } },
  { expect: { templateId: "T9", target: "dt-event" }, answer: { fieldName: "title", required: true, fieldType: "text" } },
  {
    expect: { templateId: "T17", target: "dt-event" },
    answer: {
      kind: "seeded",
      sourceName: "external event source",
      provenance: "per-record",
      refresh: "recurring",
      onConflict: "ask-user",
    },
    tested: {
      lacking: [{ kind: "seeded", provenance: "per-record", refresh: "recurring", onConflict: "ask-user" }],
      forms: (doc) => {
        type(doc, "dt-event").origin = {
          kind: "seeded",
          source: { name: "external event source" },
          provenance: "per-record",
          refresh: "recurring",
          onConflict: "ask-user",
        };
        type(doc, "dt-event").fields.push(
          { name: "importedFrom", type: "provenance", required: false },
          { name: "userEdited", type: "yes-no", required: false },
        );
      },
    },
  },
  { expect: { templateId: "T9", target: "dt-event" }, answer: { done: true } },
  {
    expect: { templateId: "T18", target: "dt-event" },
    answer: {
      typeId: "dt-pending-update",
      typeName: "ProposedUpdate",
      referenceFieldName: "event",
      snapshotFieldName: "incoming",
      inboxRequirementId: "r2",
      inboxRequirementDescription: "see the source changes waiting on events I have edited",
      inboxComponentId: "c-pending-list",
      inboxComponentName: "proposed updates",
      resolverRequirementId: "r3",
      resolverRequirementDescription: "resolve a proposed update",
      resolverComponentId: "c-conflict-resolver",
      resolverComponentName: "review a proposed update",
    },
    tested: {
      lacking: [
        {
          typeId: "dt-pending-update",
          typeName: "ProposedUpdate",
          referenceFieldName: "event",
          inboxRequirementId: "r2",
          inboxRequirementDescription: "see the source changes waiting on events I have edited",
          inboxComponentId: "c-pending-list",
          inboxComponentName: "proposed updates",
          resolverRequirementId: "r3",
          resolverRequirementDescription: "resolve a proposed update",
          resolverComponentId: "c-conflict-resolver",
          resolverComponentName: "review a proposed update",
        },
      ],
      forms: (doc) => {
        doc.dataTypes.push({
          id: "dt-pending-update",
          name: "ProposedUpdate",
          cardinality: "collection",
          source: "new",
          fields: [
            { name: "createdAt", type: "created", required: true },
            { name: "event", type: "reference", refTarget: "dt-event", required: true },
            { name: "incoming", type: "record-snapshot", snapshotOf: "dt-event", required: true },
          ],
        });
        doc.requirements.push(
          {
            id: "r2",
            type: "read",
            answerIds: ["a1"],
            description: "see the source changes waiting on events I have edited",
            dataTypeIds: ["dt-pending-update"],
          },
          {
            id: "r3",
            type: "do-data",
            answerIds: ["a1"],
            description: "resolve a proposed update",
            dataTypeIds: ["dt-pending-update"],
          },
        );
        doc.components.push(
          {
            id: "c-pending-list",
            name: "proposed updates",
            bindings: { requirementIds: ["r2"], dataTypeIds: ["dt-pending-update"] },
          },
          {
            id: "c-conflict-resolver",
            name: "review a proposed update",
            bindings: { requirementIds: ["r3"], dataTypeIds: ["dt-pending-update"] },
          },
        );
      },
    },
  },
];

const SCRIPTS: readonly (readonly Step[])[] = [MAIN, NETWORK, RESYNC];

/** The 26 questions, in the catalog's order. */
const ALL: TemplateId[] = [
  "T0", "T1", "T2", "T3", "T3.5", "T4", "T5", "T6", "T7", "T8",
  "T9", "T9-enum", "T9-media", "T9-object", "T9-external-id",
  "T10", "T11", "T12", "T13", "T14", "T15", "T16", "T17", "T18", "T19", "T20",
];

/** The two questions whose answer has no required key (ruled 2026-11-26). */
const NO_REQUIRED_KEY: TemplateId[] = ["T0", "T9-external-id"];

/** The 24 whose answer has a required key. */
const WITH_REQUIRED_KEY = ALL.filter((id) => !NO_REQUIRED_KEY.includes(id));

// ---------------------------------------------------------------------------
// Reaching a question, and reading what came back
// ---------------------------------------------------------------------------

/** A fresh session driven to the step marked `tested` for this question; that question is on the floor. */
function at(templateId: TemplateId): { session: DriverSession; step: Question & { tested: Tested } } {
  for (const script of SCRIPTS) {
    const stop = script.findIndex((s) => "expect" in s && s.expect.templateId === templateId && s.tested !== undefined);
    if (stop === -1) continue;
    const session = DriverSession.start();
    for (const step of script.slice(0, stop)) {
      if ("event" in step) {
        expect(session.event(step).accepted, `event ${step.event}`).toBe(true);
        continue;
      }
      const q = session.question();
      expect({ templateId: q?.templateId, target: q?.target }).toEqual({
        templateId: step.expect.templateId,
        target: step.expect.target,
      });
      const result = session.answer(step.answer);
      expect(result.accepted, `${step.expect.templateId} ${step.expect.target ?? ""}: ${JSON.stringify(result)}`).toBe(true);
    }
    const step = script[stop] as Question & { tested: Tested };
    const q = session.question();
    expect({ templateId: q?.templateId, target: q?.target }).toEqual({
      templateId: step.expect.templateId,
      target: step.expect.target,
    });
    return { session, step };
  }
  throw new Error(`no step is marked as tested for ${templateId}`);
}

const saved = (session: DriverSession): string => JSON.stringify(session.state().snapshot);

/**
 * The answer is refused with a record about the answer, by a check and not by the template
 * falling over, and the document and the session are as they were (see the top of the file).
 */
function expectRefusedAboutTheAnswer(session: DriverSession, answer: unknown): Refused {
  const said = JSON.stringify(answer);
  const question = session.question();
  const before = saved(session);

  // What the template's own `mutate` throws on this answer when it falls over, if it does.
  let crash: string | undefined;
  const alone = Engine.load(session.state().snapshot);
  try {
    catalogById.get(question!.templateId)?.mutate(alone.doc, alone.session, answer, question?.target);
  } catch (e) {
    if (e instanceof TypeError) crash = e.message;
  }

  // The engine throws a refusal, which carries its records.
  const engine = Engine.load(session.state().snapshot);
  expect(engine.nextQuestion()?.templateId).toBe(question?.templateId);
  let thrown: unknown;
  try {
    engine.answer(answer);
  } catch (e) {
    thrown = e;
  }
  expect(thrown, `${said}: the engine refuses it`).toBeInstanceOf(Error);
  expect(Array.isArray((thrown as { problems?: unknown }).problems), `${said}: the engine throws a refusal with its records`).toBe(true);

  const result = session.answer(answer) as unknown as Refused;
  expect(result.accepted, `${said}: refused`).toBe(false);
  expect(Array.isArray(result.problems), `${said}: the refusal carries \`problems\`, a list`).toBe(true);
  const records = result.problems ?? [];
  expect(
    records.some((p) => p.where === "answer"),
    `${said}: a record has where "answer": ${JSON.stringify(records)}`,
  ).toBe(true);
  for (const p of records) {
    expect(typeof p.sentence, `${said}: each record has a sentence`).toBe("string");
    expect(String(p.sentence).length, `${said}: each record's sentence says something`).toBeGreaterThan(0);
    if (crash !== undefined) {
      expect(p.sentence, `${said}: the sentence is a check's, not the template falling over`).not.toBe(crash);
    }
  }

  // Nothing was written, and the same question is still on the floor.
  expect(saved(session), `${said}: the document and the session are unchanged`).toBe(before);
  const still = session.question();
  expect({ templateId: still?.templateId, target: still?.target }).toEqual({
    templateId: question?.templateId,
    target: question?.target,
  });
  return result;
}

// ---------------------------------------------------------------------------
// The tests
// ---------------------------------------------------------------------------

describe("task 18: each question checks its answer before writing", () => {
  it("between them the three lists of answers stop at every one of the 26 questions", () => {
    const stops = SCRIPTS.flatMap((script) =>
      script.flatMap((s) => ("expect" in s && s.tested !== undefined ? [s.expect.templateId] : [])),
    );
    expect([...stops].sort()).toEqual([...ALL].sort());
    expect([...catalogById.keys()].sort()).toEqual([...ALL].sort());
  });

  describe("an answer with a required key missing is refused with a record about the answer, and the document and the session are unchanged", () => {
    for (const templateId of WITH_REQUIRED_KEY) {
      it(`${templateId}: an answer with a required key missing is refused, and nothing changes`, () => {
        const { session, step } = at(templateId);
        expectRefusedAboutTheAnswer(session, {});
        for (const lacking of step.tested.lacking ?? []) {
          expectRefusedAboutTheAnswer(session, lacking);
        }
        // The session is still live: the correct answer is accepted afterwards.
        expect(session.answer(step.answer).accepted).toBe(true);
      });
    }
  });

  describe("the two questions with no required key accept {} and refuse a wrong value", () => {
    it("T0: {} is accepted, and a fit that is none of the four is refused with a record about the answer", () => {
      const wrong = at("T0");
      expectRefusedAboutTheAnswer(wrong.session, { fit: "the heart of it" });
      expectRefusedAboutTheAnswer(wrong.session, { fit: 3 });

      const { session } = at("T0");
      const before = session.state().snapshot.doc;
      expect(session.answer({}).accepted).toBe(true);
      expect(session.state().snapshot.doc).toEqual(before);
      expect(session.question()?.templateId).toBe("T1");
    });

    it("T9-external-id: {} is accepted, and an authorities that is not a list of strings is refused with a record about the answer", () => {
      const wrong = at("T9-external-id");
      expectRefusedAboutTheAnswer(wrong.session, { authorities: "isbn" });
      expectRefusedAboutTheAnswer(wrong.session, { authorities: ["isbn", 7] });

      const { session } = at("T9-external-id");
      const before = session.state().snapshot.doc;
      expect(session.answer({}).accepted).toBe(true);
      // The field stays as the field question left it, with no authorities.
      expect(session.state().snapshot.doc).toEqual(before);
      expect(session.question()?.templateId).toBe("T9");
    });
  });

  describe("the field question (T9) refuses a name the wizard keeps for itself", () => {
    // The sentence is the flow's (`notes/wizard-flow.md`, T9, "Names the wizard keeps"), with a name between the quotation marks.
    const SENTENCE = /^The app builder uses the name “[^”]+” for a field of its own\. Choose another\.$/;

    for (const name of ["ID", "imported from", "userEdited", "created at"]) {
      it(`a field named "${name}" is refused with a record about the answer`, () => {
        const { session } = at("T9");
        const result = expectRefusedAboutTheAnswer(session, { fieldName: name, required: false, fieldType: "text" });
        const sentences = (result.problems ?? []).filter((p) => p.where === "answer").map((p) => String(p.sentence));
        expect(
          sentences.some((s) => SENTENCE.test(s)),
          `a record about the answer holds the flow's sentence: ${sentences.join(" | ")}`,
        ).toBe(true);
        expect(session.state().snapshot.doc.dataTypes?.find((t) => t.id === "dt-book")?.fields).toEqual([{ name: "createdAt", type: "created", required: true }]);
      });
    }
  });

  describe("one correctly entered answer forms the expected document", () => {
    for (const templateId of ALL) {
      it(`${templateId}: a correctly entered answer forms the expected document`, () => {
        const { session, step } = at(templateId);
        const expected: Doc = JSON.parse(JSON.stringify(session.state().snapshot.doc));
        step.tested.forms(expected);

        const result = session.answer(step.answer);
        expect(result.accepted, JSON.stringify(result)).toBe(true);
        const after = session.state().snapshot;
        expect(after.doc).toEqual(expected);
        step.tested.keeps?.(after.session);
      });
    }
  });
});

// Reading: the user looks at none of these conditions, only at the reviewer's result line and
// the reservations, if any (under 100 words); the code is reference.
