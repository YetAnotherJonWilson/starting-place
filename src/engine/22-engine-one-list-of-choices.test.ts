/**
 * Task 22's finish line. A question's choices are one list: each choice an object with its
 * `label`, its `secondLine` when it has one, and its `value` when the piece of the answer
 * it settles is known, that `value` being an object of the answer's own keys
 * (`{ fit: "core" }`, `{ fieldType: "reference", refTarget: "dt1" }`). The values come from
 * the table in the task's Work step 3; the labels are today's strings unless the table
 * gives one. Where every choice of a question has a value, the question refuses an answer
 * that holds none of them, with a record about the answer. The presented question has one
 * `title`; a refusal from the driver carries `problems` and no `error`.
 *
 * The presented question is read here as plain data (as the command-line driver prints
 * it), loosely typed, so this file reads the new form without naming the engine's types.
 *
 * Only the conditions that stay true of the tree are tested here. The conditions about the
 * task branch's own changes (no replay script or fixture edited; existing tests edited only
 * to read the new form, none deleted) are the reviewer's.
 *
 * How the tests reach a question. Two lists of answers run through the real driver from a
 * fresh session: `MAIN` (task 18's reading log) and `BOOKS` (a reading log with two data
 * types, so that the data-type question (T6) and the field question (T9) meet a document
 * with two). `NETWORK` and `RESYNC` (task 18's too) bring up the last two of the 26
 * questions. A step with a `stop` name is where a test takes over. T19 asked about a
 * requirement starts from the saved state the engine's own tests use for the gate
 * (`engine.test.ts`, "the T19 gate"); T19 asked about a view starts from fixture #11 with a
 * page added and the navigation re-offer declined, as in `engine.test.ts`.
 */

import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { runCli } from "../driver/cli";
import { DriverSession, type DriverEvent, type DriverState } from "../driver/driver";
import { catalog, type TemplateId, type WorkingAppSpec } from "../templates";
import { Engine, type EngineSnapshot } from "./engine";
import { loadFixture, stripAnnotations } from "./replay";

// The presented question, the driver's results and its transcript are read as plain JSON.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any;

const plain = (value: unknown): Loose => JSON.parse(JSON.stringify(value)) as Loose;

// ---------------------------------------------------------------------------
// The lists of answers
// ---------------------------------------------------------------------------

type Step =
  | { expect: { templateId: TemplateId; target?: string }; answer: unknown; stop?: string }
  | DriverEvent;

