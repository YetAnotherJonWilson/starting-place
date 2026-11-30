/**
 * Task 12's finish line. The engine makes the id of every new item when the answer carries
 * none (`builder/ui-spec.md` § 3 item 8, the ids amendment; `schema/v0.md` § Validity, *Ids*,
 * in appspec-design): the kind's letters followed by one more than the highest number those
 * letters carry anywhere in the snapshot; with none, 1.
 *
 * Only the conditions that stay true of the tree are tested here. The conditions about the
 * task branch's own changes (no replay test edited but the one line of example 21's script,
 * no other existing test edited but the lines Work steps 6 and 7 name) and the passing of the
 * rest of the suite and the type check are the reviewer's.
 *
 * The function's name and place. The task asks for one pure function in a new file under
 * `src/engine/` and leaves its name open. These tests name it: `newId`, exported from
 * `src/engine/ids.ts`, called as `newId({ doc, session }, kind)`, where `doc` is the working
 * document, `session` the session as the templates receive it (`SessionState`), and `kind`
 * one of "answer", "requirement", "dataType", "read", "method", "component", "view". It
 * returns the id as a string.
 *
 * How "a reference held only in the session ledger" is read. The ledger is `session.asked`;
 * each of its keys is a template and the id the question was asked about, as `askedKey`
 * writes them (`T4:r3`). The id in the key is the reference.
 *
 * How "an id of its kind's form" is read. Exactly the kind's letters followed by a number
 * from 1 up, with no leading zero (`a1`, `dt12`); `dt-event` and `c-feed-viewer` are not.
 *
 * How the tests reach a question. Three lists of answers below, run through the real driver
 * from a fresh session, each supplying every id as the replays do. A step marked `tested` is
 * where a template's two tests stop: the session is driven to just before it, and the test
 * gives the step's answer there, once with the new item's id taken out and once as written.
 */

import { describe, expect, it } from "vitest";
import { DriverSession, type DriverEvent } from "../driver/driver";
import { emptySession, type SessionState, type TemplateId, type WorkingAppSpec } from "../templates";
import { Engine } from "./engine";

// The documents here are plain JSON, read loosely on purpose.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Doc = any;

type Kind = "answer" | "requirement" | "dataType" | "read" | "method" | "component" | "view";

type NewId = (snapshot: { doc: WorkingAppSpec; session: SessionState }, kind: Kind) => string;

/**
 * The function under test, loaded when a test runs, so the rest of the file runs before it
 * exists. The type check is told to pass over the import line only so that the suite's
 * type-check tests (tasks 16 and 21) pass before the file exists; the returned function is
 * held to `NewId` below once it does.
 */
async function loadNewId(): Promise<NewId> {
  // @ts-ignore -- `./ids` is the file the task adds.
  const mod: { newId: NewId } = await import("./ids");
  return mod.newId;
}

/** Each kind's form: its letters, then a number from 1 up (`schema/v0.md` § Validity, *Ids*). */
const FORM: Record<Kind, RegExp> = {
  answer: /^a[1-9][0-9]*$/,
  requirement: /^r[1-9][0-9]*$/,
  dataType: /^dt[1-9][0-9]*$/,
  read: /^read[1-9][0-9]*$/,
  method: /^m[1-9][0-9]*$/,
  component: /^c[1-9][0-9]*$/,
  view: /^v[1-9][0-9]*$/,
};

const emptyDoc = (): WorkingAppSpec => ({ appspec: "0", answers: [], requirements: [], components: [], views: [] });

/** The document with answers `a1` and `a3` and a requirement that refers to a missing `a5`. */
function docWithMissingA5(): WorkingAppSpec {
  return {
    ...emptyDoc(),
    answers: [
      { id: "a1", text: "I want to record each book I finish" },
      { id: "a3", text: "I want to see what my friends read" },
    ],
    requirements: [{ id: "r1", type: "do-data", answerIds: ["a5"], description: "record a finished book" }],
  };
}

// ---------------------------------------------------------------------------
// The three lists of answers
// ---------------------------------------------------------------------------

