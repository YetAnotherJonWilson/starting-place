/**
 * Task 23's finish line. A question's refusal says which part of the answer is wrong, and a
 * bug inside a template is not reported as a refusal.
 *
 * Only the conditions that stay true of the tree are tested here. The conditions about the
 * task branch's own changes (no replay script and no fixture edited; existing tests edited
 * only where they expected a template's bug to come back as a refusal) are the reviewer's,
 * and so is comparing each path below with the worker's list.
 *
 * How "the path the worker's list names" is read. The list lives in the task's hand-over,
 * not in the tree, so no test can read it. Each template that refuses in its own code
 * (T10, T11, T12, T13, T15 and T16) is given one answer that its own code refuses with a
 * sentence about one plain part of the answer: a view id, a component id, an input's name,
 * a field name, a data type id. The test holds the record to `where: "answer"`, the sentence
 * the template gave before this task, word for word, and a path that is not empty, leads
 * to a part of the answer that is there, and whose part holds the name the sentence is
 * about. Which of the nested paths that pass this the worker chose is for the reviewer to
 * compare with the list.
 *
 * How the tests reach a question. Each starts from a saved state written as plain data, in
 * the style of `engine.test.ts`, or from fixture #11 as that file does, and answers the
 * questions before it through the real engine.
 */

import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DriverSession } from "../driver/driver";
import { catalogById, type TemplateId, type WorkingAppSpec } from "../templates";
import { Engine, Refusal, type EngineSnapshot } from "./engine";
import { loadFixture, stripAnnotations } from "./replay";

const here = dirname(fileURLToPath(import.meta.url));
const templatesDir = resolve(here, "..", "templates");

/** Dispatch the next question and assert which invocation it is. */
function expectAsk(engine: Engine, templateId: string, target?: string) {
  const q = engine.nextQuestion();
  expect(q, `expected ${templateId}:${target ?? ""} but the engine is quiescent`).toBeDefined();
  expect(`${q!.templateId}:${q!.target ?? ""}`).toBe(`${templateId}:${target ?? ""}`);
  return q!;
}

/** The part of `value` a path leads to, or `undefined` where a step of it is not there. */
function partAt(value: unknown, path: readonly (string | number)[]): unknown {
  let at: unknown = value;
  for (const key of path) {
    if (at === null || typeof at !== "object") return undefined;
    at = (at as Record<string | number, unknown>)[key];
  }
  return at;
}

/**
 * Answer the question on the floor and hold the refusal: one record, about the answer, with
 * the sentence given, and a path that leads into the answer to a part holding `names`.
 */
function expectRefusalAt(engine: Engine, answer: unknown, sentence: string, names: string): void {
  let thrown: unknown;
  try {
    engine.answer(answer);
  } catch (e) {
    thrown = e;
  }
  expect(thrown, "the answer is refused").toBeInstanceOf(Refusal);
  const problems = (thrown as Refusal).problems;
  expect(problems).toHaveLength(1);
  const record = problems[0]!;
  expect(record.where).toBe("answer");
  expect(record.sentence).toBe(sentence);
  expect(record.path.length, `the path of "${sentence}" is not empty`).toBeGreaterThan(0);
  const part = partAt(answer, record.path);
  expect(part, `the path ${JSON.stringify(record.path)} leads to a part of the answer`).toBeDefined();
  expect(JSON.stringify(part), `the part at ${JSON.stringify(record.path)} holds ${names}`).toContain(names);
}

/** A small reviews app: one read requirement, waiting at the data-attach question (T6). */
const reviewsSnapshot: EngineSnapshot = {
  doc: {
    appspec: "0",
    app: { name: "Reviews" },
    archetype: "know-led",
    answers: [{ id: "a1", text: "see all reviews" }],
    requirements: [{ id: "r1", type: "read", answerIds: ["a1"], description: "see all reviews" }],
    dataTypes: [
      {
        id: "dt-review", name: "review", cardinality: "collection", source: "new",
        fields: [{ name: "rating", type: "number", required: true }],
      },
    ],
    components: [],
    views: [],
  },
  session: {
    pendingClassifications: [],
    answerZero: [],
    skippedData: [],
    asked: ["T5:r1", "T17:dt-review"],
    generationRequested: false,
  },
  worklist: { items: [{ templateId: "T6", target: "r1", answerId: "a1", seq: 0 }], seqCounter: 1, chain: "a1" },
};

/** The reviews app, its review type attached to the read, saying where the read draws from. */
function reviewsTo(readFrom: "network" | "set"): Engine {
  const engine = Engine.load(reviewsSnapshot);
  expectAsk(engine, "T6", "r1");
  engine.answer({ choice: "existing", dataTypeId: "dt-review" });
  expectAsk(engine, "T6", "r1");
  engine.answer({ choice: "nothing-else", readFrom });
  return engine;
}

const listGroup = { componentId: "c-list", name: "reviews list", requirementIds: ["r1"] };