/** Task 18's reading log: one data type with every kind of field, a shared read, two pages, a menu. */
const MAIN: Step[] = [
  { expect: { templateId: "T0" }, answer: { fit: "core" }, stop: "T0" },
  {
    expect: { templateId: "T1" },
    answer: { archetype: "do-led", name: "Reading Log", description: "A log of finished books." },
    stop: "T1",
  },
  { expect: { templateId: "T2" }, answer: { id: "a1", text: "I want to record each book I finish" } },
  { expect: { templateId: "T3", target: "a1" }, answer: { substrate: "data", actor: "user" } },
  {
    expect: { templateId: "T3.5", target: "a1" },
    answer: { mode: "keep-as-one", requirements: [{ id: "r1", description: "record a finished book" }] },
    stop: "T3.5",
  },
  { expect: { templateId: "T4", target: "r1" }, answer: { description: "record a book I have finished" } },
  { expect: { templateId: "T6", target: "r1" }, answer: { choice: "new" } },
  { expect: { templateId: "T7", target: "r1" }, answer: { several: true }, stop: "T7" },
  { expect: { templateId: "T8", target: "r1" }, answer: { id: "dt-book", name: "book" } },
  { expect: { templateId: "T9", target: "dt-book" }, answer: { fieldName: "title", required: true, fieldType: "text" } },
  { expect: { templateId: "T17", target: "dt-book" }, answer: { kind: "manual" }, stop: "T17" },
  { expect: { templateId: "T9", target: "dt-book" }, answer: { fieldName: "shelf", required: true, fieldType: "enum" } },
  { expect: { templateId: "T9-enum", target: "dt-book.shelf" }, answer: { values: ["to read", "reading", "finished"] } },
  { expect: { templateId: "T9", target: "dt-book" }, answer: { fieldName: "cover", required: false, fieldType: "file-media" } },
  { expect: { templateId: "T9-media", target: "cover" }, answer: { storage: "upload", accept: ["image/*"] }, stop: "T9-media" },
  { expect: { templateId: "T9", target: "dt-book" }, answer: { fieldName: "quotes", required: false, fieldType: "object-list" } },
  {
    expect: { templateId: "T9-object", target: "dt-book.quotes" },
    answer: {
      fields: [
        { name: "text", type: "text", required: true },
        { name: "page", type: "number", required: false },
      ],
    },
  },
  { expect: { templateId: "T9", target: "dt-book" }, answer: { fieldName: "catalogId", required: false, fieldType: "external-id" } },
  { expect: { templateId: "T9-external-id", target: "dt-book.catalogId" }, answer: { authorities: ["isbn"] } },
  { expect: { templateId: "T9", target: "dt-book" }, answer: { done: true } },
  { expect: { templateId: "T6", target: "r1" }, answer: { choice: "nothing-else" } },
  { expect: { templateId: "T2" }, answer: { done: true } },
  {
    expect: { templateId: "T15", target: "r1" },
    answer: { groups: [{ componentId: "c-add", name: "add-book form", requirementIds: ["r1"] }] },
  },
  { expect: { templateId: "T12", target: "c-add" }, answer: { realization: "componentType", componentType: "form" }, stop: "T12" },
  {
    expect: { templateId: "T20", target: "c-add" },
    answer: { decision: "keep-default", viewId: "v-add", viewName: "Add a book" },
    stop: "T20",
  },
  { event: "new-line-of-thought" },
  { expect: { templateId: "T2" }, answer: { id: "a2", text: "I want to see the books my reading group has finished" } },
  { expect: { templateId: "T3", target: "a2" }, answer: { substrate: "data", actor: "app" } },
  {
    expect: { templateId: "T3.5", target: "a2" },
    answer: { mode: "keep-as-one", requirements: [{ id: "r2", description: "see the group's books" }] },
  },
  { expect: { templateId: "T5", target: "r2" }, answer: { description: "see the books my reading group has finished" } },
  { expect: { templateId: "T6", target: "r2" }, answer: { choice: "existing", dataTypeId: "dt-book" } },
  { expect: { templateId: "T6", target: "r2" }, answer: { choice: "nothing-else", readFrom: "set" } },
  {
    expect: { templateId: "T13", target: "r2" },
    answer: { readId: "read-group-books", returns: { dataTypeId: "dt-book", list: true }, set: "configured" },
  },
  { expect: { templateId: "T14", target: "dt-book" }, answer: { collaborate: true }, stop: "T14" },
  { expect: { templateId: "T2" }, answer: { done: true } },
  {
    expect: { templateId: "T15", target: "r2" },
    answer: { groups: [{ componentId: "c-list", name: "group books", requirementIds: ["r2"] }] },
  },
  { expect: { templateId: "T12", target: "c-list" }, answer: { realization: "componentType", componentType: "list" } },
  {
    expect: { templateId: "T11", target: "c-list" },
    answer: { species: "drill-down", open: true, detailViewId: "v-book", detailViewName: "One book" },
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
  },
  // The menu is left off every page, so the gate has something to ask about.
  { expect: { templateId: "T20", target: "c-nav" }, answer: { decision: "split", views: [] } },
  { event: "request-generation" },
  {
    expect: { templateId: "T19", target: "c-nav" },
    answer: { subject: "component", action: "remove" },
    stop: "T19 about a component",
  },
];

/** A reading log of books and their authors: the data-type and field questions meet two data types. */
const BOOKS: Step[] = [
  { expect: { templateId: "T0" }, answer: { fit: "core" } },
  { expect: { templateId: "T1" }, answer: { archetype: "do-led", name: "Reading Log" } },
  { expect: { templateId: "T2" }, answer: { id: "a1", text: "I want to record each book I finish and who wrote it" } },
  { expect: { templateId: "T3", target: "a1" }, answer: { substrate: "data", actor: "user" } },
  {
    expect: { templateId: "T3.5", target: "a1" },
    answer: { mode: "keep-as-one", requirements: [{ id: "r1", description: "record a finished book" }] },
  },
  { expect: { templateId: "T4", target: "r1" }, answer: { description: "record a finished book" } },
  { expect: { templateId: "T6", target: "r1" }, answer: { choice: "new" } },
  { expect: { templateId: "T7", target: "r1" }, answer: { several: true } },
  { expect: { templateId: "T8", target: "r1" }, answer: { id: "dt-book", name: "book" } },
  { expect: { templateId: "T9", target: "dt-book" }, answer: { fieldName: "title", required: true, fieldType: "text" } },
  { expect: { templateId: "T17", target: "dt-book" }, answer: { kind: "manual" } },
  { expect: { templateId: "T9", target: "dt-book" }, answer: { done: true } },
  { expect: { templateId: "T6", target: "r1" }, answer: { choice: "new" } },
  { expect: { templateId: "T7", target: "r1" }, answer: { several: true } },
  { expect: { templateId: "T8", target: "r1" }, answer: { id: "dt-author", name: "author" } },
  {
    expect: { templateId: "T9", target: "dt-author" },
    answer: { fieldName: "name", required: true, fieldType: "text" },
    stop: "T9 with two data types",
  },
  { expect: { templateId: "T17", target: "dt-author" }, answer: { kind: "manual" } },
  { expect: { templateId: "T9", target: "dt-author" }, answer: { done: true } },
  {
    expect: { templateId: "T6", target: "r1" },
    answer: { choice: "nothing-else" },
    stop: "T6 with two data types, something attached",
  },
  { expect: { templateId: "T2" }, answer: { id: "a2", text: "I want to keep a list of books to read next" } },
  { expect: { templateId: "T3", target: "a2" }, answer: { substrate: "data", actor: "user" } },
  {
    expect: { templateId: "T3.5", target: "a2" },
    answer: { mode: "keep-as-one", requirements: [{ id: "r2", description: "keep a list of books to read next" }] },
  },
  { expect: { templateId: "T4", target: "r2" }, answer: { description: "keep a list of books to read next" } },
  {
    expect: { templateId: "T6", target: "r2" },
    answer: { choice: "existing", dataTypeId: "dt-book" },
    stop: "T6 with two data types, nothing attached",
  },
];