interface Tested {
  /** The step's answer with every id of a new item taken out. */
  without: unknown;
  /** What the step's answer creates, read from the documents before and after it. */
  creates: { kind: Kind; collection: "answers" | "requirements" | "dataTypes" | "reads" | "components" | "views"; count: number }[];
  /** The ids the step's answer as written supplies, and where each item lands. */
  supplied: { collection: string; id: string }[];
}

interface Question {
  expect: { templateId: TemplateId; target?: string };
  answer: unknown;
  /** The name the tests go by; a template tested twice (T20) has two. */
  tested?: Tested & { name: string };
}

type Step = Question | DriverEvent;

const NAV = { navControlType: "menu", items: [{ viewId: "v-add" }, { viewId: "v-list" }] };

/** A reading log: an answer, a requirement, a data type, a form on a page, a list with a detail page, a menu. */
const MAIN: Step[] = [
  { expect: { templateId: "T0" }, answer: { fit: "core" } },
  { expect: { templateId: "T1" }, answer: { archetype: "do-led", name: "Reading Log", description: "A log of finished books." } },
  {
    expect: { templateId: "T2" },
    answer: { id: "a-book", text: "I want to record each book I finish" },
    tested: {
      name: "T2",
      without: { text: "I want to record each book I finish" },
      creates: [{ kind: "answer", collection: "answers", count: 1 }],
      supplied: [{ collection: "answers", id: "a-book" }],
    },
  },
  { expect: { templateId: "T3", target: "a-book" }, answer: { substrate: "data", actor: "user" } },
  {
    expect: { templateId: "T3.5", target: "a-book" },
    answer: { mode: "keep-as-one", requirements: [{ id: "r-add", description: "record a finished book" }] },
    tested: {
      name: "T3.5",
      without: { mode: "keep-as-one", requirements: [{ description: "record a finished book" }] },
      creates: [{ kind: "requirement", collection: "requirements", count: 1 }],
      supplied: [{ collection: "requirements", id: "r-add" }],
    },
  },
  { expect: { templateId: "T4", target: "r-add" }, answer: { description: "record a book I have finished" } },
  { expect: { templateId: "T6", target: "r-add" }, answer: { choice: "new" } },
  { expect: { templateId: "T7", target: "r-add" }, answer: { several: true } },
  {
    expect: { templateId: "T8", target: "r-add" },
    answer: { id: "dt-book", name: "book" },
    tested: {
      name: "T8",
      without: { name: "book" },
      creates: [{ kind: "dataType", collection: "dataTypes", count: 1 }],
      supplied: [{ collection: "dataTypes", id: "dt-book" }],
    },
  },
  { expect: { templateId: "T9", target: "dt-book" }, answer: { fieldName: "title", required: true, fieldType: "text" } },
  { expect: { templateId: "T17", target: "dt-book" }, answer: { kind: "manual" } },
  { expect: { templateId: "T9", target: "dt-book" }, answer: { done: true } },
  { expect: { templateId: "T6", target: "r-add" }, answer: { choice: "nothing-else" } },
  { expect: { templateId: "T2" }, answer: { done: true } },
  {
    expect: { templateId: "T15", target: "r-add" },
    answer: { groups: [{ componentId: "c-add", name: "add-book form", requirementIds: ["r-add"] }] },
    tested: {
      name: "T15",
      without: { groups: [{ name: "add-book form", requirementIds: ["r-add"] }] },
      creates: [{ kind: "component", collection: "components", count: 1 }],
      supplied: [{ collection: "components", id: "c-add" }],
    },
  },
  { expect: { templateId: "T12", target: "c-add" }, answer: { realization: "componentType", componentType: "form" } },
  {
    expect: { templateId: "T20", target: "c-add" },
    answer: { decision: "keep-default", viewId: "v-add", viewName: "Add a book" },
    tested: {
      name: "T20 (keep the default page)",
      without: { decision: "keep-default", viewName: "Add a book" },
      creates: [{ kind: "view", collection: "views", count: 1 }],
      supplied: [{ collection: "views", id: "v-add" }],
    },
  },
  { event: "new-line-of-thought" },
  { expect: { templateId: "T2" }, answer: { id: "a-group", text: "I want to see the books my reading group has finished" } },
  { expect: { templateId: "T3", target: "a-group" }, answer: { substrate: "data", actor: "app" } },
  {
    expect: { templateId: "T3.5", target: "a-group" },
    answer: { mode: "keep-as-one", requirements: [{ id: "r-list", description: "see the group's books" }] },
  },
  { expect: { templateId: "T5", target: "r-list" }, answer: { description: "see the books my reading group has finished" } },
  { expect: { templateId: "T6", target: "r-list" }, answer: { choice: "existing", dataTypeId: "dt-book" } },
  { expect: { templateId: "T6", target: "r-list" }, answer: { choice: "nothing-else" } },
  { expect: { templateId: "T2" }, answer: { done: true } },
  {
    expect: { templateId: "T15", target: "r-list" },
    answer: { groups: [{ componentId: "c-list", name: "group books", requirementIds: ["r-list"] }] },
  },
  { expect: { templateId: "T12", target: "c-list" }, answer: { realization: "componentType", componentType: "list" } },
  {
    expect: { templateId: "T11", target: "c-list" },
    answer: { species: "drill-down", open: true, detailViewId: "v-book", detailViewName: "One book" },
    tested: {
      name: "T11",
      without: { species: "drill-down", open: true, detailViewName: "One book" },
      creates: [{ kind: "view", collection: "views", count: 1 }],
      supplied: [{ collection: "views", id: "v-book" }],
    },
  },
  {
    expect: { templateId: "T20", target: "c-list" },
    answer: { decision: "split", views: [{ id: "v-list", name: "Group books", componentIds: ["c-list"] }] },
    tested: {
      name: "T20 (split into pages)",
      without: { decision: "split", views: [{ name: "Group books", componentIds: ["c-list"] }] },
      creates: [{ kind: "view", collection: "views", count: 1 }],
      supplied: [{ collection: "views", id: "v-list" }],
    },
  },
  {
    expect: { templateId: "T10" },
    answer: { decision: "customize", componentId: "c-nav", name: "main menu", nav: NAV },
    tested: {
      name: "T10",
      without: { decision: "customize", name: "main menu", nav: NAV },
      creates: [{ kind: "component", collection: "components", count: 1 }],
      supplied: [{ collection: "components", id: "c-nav" }],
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
    tested: {
      name: "T6",
      without: { choice: "already-on-network", name: "book", nsid: "com.example.book" },
      creates: [{ kind: "dataType", collection: "dataTypes", count: 1 }],
      supplied: [{ collection: "dataTypes", id: "dt-book" }],
    },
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
      name: "T16",
      without: { name: "getAllBooks", returns: { dataTypeId: "dt-book", list: true }, answeredBy: { contract: "declared" } },
      creates: [{ kind: "read", collection: "reads", count: 1 }],
      supplied: [{ collection: "reads", id: "read-all-books" }],
    },
  },
];