describe("task 23: a question's refusal says which part of the answer is wrong, and a bug is not reported as a refusal", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("no file under src/templates throws a plain Error", () => {
    const files = readdirSync(templatesDir).filter((f) => f.endsWith(".ts"));
    expect(files.length).toBeGreaterThan(0);
    const throwing = files.filter((f) => readFileSync(join(templatesDir, f), "utf8").includes("throw new Error"));
    expect(throwing, "files under src/templates holding `throw new Error`").toEqual([]);
  });

  it("the navigation question (T10) refuses a view that does not exist with a record whose path leads to that view in the answer", () => {
    const doc = stripAnnotations(loadFixture("11-personal-site")) as WorkingAppSpec;
    const navOffered = ["v-home", "v-about", "v-links"];
    doc.components.push({ id: "c-follows", name: "c-follows", bindings: {}, contentNodes: [{ type: "paragraph" as const, text: "c-follows" }], origin: "first-party" as const });
    const engine = Engine.load({
      doc,
      session: { pendingClassifications: [], answerZero: [], skippedData: [], asked: ["T5:r1", "T5:r2", "T5:r3"], generationRequested: false, navViewSet: navOffered },
      worklist: {
        items: [
          { templateId: "T10", seq: 0 },
          { templateId: "T20", target: "c-follows", note: "unassigned", seq: 1 },
        ],
        seqCounter: 2,
      },
    });
    expectAsk(engine, "T20", "c-follows");
    engine.answer({ decision: "split", views: [{ id: "v-follows", name: "Follows", componentIds: ["c-follows"] }] });
    expectAsk(engine, "T10");
    expectRefusalAt(
      engine,
      { decision: "customize", nav: { navControlType: "menu", items: [{ viewId: "v-home" }, { viewId: "v-later" }] } },
      "T10: nav names view v-later, which does not exist — a navigation answer names only views that exist (DQ-66)",
      "v-later",
    );
  });

  it("the edge question (T11) refuses a component that does not exist with a record whose path leads to that component's id in the answer", () => {
    const engine = Engine.start();
    expectAsk(engine, "T0");
    engine.answer({ fit: "core" });
    expectAsk(engine, "T1");
    engine.answer({ archetype: "know-led", name: "Feed Viewer" });
    expectAsk(engine, "T2");
    engine.answer({ id: "a1", text: "the user picks a handle" });
    expectAsk(engine, "T3", "a1");
    engine.answer({ substrate: "non-data", actor: "user" });
    expectAsk(engine, "T3.5", "a1");
    engine.answer({ mode: "keep-as-one", requirements: [{ id: "r1", description: "pick a handle" }] });
    expectAsk(engine, "T4", "r1");
    engine.answer({ description: "pick a handle" });
    expectAsk(engine, "T2");
    engine.answer({ done: true });
    expectAsk(engine, "T15", "r1");
    engine.answer({ groups: [{ componentId: "c-input", name: "handle input", requirementIds: ["r1"] }] });
    expectAsk(engine, "T12", "c-input");
    engine.answer({ realization: "open", description: "a handle input", acceptAsTerminal: true });
    expectAsk(engine, "T20", "c-input");
    engine.answer({ decision: "keep-default", viewId: "v1", viewName: "main" });
    engine.newLineOfThought();
    expectAsk(engine, "T2");
    engine.answer({ id: "a2", text: "the app shows that account's posts" });
    expectAsk(engine, "T3", "a2");
    engine.answer({ substrate: "data", actor: "app" });
    expectAsk(engine, "T3.5", "a2");
    engine.answer({ mode: "keep-as-one", requirements: [{ id: "r2", description: "see the posts" }] });
    expectAsk(engine, "T5", "r2");
    engine.answer({ description: "see the posts" });
    expectAsk(engine, "T6", "r2");
    engine.answer({ choice: "already-on-network", typeId: "dt-post", name: "post", nsid: "app.bsky.feed.post" });
    expectAsk(engine, "T6", "r2");
    engine.answer({ choice: "nothing-else", readFrom: "network" });
    expectAsk(engine, "T16", "r2");
    engine.answer({
      readId: "read-posts",
      returns: { dataTypeId: "dt-post", list: true },
      answeredBy: { contract: "external", servedBy: "did:web:api.bsky.app", method: "app.bsky.feed.getAuthorFeed" },
    });
    expectAsk(engine, "T2");
    engine.answer({ done: true });
    expectAsk(engine, "T15", "r2");
    engine.answer({ groups: [{ componentId: "c-feed", name: "feed", requirementIds: ["r2"] }], wire: { inputComponentId: "c-input" } });
    expectAsk(engine, "T12", "c-feed");
    engine.answer({
      realization: "componentType",
      componentType: "list",
      lexiconFieldPicks: [{ dataTypeId: "dt-post", fields: [{ name: "text", type: "text", required: true }], cardinality: "collection" }],
    });
    expectAsk(engine, "T11", "c-input");
    expectRefusalAt(
      engine,
      { species: "input-to-read", readComponentId: "c-nope" },
      "input-to-read: no component c-nope",
      "c-nope",
    );
  });

  it("the realization question (T12) refuses an input named as one of its read's inputs with a record whose path leads to that input in the answer", () => {
    const engine = reviewsTo("network");
    expectAsk(engine, "T15", "r1");
    engine.answer({ groups: [listGroup] });
    expectAsk(engine, "T16", "r1");
    engine.answer({
      readId: "m1", name: "getReviews",
      returns: { dataTypeId: "dt-review", list: true },
      inputs: [{ name: "subject", type: { dataTypeId: "dt-review" } }],
      answeredBy: { contract: "declared" },
    });
    for (let n = 0; n < 12; n++) {
      const q = engine.nextQuestion();
      expect(q, "the realization question comes up").toBeDefined();
      if (q!.templateId === "T12" && q!.target === "c-list") break;
      if (q!.templateId === "T14") engine.answer({ collaborate: false });
      else if (q!.templateId === "T11") engine.answer({ species: "drill-down", open: false });
      else throw new Error(`unexpected ${q!.templateId}:${q!.target ?? ""} before the realization question`);
    }
    expectRefusalAt(
      engine,
      { realization: "componentType", componentType: "list", inputs: [{ name: "subject", type: { dataTypeId: "dt-review" } }] },
      "component c-list: input subject is already an input of a read this component binds — pick another name (the parameter edge resolves names across both)",
      "subject",
    );
  });

  it("the whose-records question (T13) refuses a field its input's type does not have with a record whose path leads to that field in the answer", () => {
    const engine = reviewsTo("set");
    expectAsk(engine, "T15", "r1");
    engine.answer({ groups: [listGroup] });
    expectAsk(engine, "T13", "r1");
    expectRefusalAt(
      engine,
      {
        readId: "m1",
        returns: { dataTypeId: "dt-review", list: true },
        inputs: [{ name: "subject", type: { dataTypeId: "dt-review" } }],
        set: { input: "subject", field: "owner" },
      },
      "data-derived set: dt-review has no field owner",
      "owner",
    );
  });

  it("the grouping question (T15) refuses a narrowing to a type its requirement does not carry with a record whose path leads to that type in the answer", () => {
    const engine = reviewsTo("network");
    expectAsk(engine, "T15", "r1");
    expectRefusalAt(
      engine,
      { groups: [{ ...listGroup, dataTypeIds: ["dt-nope"] }] },
      "T15 group c-list: dataTypeIds [dt-nope] are not carried by its requirements — the narrowing is subset-only (DQ-64)",
      "dt-nope",
    );
  });

  it("the read question (T16) refuses a scope over a type that does not exist with a record whose path leads to that type in the answer", () => {
    const engine = reviewsTo("network");
    expectAsk(engine, "T15", "r1");
    engine.answer({ groups: [listGroup] });
    expectAsk(engine, "T16", "r1");
    expectRefusalAt(
      engine,
      {
        readId: "m1", name: "getReviews",
        returns: { dataTypeId: "dt-review", list: true },
        answeredBy: { contract: "declared" },
        scope: { by: "author", in: { dataTypeId: "dt-block", field: "person" } },
      },
      "scope.in names no data type dt-block",
      "dt-block",
    );
  });

  it("a TypeError thrown by a template while writing comes out of Engine.answer and DriverSession.answer as that TypeError, with the session unchanged", () => {
    const bug = new TypeError("Cannot read properties of undefined (reading 'id')");
    const t6 = catalogById.get("T6" as TemplateId)!;
    vi.spyOn(t6, "mutate").mockImplementation(() => {
      throw bug;
    });
    const answer = { choice: "existing", dataTypeId: "dt-review" };

    const engine = Engine.load(reviewsSnapshot);
    expectAsk(engine, "T6", "r1");
    let fromEngine: unknown;
    try {
      engine.answer(answer);
    } catch (e) {
      fromEngine = e;
    }
    expect(fromEngine, "Engine.answer throws the template's own error").toBe(bug);
    expect(fromEngine).not.toBeInstanceOf(Refusal);

    const session = DriverSession.load({ status: "active", snapshot: reviewsSnapshot, transcript: [] });
    expect(session.question()?.templateId).toBe("T6");
    const before = JSON.stringify(session.state());
    let fromDriver: unknown;
    try {
      session.answer(answer);
    } catch (e) {
      fromDriver = e;
    }
    expect(fromDriver, "DriverSession.answer throws the template's own error").toBe(bug);
    expect(JSON.stringify(session.state()), "the document and the session's bookkeeping are as before").toBe(before);
    const q = session.question();
    expect({ templateId: q?.templateId, target: q?.target }).toEqual({ templateId: "T6", target: "r1" });
  });
});