/** Task 18's book finder: a data type already out on the network, read from everyone (brings up T16). */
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
  },
];

/** Task 18's calendar kept in step with a source (brings up T18). */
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
  },
];

const SCRIPTS: readonly (readonly Step[])[] = [MAIN, BOOKS, NETWORK, RESYNC];

// ---------------------------------------------------------------------------
// Reaching a question
// ---------------------------------------------------------------------------

function expectOnTheFloor(session: DriverSession, expected: { templateId: TemplateId; target?: string }): void {
  const q = session.question();
  expect({ templateId: q?.templateId, target: q?.target }).toEqual({
    templateId: expected.templateId,
    target: expected.target,
  });
}

/** Drive a fresh session through `steps`; `each` sees every question as presented. */
function drive(steps: readonly Step[], each: (q: Loose) => void = () => {}): DriverSession {
  const session = DriverSession.start();
  for (const step of steps) {
    if ("event" in step) {
      expect(session.event(step).accepted, `event ${step.event}`).toBe(true);
      continue;
    }
    expectOnTheFloor(session, step.expect);
    each(plain(session.question()));
    const result = session.answer(step.answer);
    expect(result.accepted, `${step.expect.templateId} ${step.expect.target ?? ""}: ${JSON.stringify(result)}`).toBe(true);
  }
  return session;
}

/** A fresh session driven to the step named `stop`; that question is on the floor. */
function at(stop: string): DriverState {
  for (const script of SCRIPTS) {
    const index = script.findIndex((s) => "stop" in s && s.stop === stop);
    if (index === -1) continue;
    const session = drive(script.slice(0, index));
    const step = script[index] as Extract<Step, { expect: unknown }>;
    expectOnTheFloor(session, step.expect);
    return session.state();
  }
  throw new Error(`no step is named ${stop}`);
}

/** The engine's own gate scenario (`engine.test.ts`, "the T19 gate"): r2 is bound by nothing. */
function gateAboutARequirement(): DriverState {
  const snapshot: EngineSnapshot = {
    doc: {
      appspec: "0",
      app: { name: "Portfolio" },
      archetype: "know-led",
      answers: [{ id: "a1", text: "about me, and credits" }],
      requirements: [
        { id: "r1", type: "show", answerIds: ["a1"], description: "about me" },
        { id: "r2", type: "show", answerIds: ["a1"], description: "see credits" },
      ],
      components: [{ id: "c1", name: "about", bindings: { requirementIds: ["r1"] }, componentType: "card" }],
      views: [{ id: "v1", name: "Home", componentIds: ["c1"] }],
    },
    session: {
      pendingClassifications: [],
      answerZero: [],
      skippedData: [],
      asked: ["T5:r1", "T5:r2", "T15:r2"],
      generationRequested: false,
    },
    worklist: { items: [], seqCounter: 0 },
  };
  const session = DriverSession.load({ status: "active", snapshot, transcript: [] });
  expect(session.event({ event: "request-generation" }).accepted).toBe(true);
  expectOnTheFloor(session, { templateId: "T19", target: "r2" });
  return session.state();
}

/**
 * Fixture #11 (three pages, one menu on all three) with a fourth page added and the
 * navigation re-offer declined (`engine.test.ts`, "navigation waits for placement"): the
 * gate asks about the page nothing reaches.
 */