const T18_WORDS = {
  typeName: "ProposedUpdate",
  referenceFieldName: "event",
  snapshotFieldName: "incoming",
  inboxRequirementDescription: "see the source changes waiting on events I have edited",
  inboxComponentName: "proposed updates",
  resolverRequirementDescription: "resolve a proposed update",
  resolverComponentName: "review a proposed update",
};

/** A calendar kept in step with a source: the conflict-review question. */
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
  },
  { expect: { templateId: "T9", target: "dt-event" }, answer: { done: true } },
  {
    expect: { templateId: "T18", target: "dt-event" },
    answer: {
      ...T18_WORDS,
      typeId: "dt-pending-update",
      inboxRequirementId: "r-inbox",
      inboxComponentId: "c-pending-list",
      resolverRequirementId: "r-resolve",
      resolverComponentId: "c-conflict-resolver",
    },
    tested: {
      name: "T18",
      without: T18_WORDS,
      creates: [
        { kind: "dataType", collection: "dataTypes", count: 1 },
        { kind: "requirement", collection: "requirements", count: 2 },
        { kind: "component", collection: "components", count: 2 },
      ],
      supplied: [
        { collection: "dataTypes", id: "dt-pending-update" },
        { collection: "requirements", id: "r-inbox" },
        { collection: "components", id: "c-pending-list" },
        { collection: "requirements", id: "r-resolve" },
        { collection: "components", id: "c-conflict-resolver" },
      ],
    },
  },
];