function gateAboutAView(): DriverState {
  const doc = stripAnnotations(loadFixture("11-personal-site")) as WorkingAppSpec;
  doc.components.push({
    id: "c-follows",
    name: "c-follows",
    bindings: {},
    contentNodes: [{ type: "paragraph", text: "c-follows" }],
    origin: "first-party",
  });
  const engine = Engine.load({
    doc,
    session: {
      pendingClassifications: [],
      answerZero: [],
      skippedData: [],
      asked: ["T5:r1", "T5:r2", "T5:r3"],
      generationRequested: false,
      navViewSet: ["v-home", "v-about", "v-links"],
    },
    worklist: {
      items: [
        { templateId: "T10", seq: 0 },
        { templateId: "T20", target: "c-follows", note: "unassigned", seq: 1 },
      ],
      seqCounter: 2,
    },
  });
  const session = DriverSession.load({ status: "active", snapshot: engine.save(), transcript: [] });
  expectOnTheFloor(session, { templateId: "T20", target: "c-follows" });
  expect(session.answer({ decision: "split", views: [{ id: "v-follows", name: "Follows", componentIds: ["c-follows"] }] }).accepted).toBe(true);
  expectOnTheFloor(session, { templateId: "T10" });
  expect(session.answer({ decision: "decline" }).accepted).toBe(true);
  expect(session.event({ event: "request-generation" }).accepted).toBe(true);
  expectOnTheFloor(session, { templateId: "T19", target: "v-follows" });
  return session.state();
}

/** The question on the floor of a saved session, as plain data. */
function floor(state: DriverState): Loose {
  return plain(DriverSession.load(state).question());
}

// ---------------------------------------------------------------------------
// The table (the task's Work step 3)
// ---------------------------------------------------------------------------

interface Offered {
  value: Record<string, unknown>;
  label: string;
  secondLine?: string;
}

const BUILDING_BLOCKS = ["list", "detail", "form", "table", "card", "image", "gallery", "menu", "text", "checklist", "search", "filter", "calendar", "forward-back", "direct"];

interface Row {
  /** The question, and the place it is asked from. */
  name: string;
  templateId: TemplateId;
  state: () => DriverState;
  offered: Offered[];
  /** What an answer needs beside the choice's value to be accepted. */
  rest: (value: Record<string, unknown>) => Record<string, unknown>;
  /** Answers that hold none of the offered values. */
  none: Record<string, unknown>[];
}

const nothingMore = (): Record<string, unknown> => ({});

const ROWS: Row[] = [
  {
    name: "T0",
    templateId: "T0",
    state: () => at("T0"),
    offered: [
      { value: { fit: "core" }, label: "The heart of it" },
      { value: { fit: "one-of-several-parts" }, label: "One of several parts" },
      { value: { fit: "a-small-feature" }, label: "A small feature on the side" },
      { value: { fit: "no-data" }, label: "It keeps no data" },
    ],
    rest: nothingMore,
    none: [{ fit: "zzz" }],
  },
  {
    name: "T1",
    templateId: "T1",
    state: () => at("T1"),
    offered: [
      { value: { archetype: "do-led" }, label: "Mainly something people do", secondLine: "add, tick off, post, book" },
      { value: { archetype: "know-led" }, label: "Mainly something people learn or look up", secondLine: "read, browse, find" },
      { value: { archetype: "mixed" }, label: "Both matter" },
    ],
    rest: () => ({ name: "Reading Log" }),
    none: [{ archetype: "zzz", name: "Reading Log" }],
  },
  {
    name: "T3.5",
    templateId: "T3.5",
    state: () => at("T3.5"),
    offered: [
      { value: { mode: "keep-as-one" }, label: "keep-as-one" },
      { value: { mode: "break-down" }, label: "break-down" },
    ],
    // A break-down needs two pieces, one of them new (ruled 2026-11-27, twelfth).
    rest: (value) =>
      value.mode === "break-down"
        ? {
            requirements: [
              { id: "r1", type: "do-data", description: "record a finished book" },
              { id: "r1b", type: "read", description: "see the books I finished" },
            ],
          }
        : { requirements: [{ id: "r1", description: "record a finished book" }] },
    none: [{ mode: "zzz", requirements: [{ id: "r1", description: "record a finished book" }] }],
  },
  {
    name: "T7",
    templateId: "T7",
    state: () => at("T7"),
    offered: [
      { value: { several: true }, label: "yes" },
      { value: { several: false }, label: "no" },
    ],
    rest: nothingMore,
    none: [{ several: "zzz" }],
  },
  {
    name: "T14",
    templateId: "T14",
    state: () => at("T14"),
    offered: [
      { value: { collaborate: true }, label: "yes — they can each see and update each other's via merge" },
      { value: { collaborate: false }, label: "no — each user's stays separate" },
    ],
    rest: nothingMore,
    none: [{ collaborate: "zzz" }],
  },
  {
    name: "T9-media",
    templateId: "T9-media",
    state: () => at("T9-media"),
    offered: [
      { value: { storage: "upload" }, label: "upload into the app" },
      { value: { storage: "external-link" }, label: "link externally (URL)" },
    ],
    rest: nothingMore,
    none: [{ storage: "zzz" }],
  },
  {
    name: "T20",
    templateId: "T20",
    state: () => at("T20"),
    offered: [
      { value: { decision: "keep-default" }, label: "keep the one-view default" },
      { value: { decision: "split" }, label: "split into views" },
    ],
    rest: (value) =>
      value.decision === "keep-default"
        ? { viewId: "v-add", viewName: "Add a book" }
        : { views: [{ id: "v-add", name: "Add a book", componentIds: ["c-add"] }] },
    none: [{ decision: "zzz", viewId: "v-add", viewName: "Add a book" }],
  },
  {
    name: "T17",
    templateId: "T17",
    state: () => at("T17"),
    offered: [
      { value: { kind: "manual" }, label: "I add them myself (manual — the unmarked default; leave origin absent)" },
      { value: { kind: "seeded" }, label: "seeded from an external source" },
      { value: { kind: "generated" }, label: "generated by an engine" },
      { value: { kind: "community" }, label: "forked from the community" },
    ],
    rest: (value) => (value.kind === "manual" ? {} : { sourceName: "a source" }),
    none: [{ kind: "zzz", sourceName: "a source" }],
  },
  {
    name: "T19 asked about a requirement",
    templateId: "T19",
    state: gateAboutARequirement,
    offered: [
      { value: { subject: "requirement", action: "build" }, label: "build it" },
      { value: { subject: "requirement", action: "remove" }, label: "remove it" },
      { value: { subject: "requirement", action: "already-covered" }, label: "it's already covered (requirements only)" },
    ],
    rest: nothingMore,
    none: [
      { subject: "requirement", action: "zap" },
      { subject: "component", action: "remove" },
    ],
  },
  {
    name: "T19 asked about a component",
    templateId: "T19",
    state: () => at("T19 about a component"),
    offered: [
      { value: { subject: "component", action: "place" }, label: "place it" },
      { value: { subject: "component", action: "remove" }, label: "remove it" },
    ],
    rest: nothingMore,
    none: [
      { subject: "component", action: "zap" },
      { subject: "view", action: "remove" },
      { subject: "requirement", action: "already-covered" },
    ],
  },
  {
    name: "T19 asked about a view",
    templateId: "T19",
    state: gateAboutAView,
    offered: [
      { value: { subject: "view", action: "link" }, label: "link it (views only — re-opens the navigation question)" },
      { value: { subject: "view", action: "remove" }, label: "remove it" },
    ],
    rest: nothingMore,
    none: [
      { subject: "view", action: "zap" },
      { subject: "component", action: "remove" },
    ],
  },
  {
    name: "T6 with two data types, nothing attached",
    templateId: "T6",
    state: () => at("T6 with two data types, nothing attached"),
    offered: [
      { value: { choice: "existing", dataTypeId: "dt-book" }, label: "book" },
      { value: { choice: "existing", dataTypeId: "dt-author" }, label: "author" },
      { value: { choice: "new" }, label: "new" },
      { value: { choice: "already-on-network" }, label: "already out on the network" },
    ],
    rest: (value) =>
      value.choice === "already-on-network" ? { typeId: "dt-post", name: "post", nsid: "com.example.post" } : {},
    none: [{ choice: "zzz" }, { choice: "existing", dataTypeId: "dt-ghost" }],
  },
  {
    name: "T6 with two data types, something attached",
    templateId: "T6",
    state: () => at("T6 with two data types, something attached"),
    offered: [
      { value: { choice: "nothing-else" }, label: "nothing else" },
      { value: { choice: "new" }, label: "new" },
      { value: { choice: "already-on-network" }, label: "already out on the network" },
    ],
    rest: (value) =>
      value.choice === "already-on-network" ? { typeId: "dt-post", name: "post", nsid: "com.example.post" } : {},
    // Both types are attached to r1, so neither is offered (roadmap C4, second path step, card 5).
    none: [
      { choice: "zzz" },
      { choice: "existing", dataTypeId: "dt-ghost" },
      { choice: "existing", dataTypeId: "dt-book" },
      { choice: "existing", dataTypeId: "dt-author" },
    ],
  },
  {
    name: "T9 with two data types",
    templateId: "T9",
    state: () => at("T9 with two data types"),
    offered: [
      { value: { fieldType: "text" }, label: "Text" },
      { value: { fieldType: "number" }, label: "Number" },
      { value: { fieldType: "yes-no" }, label: "Yes or no" },
      { value: { fieldType: "date" }, label: "Date" },
      { value: { fieldType: "enum" }, label: "One of a fixed set of values", secondLine: "a status, a category" },
      { value: { fieldType: "file-media" }, label: "A file or picture", secondLine: "uploaded, or a link" },
      { value: { fieldType: "object-list" }, label: "A list of smaller records", secondLine: "each with its own fields" },
      { value: { fieldType: "external-id" }, label: "A reference to an outside catalog", secondLine: "a book, a film, a place" },
      { value: { fieldType: "reference" }, label: "A reference to another data type", secondLine: "one record of another kind, or of this kind" },
      { value: { fieldType: "list-of-reference" }, label: "A list of references to another data type", secondLine: "several such records" },
    ],
    // The ten rows carry no type (`builder/ui-spec.md` § 1 item 15); a reference names it in `refTarget`.
    rest: (value) =>
      value.fieldType === "reference" || value.fieldType === "list-of-reference"
        ? { fieldName: "name", required: true, refTarget: "dt-author" }
        : { fieldName: "name", required: true },
    none: [
      { fieldName: "name", required: true, fieldType: "zzz" },
      { fieldName: "name", required: true, fieldType: "reference", refTarget: "dt-ghost" },
    ],
  },
  {
    name: "T12",
    templateId: "T12",
    state: () => at("T12"),
    offered: [
      ...BUILDING_BLOCKS.map((componentType) => ({
        value: { realization: "componentType", componentType },
        label: componentType,
      })),
      { value: { realization: "inlay" }, label: "an Inlay component (by reference)" },
      {
        value: { realization: "contentNodes" },
        label: "composed content blocks (heading / paragraph / infoBox / image / external-media)",
      },
      { value: { realization: "open" }, label: "something not covered yet (open)" },
    ],
    rest: (value) => {
      if (value.realization === "inlay") return { inlayComponentRef: "at://did:plc:example/community.inlay.component/form", definition: { slots: [] } };
      if (value.realization === "contentNodes") return { contentNodes: [{ type: "paragraph", text: "Add a book" }] };
      if (value.realization === "open") return { description: "a form to add a book", acceptAsTerminal: true };
      return {};
    },
    none: [{ realization: "componentType", componentType: "zap" }, { realization: "zzz" }],
  },
];