const SCRIPTS: readonly (readonly Step[])[] = [MAIN, NETWORK, RESYNC];

/** The templates Work step 2 lists, each with a step marked `tested` in one of the lists above. */
const LISTED: TemplateId[] = ["T2", "T3.5", "T6", "T8", "T11", "T15", "T16", "T18", "T20", "T10"];

// ---------------------------------------------------------------------------
// Reaching a question
// ---------------------------------------------------------------------------

/** Drive a fresh session through `steps`, each answer accepted and each question the one expected. */
function drive(session: DriverSession, steps: readonly Step[]): void {
  for (const step of steps) {
    if ("event" in step) {
      expect(session.event(step).accepted, `event ${step.event}`).toBe(true);
      continue;
    }
    const q = session.question();
    expect({ templateId: q?.templateId, target: q?.target }).toEqual(step.expect);
    const result = session.answer(step.answer);
    expect(result.accepted, `${step.expect.templateId} ${step.expect.target ?? ""}: ${JSON.stringify(result)}`).toBe(true);
  }
}

/** Every step marked `tested`, with the session driven to just before it; that question is on the floor. */
function testedSteps(): { name: string; templateId: TemplateId; reach: () => { session: DriverSession; step: Question & { tested: Tested } } }[] {
  return SCRIPTS.flatMap((script) =>
    script.flatMap((s, stop) =>
      "expect" in s && s.tested !== undefined
        ? [
            {
              name: s.tested.name,
              templateId: s.expect.templateId,
              reach: () => {
                const session = DriverSession.start();
                drive(session, script.slice(0, stop));
                const q = session.question();
                expect({ templateId: q?.templateId, target: q?.target }).toEqual(s.expect);
                return { session, step: s as Question & { tested: Tested } };
              },
            },
          ]
        : [],
    ),
  );
}

const ids = (doc: Doc, collection: string): string[] => (doc[collection] ?? []).map((item: Doc) => item.id);

/** A session at a T2 question whose document holds answers `a1` and `a3` and a reference to a missing `a5`. */
function engineAtT2WithMissingA5(): Engine {
  const engine = Engine.start();
  engine.nextQuestion();
  engine.answer({ fit: "core" });
  engine.nextQuestion();
  engine.answer({ archetype: "do-led", name: "Reading Log" });
  expect(engine.nextQuestion()?.templateId).toBe("T2");
  const snapshot = engine.save();
  const missing = docWithMissingA5();
  snapshot.doc.answers = missing.answers;
  snapshot.doc.requirements = missing.requirements;
  const loaded = Engine.load(snapshot);
  expect(loaded.nextQuestion()?.templateId).toBe("T2");
  return loaded;
}

// ---------------------------------------------------------------------------
// The tests
// ---------------------------------------------------------------------------

describe("task 12: the engine makes the id of every new item", () => {
  describe("the function that makes an id", () => {
    it("gives a1 for an empty document", async () => {
      const newId = await loadNewId();
      expect(newId({ doc: emptyDoc(), session: emptySession() }, "answer")).toBe("a1");
    });

    it("gives a2 for a document holding a1", async () => {
      const newId = await loadNewId();
      const doc = { ...emptyDoc(), answers: [{ id: "a1", text: "I want to record each book I finish" }] };
      expect(newId({ doc, session: emptySession() }, "answer")).toBe("a2");
    });

    it("gives a6 for a document holding answers a1 and a3 and a reference to a missing a5", async () => {
      const newId = await loadNewId();
      expect(newId({ doc: docWithMissingA5(), session: emptySession() }, "answer")).toBe("a6");
    });

    it("gives dt1 for a document whose only data type is dt-event", async () => {
      const newId = await loadNewId();
      const doc: WorkingAppSpec = {
        ...emptyDoc(),
        dataTypes: [{ id: "dt-event", name: "Event", cardinality: "collection", source: "new", fields: [] }],
      };
      expect(newId({ doc, session: emptySession() }, "dataType")).toBe("dt1");
    });

    it("gives r1 for a document whose only ids starting with r are read1 and read2", async () => {
      const newId = await loadNewId();
      const doc: WorkingAppSpec = { ...emptyDoc(), reads: [{ id: "read1" }, { id: "read2" }] } as WorkingAppSpec;
      expect(newId({ doc, session: emptySession() }, "requirement")).toBe("r1");
    });

    it("counts a reference held only in the session ledger", async () => {
      const newId = await loadNewId();
      const session = emptySession();
      session.asked.add("T4:r3");
      expect(newId({ doc: emptyDoc(), session }, "requirement")).toBe("r4");
    });
  });

  describe("the first intent's answer", () => {
    it("answering the third question with only its text adds one answer, a1, and the next question is tagged with a1", () => {
      const engine = Engine.start();
      expect(engine.nextQuestion()?.templateId).toBe("T0");
      engine.answer({ fit: "core" });
      expect(engine.nextQuestion()?.templateId).toBe("T1");
      engine.answer({ archetype: "do-led", name: "Reading Log" });
      expect(engine.nextQuestion()?.templateId).toBe("T2");
      const text = "I want to record each book I finish";
      engine.answer({ text });
      expect(engine.doc.answers).toHaveLength(1);
      expect(engine.doc.answers[0]!.text).toBe(text);
      expect(engine.doc.answers[0]!.id).toBe("a1");
      expect(engine.nextQuestion()?.answerId).toBe("a1");
    });

    it("answering it with { id: \"a1\", text } gives an answer whose id is a1", () => {
      const engine = Engine.start();
      engine.nextQuestion();
      engine.answer({ fit: "core" });
      engine.nextQuestion();
      engine.answer({ archetype: "do-led", name: "Reading Log" });
      expect(engine.nextQuestion()?.templateId).toBe("T2");
      engine.answer({ id: "a1", text: "I want to record each book I finish" });
      expect(engine.doc.answers.map((a) => a.id)).toEqual(["a1"]);
    });

    it("a given id a5 is refused when the document refers to a missing a5, and the refusal's sentence names a5", () => {
      const engine = engineAtT2WithMissingA5();
      let thrown: unknown;
      try {
        engine.answer({ id: "a5", text: "I want to lend books to friends" });
      } catch (e) {
        thrown = e;
      }
      expect(thrown, "the answer is refused").toBeInstanceOf(Error);
      const problems = (thrown as { problems?: { where?: unknown; path?: unknown; sentence?: unknown }[] }).problems;
      expect(Array.isArray(problems), "the refusal carries its records").toBe(true);
      for (const p of problems!) {
        expect(["answer", "document"]).toContain(p.where);
        expect(Array.isArray(p.path)).toBe(true);
        expect(typeof p.sentence).toBe("string");
      }
      expect(
        problems!.some((p) => /\ba5\b/.test(String(p.sentence))),
        `a record's sentence names a5: ${JSON.stringify(problems)}`,
      ).toBe(true);
    });
  });

  describe("each template that creates an item makes its id when the answer carries none, and uses a supplied one", () => {
    const steps = testedSteps();

    it("between them the lists of answers stop at every template Work step 2 lists", () => {
      expect([...new Set(steps.map((s) => s.templateId))].sort()).toEqual([...LISTED].sort());
    });

    for (const { name, reach } of steps) {
      it(`${name}: answered without the new item's id, the item is in the document under an id of its kind's form`, () => {
        const { session, step } = reach();
        const before: Doc = session.state().snapshot.doc;
        const result = session.answer(step.tested.without);
        expect(result.accepted, JSON.stringify(result)).toBe(true);
        const after: Doc = session.state().snapshot.doc;
        for (const { kind, collection, count } of step.tested.creates) {
          const added = ids(after, collection).filter((id) => !ids(before, collection).includes(id));
          expect(added, `${collection}: the new items`).toHaveLength(count);
          for (const id of added) expect(id, `${collection}: ${id} is of the form of a ${kind}'s id`).toMatch(FORM[kind]);
        }
      });

      it(`${name}: answered with a supplied id, the item is in the document under that id`, () => {
        const { session, step } = reach();
        const result = session.answer(step.answer);
        expect(result.accepted, JSON.stringify(result)).toBe(true);
        const after: Doc = session.state().snapshot.doc;
        for (const { collection, id } of step.tested.supplied) expect(ids(after, collection)).toContain(id);
      });
    }
  });

  describe("combining two components", () => {
    /** MAIN driven up to the menu question: c-add and c-list each placed on a page's top level. */
    function placed(): DriverSession {
      const session = DriverSession.start();
      const stop = MAIN.findIndex((s) => "expect" in s && s.expect.templateId === "T10");
      drive(session, MAIN.slice(0, stop));
      return session;
    }

    const groupOf = (session: DriverSession): Doc[] =>
      session.state().snapshot.doc.components.filter((c: Doc) => c.componentType === "group");

    it("with no id given, the group's id is c and a number, not made from the name", () => {
      const session = placed();
      const result = session.event({ event: "combine-components", firstId: "c-add", secondId: "c-list", name: "feed viewer" });
      expect(result.accepted, JSON.stringify(result)).toBe(true);
      const groups = groupOf(session);
      expect(groups).toHaveLength(1);
      expect(groups[0].id).toMatch(FORM.component);
    });

    it("with id c-feed-viewer given, the group has that id", () => {
      const session = placed();
      const event = { event: "combine-components", firstId: "c-add", secondId: "c-list", name: "books together", id: "c-feed-viewer" };
      const result = session.event(event as DriverEvent);
      expect(result.accepted, JSON.stringify(result)).toBe(true);
      expect(groupOf(session).map((c) => c.id)).toEqual(["c-feed-viewer"]);
    });

    it("with an id already in use given, the event is refused", () => {
      const session = placed();
      const before = session.state().snapshot.doc;
      const event = { event: "combine-components", firstId: "c-add", secondId: "c-list", name: "books together", id: "c-add" };
      const result = session.event(event as DriverEvent);
      expect(result.accepted).toBe(false);
      expect(Array.isArray((result as { problems?: unknown }).problems)).toBe(true);
      expect(session.state().snapshot.doc).toEqual(before);
    });
  });

  describe("the route from grouping to the input-to-read question", () => {
    /**
     * The two-linked shape of `engine.test.ts`'s DQ-58 test: a do-ui requirement (r1, pick a
     * handle) and a read (r2, the account's posts), grouped by one T15 answer into two
     * components. The engine routes T11 at the input component, the one binding r1; that
     * question comes once both components have their T12.
     */
    const TO_T15: Step[] = [
      { expect: { templateId: "T0" }, answer: { fit: "core" } },
      { expect: { templateId: "T1" }, answer: { archetype: "know-led", name: "Feed Viewer" } },
      { expect: { templateId: "T2" }, answer: { id: "a1", text: "the user picks a handle" } },
      { expect: { templateId: "T3", target: "a1" }, answer: { substrate: "non-data", actor: "user" } },
      { expect: { templateId: "T3.5", target: "a1" }, answer: { mode: "keep-as-one", requirements: [{ id: "r1", description: "pick a handle" }] } },
      { expect: { templateId: "T4", target: "r1" }, answer: { description: "pick a handle" } },
      { expect: { templateId: "T2" }, answer: { id: "a2", text: "the app shows that account's posts" } },
      { expect: { templateId: "T3", target: "a2" }, answer: { substrate: "data", actor: "app" } },
      { expect: { templateId: "T3.5", target: "a2" }, answer: { mode: "keep-as-one", requirements: [{ id: "r2", description: "see the posts" }] } },
      { expect: { templateId: "T5", target: "r2" }, answer: { description: "see the posts" } },
      {
        expect: { templateId: "T6", target: "r2" },
        answer: { choice: "already-on-network", typeId: "dt-post", name: "post", nsid: "app.bsky.feed.post" },
      },
      { expect: { templateId: "T6", target: "r2" }, answer: { choice: "nothing-else", readFrom: "network" } },
      {
        expect: { templateId: "T16", target: "r2" },
        answer: {
          readId: "read-posts",
          returns: { dataTypeId: "dt-post", list: true },
          answeredBy: { contract: "external", servedBy: "did:web:api.bsky.app", method: "app.bsky.feed.getAuthorFeed" },
        },
      },
      { expect: { templateId: "T2" }, answer: { done: true } },
    ];

    const T12_OPEN = { realization: "open", description: "a handle input", acceptAsTerminal: true };
    const T12_LIST = {
      realization: "componentType",
      componentType: "list",
      lexiconFieldPicks: [{ dataTypeId: "dt-post", fields: [{ name: "text", type: "text", required: true }], cardinality: "collection" }],
    };

    /** Group r1 and r2 with `groups`, answer both T12s, and return the question then on the floor and the input component's id. */
    function afterGrouping(groups: unknown[]): { next: { templateId: string | undefined; target: string | undefined }; inputId: string | undefined } {
      const session = DriverSession.start();
      drive(session, TO_T15);
      const q = session.question();
      expect({ templateId: q?.templateId, target: q?.target }).toEqual({ templateId: "T15", target: "r1" });
      const grouped = session.answer({ groups });
      expect(grouped.accepted, JSON.stringify(grouped)).toBe(true);
      const components: Doc[] = session.state().snapshot.doc.components;
      const idOf = (rid: string): string | undefined =>
        components.find((c) => JSON.stringify(c.bindings?.requirementIds) === JSON.stringify([rid]))?.id;
      const inputId = idOf("r1");
      const feedId = idOf("r2");
      for (const target of [inputId, feedId]) {
        const t12 = session.question();
        expect({ templateId: t12?.templateId, target: t12?.target }).toEqual({ templateId: "T12", target });
        const realized = session.answer(target === inputId ? T12_OPEN : T12_LIST);
        expect(realized.accepted, JSON.stringify(realized)).toBe(true);
      }
      const next = session.question();
      return { next: { templateId: next?.templateId, target: next?.target }, inputId };
    }

    it("a two-linked T15 answer without component ids is followed by T11 at the input component, as the same answer with ids is", () => {
      const withIds = afterGrouping([
        { componentId: "c-input", name: "handle input", requirementIds: ["r1"] },
        { componentId: "c-feed", name: "feed", requirementIds: ["r2"] },
      ]);
      expect(withIds.inputId).toBe("c-input");
      expect(withIds.next).toEqual({ templateId: "T11", target: "c-input" });

      const withoutIds = afterGrouping([
        { name: "handle input", requirementIds: ["r1"] },
        { name: "feed", requirementIds: ["r2"] },
      ]);
      expect(withoutIds.inputId, "the input component has an id of a component's form").toMatch(FORM.component);
      expect(withoutIds.next).toEqual({ templateId: "T11", target: withoutIds.inputId });
    });
  });

  it("two fresh sessions given the same answers, none carrying an id, hold equal documents", () => {
    const answers: { templateId: TemplateId; answer: unknown }[] = [
      { templateId: "T0", answer: { fit: "core" } },
      { templateId: "T1", answer: { archetype: "do-led", name: "Reading Log" } },
      { templateId: "T2", answer: { text: "I want to record each book I finish" } },
      { templateId: "T3", answer: { substrate: "data", actor: "user" } },
      { templateId: "T3.5", answer: { mode: "keep-as-one", requirements: [{ description: "record a finished book" }] } },
      { templateId: "T4", answer: { description: "record a book I have finished" } },
      { templateId: "T6", answer: { choice: "new" } },
      { templateId: "T7", answer: { several: true } },
      { templateId: "T8", answer: { name: "book" } },
      { templateId: "T9", answer: { fieldName: "title", required: true, fieldType: "text" } },
      { templateId: "T17", answer: { kind: "manual" } },
      { templateId: "T9", answer: { done: true } },
      { templateId: "T6", answer: { choice: "nothing-else" } },
      { templateId: "T2", answer: { text: "I want to see the books I finished this year" } },
    ];
    const run = (): Doc => {
      const session = DriverSession.start();
      for (const { templateId, answer } of answers) {
        expect(session.question()?.templateId).toBe(templateId);
        const result = session.answer(answer);
        expect(result.accepted, `${templateId}: ${JSON.stringify(result)}`).toBe(true);
      }
      return session.state().snapshot.doc;
    };
    const first = run();
    const second = run();
    expect(first.answers).toHaveLength(2);
    expect(second).toEqual(first);
  });
});

// Reading: the user looks at none of these conditions, only at the reviewer's result line
// (under 50 words); the code is reference.