/** The answer's own keys, for each question whose choices the table gives values (every arm of its answer type). */
const ANSWER_KEYS: Partial<Record<TemplateId, string[]>> = {
  T0: ["fit"],
  T1: ["archetype", "name", "description"],
  "T3.5": ["mode", "requirements", "attachRequirementIds"],
  T6: ["choice", "dataTypeId", "typeId", "name", "nsid", "readFrom"],
  T7: ["several"],
  T9: ["fieldName", "required", "fieldType", "refTarget", "done"],
  T10: ["decision", "componentId", "name", "nav"],
  "T9-media": ["storage", "accept", "maxSize"],
  T12: [
    "realization", "componentType", "componentConfig", "union", "lexiconFieldPicks", "inputs",
    "inlayComponentRef", "slots", "contentNodes", "description", "acceptAsTerminal",
  ],
  T14: ["collaborate"],
  T17: ["kind", "sourceName", "sourceRef", "derivesFrom", "provenance", "refresh", "onConflict"],
  T19: ["subject", "action"],
  T20: ["decision", "viewId", "viewName", "views"],
};

/** The table's last row: label only, no value. */
const LABEL_ONLY: TemplateId[] = ["T3", "T8", "T9-enum", "T11", "T13", "T15", "T16"];

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

// ---------------------------------------------------------------------------
// Reading what the driver gives back
// ---------------------------------------------------------------------------

/** The answer, given at a fresh copy of the saved session; what the driver returned and the session after. */
function give(state: DriverState, answer: unknown): { result: Loose; session: DriverSession } {
  const session = DriverSession.load(state);
  const result = plain(session.answer(answer));
  return { result, session };
}

function expectAccepted(state: DriverState, answer: unknown): void {
  const { result } = give(state, answer);
  expect(result.accepted, `${JSON.stringify(answer)} is accepted: ${JSON.stringify(result)}`).toBe(true);
}

function expectRefusedAboutTheAnswer(state: DriverState, answer: unknown): void {
  const { result } = give(state, answer);
  const said = JSON.stringify(answer);
  expect(result.accepted, `${said} is refused`).toBe(false);
  expect(Array.isArray(result.problems), `${said}: the refusal carries problems`).toBe(true);
  expect(
    (result.problems as Loose[]).some((p) => p.where === "answer"),
    `${said}: a record is about the answer: ${JSON.stringify(result.problems)}`,
  ).toBe(true);
}

/** Every key named `key` anywhere inside `value`, with the path to it. */
function keysNamed(value: unknown, key: string, path: string[] = []): string[] {
  if (Array.isArray(value)) return value.flatMap((v, i) => keysNamed(v, key, [...path, String(i)]));
  if (!isObject(value)) return [];
  return Object.entries(value).flatMap(([k, v]) => [
    ...(k === key ? [[...path, k].join(".")] : []),
    ...keysNamed(v, key, [...path, k]),
  ]);
}

// ---------------------------------------------------------------------------
// The conditions
// ---------------------------------------------------------------------------

describe("task 22: a question's choices are one list, each with its value and its label", () => {
  it("no template and no presented question has choiceLabels or cardTitle, and no driver refusal has error", () => {
    // The templates, as written (a template whose words depend on the document is read
    // through the questions it presents, below).
    for (const template of catalog) {
      const words = (template as Loose).words;
      if (isObject(words)) {
        expect(Object.keys(words), `${template.id}'s words`).not.toContain("choiceLabels");
        expect(Object.keys(words), `${template.id}'s words`).not.toContain("cardTitle");
      }
      expect(keysNamed(plain(template), "choiceLabels"), `${template.id}`).toEqual([]);
      expect(keysNamed(plain(template), "cardTitle"), `${template.id}`).toEqual([]);
    }

    // Every question the lists of answers bring up, and the two gate questions.
    const presented: Loose[] = [];
    for (const script of SCRIPTS) drive(script, (q) => presented.push(q));
    presented.push(floor(gateAboutARequirement()), floor(gateAboutAView()));
    for (const q of presented) {
      expect(keysNamed(q, "choiceLabels"), `${q.templateId} ${q.target ?? ""}`).toEqual([]);
      expect(keysNamed(q, "cardTitle"), `${q.templateId} ${q.target ?? ""}`).toEqual([]);
    }

    // A refused answer and a refused event, from the driver.
    const session = DriverSession.start();
    const answered = plain(session.answer({ fit: "zzz" }));
    expect(answered.accepted).toBe(false);
    expect(Object.keys(answered)).not.toContain("error");
    const evented = plain(session.event({ event: "revisit-fields", dataTypeId: "dt-ghost" }));
    expect(evented.accepted).toBe(false);
    expect(Object.keys(evented)).not.toContain("error");

    // …and from the command-line driver, whose question carries no choiceLabels or cardTitle either.
    const file = join(mkdtempSync(join(tmpdir(), "wizard-22-")), "session.json");
    const started = JSON.parse(runCli(["start", file]).output) as Loose;
    expect(started.question.templateId).toBe("T0");
    expect(keysNamed(started, "choiceLabels")).toEqual([]);
    expect(keysNamed(started, "cardTitle")).toEqual([]);
    const refusedAnswer = JSON.parse(runCli(["answer", file, JSON.stringify({ fit: "zzz" })]).output) as Loose;
    expect(refusedAnswer.accepted).toBe(false);
    expect(Object.keys(refusedAnswer)).not.toContain("error");
    const refusedEvent = JSON.parse(
      runCli(["event", file, JSON.stringify({ event: "revisit-fields", dataTypeId: "dt-ghost" })]).output,
    ) as Loose;
    expect(refusedEvent.accepted).toBe(false);
    expect(Object.keys(refusedEvent)).not.toContain("error");
  });

  it("for each of the 26 templates, every presented choice is an object with a label, and its value, when present, is an object whose keys are keys of that question's answer", () => {
    const presented: Loose[] = [];
    for (const script of SCRIPTS) drive(script, (q) => presented.push(q));
    for (const row of ROWS) presented.push(floor(row.state()));

    // Every one of the 26 questions is among them.
    const seen = new Set(presented.map((q) => q.templateId as TemplateId));
    expect([...seen].sort()).toEqual(catalog.map((t) => t.id).sort());
    expect(catalog).toHaveLength(26);

    for (const q of presented) {
      const where = `${q.templateId} ${q.target ?? ""}`;
      if (q.choices === undefined) continue;
      expect(Array.isArray(q.choices), `${where}: choices is a list`).toBe(true);
      for (const choice of q.choices as unknown[]) {
        expect(isObject(choice), `${where}: ${JSON.stringify(choice)} is an object`).toBe(true);
        const c = choice as Loose;
        expect(typeof c.label, `${where}: ${JSON.stringify(choice)} has a label`).toBe("string");
        expect(String(c.label).length, `${where}: ${JSON.stringify(choice)} has a label`).toBeGreaterThan(0);
        if (!("value" in c)) continue;
        // The table's last row gives these seven questions labels only.
        expect(LABEL_ONLY, `${where}: ${JSON.stringify(choice)} has a value, but the table gives none`).not.toContain(q.templateId);
        expect(isObject(c.value), `${where}: the value of ${JSON.stringify(choice)} is an object`).toBe(true);
        const keys = ANSWER_KEYS[q.templateId as TemplateId] ?? [];
        for (const key of Object.keys(c.value)) {
          expect(keys, `${where}: ${key}, in the value of ${JSON.stringify(choice)}, is a key of the answer`).toContain(key);
        }
      }
    }
  });

  describe("each of the table's first twelve questions presents exactly the values the table gives, in its order", () => {
    for (const row of ROWS) {
      it(`${row.name}: presents the table's values, in its order, with their labels`, () => {
        const q = floor(row.state());
        expect(q.templateId).toBe(row.templateId);
        const choices = (q.choices ?? []) as Loose[];
        expect(choices.map((c) => (isObject(c) ? c.value : c))).toEqual(row.offered.map((o) => o.value));
        expect(choices.map((c) => (isObject(c) ? c.label : c))).toEqual(row.offered.map((o) => o.label));
        for (const [i, o] of row.offered.entries()) {
          if (o.secondLine !== undefined) expect(choices[i]?.secondLine, `${o.label}'s second line`).toBe(o.secondLine);
        }
      });
    }
  });

  describe("each of the twelve accepts an answer holding each offered value, and refuses an answer holding none with a record about the answer", () => {
    for (const row of ROWS) {
      it(`${row.name}: accepts each offered value and refuses an answer holding none`, () => {
        const state = row.state();
        const choices = (floor(state).choices ?? []) as Loose[];
        expect(choices.length, "the question offers choices").toBeGreaterThan(0);
        for (const c of choices) {
          expect(isObject(c) && isObject(c.value), `${JSON.stringify(c)} has a value`).toBe(true);
          const value = c.value as Record<string, unknown>;
          expectAccepted(state, { ...row.rest(value), ...value });
        }
        for (const answer of row.none) expectRefusedAboutTheAnswer(state, answer);
      });
    }
  });

  it("T0 accepts {}, and T9 accepts { done: true }, though every choice of each has a value", () => {
    for (const [stop, answer] of [
      ["T0", {}],
      ["T9 with two data types", { done: true }],
    ] as const) {
      const state = at(stop);
      const choices = (floor(state).choices ?? []) as Loose[];
      expect(choices.length).toBeGreaterThan(0);
      for (const c of choices) expect(isObject(c) && isObject(c.value), `${stop}: ${JSON.stringify(c)} has a value`).toBe(true);
      expectAccepted(state, answer);
    }
  });

  it("T0, T1 and T2 present the title their card has today, each of T2's three", () => {
    expect(floor(at("T0")).title).toBe("Before your first app");
    expect(floor(at("T1")).title).toBe("Name and kind");

    const engine = Engine.start();
    engine.nextQuestion();
    engine.answer({ fit: "core" });
    engine.nextQuestion();
    engine.answer({ archetype: "do-led", name: "Groceries" });
    const first = plain(engine.nextQuestion());
    expect(first.templateId).toBe("T2");
    expect(first.title).toBe("The first thing");
    engine.answer({ id: "a1", text: "keep a list of what to buy" });
    expect(engine.nextQuestion()?.templateId).toBe("T3");
    engine.answer({ answerZero: true });
    const reoffer = plain(engine.nextQuestion());
    expect(reoffer.templateId).toBe("T2");
    expect(reoffer.title).toBe("Anything else");
    engine.answer({ done: true });
    expect(engine.nextQuestion()).toBeUndefined();
    engine.newLineOfThought();
    const newLine = plain(engine.nextQuestion());
    expect(newLine.templateId).toBe("T2");
    expect(newLine.title).toBe("Another thing");
  });

  it("a refused answer and a refused event each return problems, and their transcript entry holds problems", () => {
    const session = DriverSession.start();
    const answered = plain(session.answer({ fit: "zzz" }));
    expect(answered.accepted).toBe(false);
    expect(Array.isArray(answered.problems) && answered.problems.length > 0, "the refused answer returns problems").toBe(true);
    expect(Object.keys(answered)).not.toContain("error");

    const evented = plain(session.event({ event: "revisit-fields", dataTypeId: "dt-ghost" }));
    expect(evented.accepted).toBe(false);
    expect(Array.isArray(evented.problems) && evented.problems.length > 0, "the refused event returns problems").toBe(true);
    expect(Object.keys(evented)).not.toContain("error");

    const transcript = session.state().transcript as Loose[];
    const rejected = transcript.find((e) => e.kind === "rejected");
    const eventRejected = transcript.find((e) => e.kind === "event-rejected");
    expect(rejected, "the refused answer's transcript entry").toBeDefined();
    expect(eventRejected, "the refused event's transcript entry").toBeDefined();
    expect(rejected.problems).toEqual(answered.problems);
    expect(Object.keys(rejected)).not.toContain("error");
    expect(eventRejected.problems).toEqual(evented.problems);
    expect(Object.keys(eventRejected)).not.toContain("error");
  });
});

// Reading: the user looks at the table in Work step 3 (the values and labels the ROWS above
// hold, and the eight label-only questions) and the reviewer's result line, about 300 words.
