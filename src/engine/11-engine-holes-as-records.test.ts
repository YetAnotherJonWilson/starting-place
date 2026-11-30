/**
 * Task 11's finish line. The engine reports each hole, each thing a working document still
 * lacks before the engine will write the finished AppSpec, as a record: `where: "document"`,
 * the path to the item or slot, and one sentence for a person (`schema/v0.md` § Validity,
 * "The finished AppSpec", in appspec-design; `builder/ui-spec.md` § 3 item 2).
 *
 * Only the conditions that stay true of the tree are tested here. The conditions about the
 * task branch's own changes (which existing tests were edited and how far, none deleted) and
 * the passing of the whole suite, the replay tests among it, and of the type check are the
 * reviewer's.
 *
 * How "a path that reaches" an item is read. The path is the one the schema's line gives,
 * each `[]` filled by the item's position counted from 0. To hold the position, the item
 * with the hole is put after one without, wherever a list allows it.
 *
 * How "gives one hole" is read. Each test starts from `complete()`, a small document with no
 * holes, makes the one change the condition names, and holds the whole list of holes to the
 * one record expected. So a test also fails if the change trips a second hole.
 *
 * The sentences. `SENTENCES` copies the fifteen sentences of the schema's list word for word
 * (the design repo is not read from this one). If a sentence there is changed by a ruling,
 * it is changed here.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { WorkingAppSpec } from "../templates";
import { Engine, Refusal } from "./engine";

/** The fifteen sentences of `schema/v0.md` § Validity, "The finished AppSpec", by number. */
const SENTENCES: Record<number, string> = {
  1: "The app has no name yet.",
  2: "The app has no kind yet.",
  3: "This data type does not say yet whether you keep several of it or just one.",
  4: "This data type is shared with other people, and it does not say yet how their copies of a record are told apart.",
  5: "This component does not say yet what it shows or how.",
  6: "This field offers a choice, and it has no choices yet.",
  7: "This field holds a list of smaller records, and they have no fields yet.",
  8: "This component passes the selected item to another component, and it does not say yet which of that component's inputs the item fills.",
  9: "This component is described in words only, and you have not accepted it as it stands yet.",
  10: "This requirement changes or shows data, and no data is attached to it yet.",
  11: "This data type has no fields yet.",
  12: "This data type is set to ask you about each conflict when it is imported again, and no review has been set up for it yet.",
  13: "This checklist does not say yet which field is each row's text and which field its checkbox sets.",
  14: "This page has no components yet.",
  15: "The app has no answers yet.",
};

/** The record the schema's line `n` gives for the item at `path`. */
function hole(n: number, path: (string | number)[]) {
  return { where: "document", path, sentence: SENTENCES[n] };
}

/**
 * A small document with no holes: a name, a kind, one answer, one data type with one field,
 * one bound requirement, one realized component and one page holding it.
 */
function complete(): WorkingAppSpec {
  return {
    appspec: "0",
    app: { name: "Notes" },
    archetype: "do-led",
    answers: [{ id: "a1", text: "I want to keep notes." }],
    requirements: [{ id: "r1", type: "do-data", answerIds: ["a1"], description: "add a note", dataTypeIds: ["dt-note"] }],
    dataTypes: [
      { id: "dt-note", name: "Note", cardinality: "collection", source: "new", fields: [{ name: "title", type: "text", required: true }] },
    ],
    components: [
      { id: "c-notes", name: "notes", bindings: { requirementIds: ["r1"], dataTypeIds: ["dt-note"] }, componentType: "form" },
    ],
    views: [{ id: "v-home", name: "home", componentIds: ["c-notes"] }],
  };
}

/** One more data type with one field, to stand before the type a test is about. */
function plainType(id: string) {
  return { id, name: id, cardinality: "collection" as const, source: "new" as const, fields: [{ name: "title", type: "text" as const, required: true }] };
}

function engineFor(doc: WorkingAppSpec): Engine {
  return Engine.load({
    doc,
    session: { pendingClassifications: [], answerZero: [], skippedData: [], asked: [], generationRequested: false },
    worklist: { items: [], seqCounter: 0 },
  });
}

/** The engine's holes for `doc`, held as plain values so the test reads the records. */
function holesOf(doc: WorkingAppSpec): readonly unknown[] {
  return engineFor(doc).holes();
}

describe("task 11: each hole is a record with its path and the schema's sentence", () => {
  it("the starting document complete() has no holes", () => {
    expect(holesOf(complete())).toEqual([]);
  });

  it("a fresh engine reports three holes, at app, archetype and answers", () => {
    const holes: readonly unknown[] = Engine.start().holes();
    expect(holes).toHaveLength(3);
    expect(holes).toEqual(expect.arrayContaining([hole(1, ["app"]), hole(2, ["archetype"]), hole(15, ["answers"])]));
  });

  it("a data type without cardinality gives one hole at that type's cardinality", () => {
    const doc = complete();
    doc.dataTypes = [...doc.dataTypes!, { id: "dt-tag", name: "Tag", source: "new", fields: [{ name: "label", type: "text", required: true }] }];
    expect(holesOf(doc)).toEqual([hole(3, ["dataTypes", 1, "cardinality"])]);
  });

  it("a written type read from beyond the person's own records with no mergeIdentity gives one hole there; under an external contract none", () => {
    const shared = (answeredBy: { contract: "declared" } | { contract: "external"; servedBy: string; method: string }) => {
      const doc = complete();
      doc.dataTypes = [plainType("dt-other"), ...doc.dataTypes!];
      doc.reads = [{ id: "read-notes", returns: { dataTypeId: "dt-note", list: true }, from: "network", answeredBy }];
      return doc;
    };
    expect(holesOf(shared({ contract: "declared" }))).toEqual([hole(4, ["dataTypes", 1, "mergeIdentity"])]);
    expect(holesOf(shared({ contract: "external", servedBy: "did:web:api.example", method: "com.example.getNotes" }))).toEqual([]);
  });

  it("a component with none of componentType, inlayComponentRef and contentNodes gives one hole at that component; a realized one gives none", () => {
    const doc = complete();
    doc.components.push({ id: "c-bare", name: "bare", bindings: {} });
    doc.views[0]!.componentIds.push("c-bare");
    expect(holesOf(doc)).toEqual([hole(5, ["components", 1])]);
    for (const realization of [
      { componentType: "text" as const },
      { inlayComponentRef: "at://did:web:inlay.example/com.example.component/x" },
      { contentNodes: [{ type: "paragraph" as const, text: "Hello." }] },
    ]) {
      const realized = complete();
      realized.components.push({ id: "c-bare", name: "bare", bindings: {}, ...realization });
      realized.views[0]!.componentIds.push("c-bare");
      expect(holesOf(realized)).toEqual([]);
    }
  });

  it("an enum field with an empty values list gives one hole at that list", () => {
    const doc = complete();
    doc.dataTypes![0]!.fields.push({ name: "status", type: "enum", required: true, values: [] });
    expect(holesOf(doc)).toEqual([hole(6, ["dataTypes", 0, "fields", 1, "values"])]);
  });

  it("an object-list field with an empty fields list gives one hole at that list", () => {
    const doc = complete();
    doc.dataTypes![0]!.fields.push({ name: "steps", type: "object-list", required: false, fields: [] });
    expect(holesOf(doc)).toEqual([hole(7, ["dataTypes", 0, "fields", 1, "fields"])]);
  });

  describe("a bare parameterizes edge", () => {
    /** A picker (bare edge to `target`) placed after the form, and the components it may point at. */
    function withEdge(target: string, extra: (doc: WorkingAppSpec) => void): WorkingAppSpec {
      const doc = complete();
      doc.requirements.push({ id: "r2", type: "do-ui", answerIds: ["a1"], description: "pick a note" });
      doc.components.push({ id: "c-picker", name: "picker", bindings: { requirementIds: ["r2"] }, componentType: "list", parameterizes: target });
      doc.views[0]!.componentIds.push("c-picker");
      extra(doc);
      return doc;
    }
    const noteInput = [{ name: "note", type: { dataTypeId: "dt-note" } }];

    it("to a component that declares its own input gives one hole at the edge", () => {
      const doc = withEdge("c-detail", (d) => {
        d.components.push({ id: "c-detail", name: "detail", bindings: {}, componentType: "detail", inputs: noteInput });
        d.views[0]!.componentIds.push("c-detail");
      });
      expect(holesOf(doc)).toEqual([hole(8, ["components", 1, "parameterizes"])]);
    });

    it("to a component whose bound read declares an input gives one hole at the edge", () => {
      const doc = withEdge("c-detail", (d) => {
        d.reads = [{ id: "read-note", returns: { dataTypeId: "dt-note", list: false }, inputs: noteInput }];
        d.components.push({ id: "c-detail", name: "detail", bindings: { readIds: ["read-note"] }, componentType: "detail" });
        d.views[0]!.componentIds.push("c-detail");
      });
      expect(holesOf(doc)).toEqual([hole(8, ["components", 1, "parameterizes"])]);
    });

    it("to a component with no input gives none", () => {
      const doc = withEdge("c-detail", (d) => {
        d.components.push({ id: "c-detail", name: "detail", bindings: {}, componentType: "detail" });
        d.views[0]!.componentIds.push("c-detail");
      });
      expect(holesOf(doc)).toEqual([]);
    });

    it("to a view gives none", () => {
      const doc = withEdge("v-note", (d) => {
        d.components.push({ id: "c-detail", name: "detail", bindings: {}, componentType: "detail" });
        d.views.push({ id: "v-note", name: "note", componentIds: ["c-detail"] });
      });
      expect(holesOf(doc)).toEqual([]);
    });
  });

  it("an open component with no acceptedAsTerminal gives one hole there; accepted, none", () => {
    const doc = complete();
    doc.components.push({ id: "c-timer", name: "timer", bindings: {}, componentType: "open", openDescription: "a countdown timer" });
    doc.views[0]!.componentIds.push("c-timer");
    expect(holesOf(doc)).toEqual([hole(9, ["components", 1, "acceptedAsTerminal"])]);
    doc.components[1]!.acceptedAsTerminal = true;
    expect(holesOf(doc)).toEqual([]);
  });

  describe("a do-data or read requirement with no data attached", () => {
    function withRequirements(r2: Record<string, unknown>, r3: Record<string, unknown>): WorkingAppSpec {
      const doc = complete();
      doc.requirements.push(
        { id: "r2", type: "do-data", answerIds: ["a1"], description: "tag a note", ...r2 },
        { id: "r3", type: "read", answerIds: ["a1"], description: "see the notes", ...r3 },
      );
      return doc;
    }

    it("each gives one hole at that requirement", () => {
      expect(holesOf(withRequirements({}, {}))).toEqual([hole(10, ["requirements", 1]), hole(10, ["requirements", 2])]);
    });

    it("with dataTypeIds, with readIds, or marked implicit, gives none", () => {
      expect(holesOf(withRequirements({ dataTypeIds: ["dt-note"] }, { dataTypeIds: ["dt-note"] }))).toEqual([]);
      const viaRead = withRequirements({ readIds: ["read-notes"] }, { readIds: ["read-notes"] });
      viaRead.reads = [{ id: "read-notes", returns: { dataTypeId: "dt-note", list: true } }];
      expect(holesOf(viaRead)).toEqual([]);
      expect(holesOf(withRequirements({ realization: "implicit" }, { realization: "implicit" }))).toEqual([]);
    });

    it("a bare show or do-ui requirement gives none", () => {
      const doc = complete();
      doc.requirements.push(
        { id: "r2", type: "show", answerIds: ["a1"], description: "show a welcome" },
        { id: "r3", type: "do-ui", answerIds: ["a1"], description: "switch the theme" },
      );
      expect(holesOf(doc)).toEqual([]);
    });
  });

  it("a data type whose fields is an empty list gives one hole at its fields, new or adopted; one field gives none", () => {
    const newType = complete();
    newType.dataTypes = [plainType("dt-other"), { id: "dt-empty", name: "Empty", cardinality: "collection", source: "new", fields: [] }];
    expect(holesOf(newType)).toEqual([hole(11, ["dataTypes", 1, "fields"])]);
    const adopted = complete();
    adopted.dataTypes = [
      plainType("dt-other"),
      { id: "dt-post", name: "Post", cardinality: "collection", source: "existing-lexicon", lexicon: { nsid: "app.bsky.feed.post" }, fields: [] },
    ];
    expect(holesOf(adopted)).toEqual([hole(11, ["dataTypes", 1, "fields"])]);
    adopted.dataTypes[1]!.fields.push({ name: "text", type: "text", required: true });
    expect(holesOf(adopted)).toEqual([]);
  });

  describe("an origin set to ask about conflicts", () => {
    function seeded(onConflict: "ask-user" | "keep-user-edit" | "prefer-source"): WorkingAppSpec {
      const doc = complete();
      doc.dataTypes = [
        plainType("dt-other"),
        {
          ...plainType("dt-recipe"),
          origin: { kind: "seeded", source: { name: "a recipe feed" }, refresh: "recurring", onConflict },
        },
      ];
      return doc;
    }

    it("gives one hole at the type's origin while no record-snapshot field names it, and none once one does", () => {
      const doc = seeded("ask-user");
      expect(holesOf(doc)).toEqual([hole(12, ["dataTypes", 1, "origin"])]);
      doc.dataTypes!.push({
        ...plainType("dt-review"),
        fields: [
          { name: "title", type: "text", required: true },
          { name: "source", type: "record-snapshot", snapshotOf: "dt-recipe", required: false },
        ],
      });
      expect(holesOf(doc)).toEqual([]);
    });

    it("keep-user-edit and prefer-source give none", () => {
      expect(holesOf(seeded("keep-user-edit"))).toEqual([]);
      expect(holesOf(seeded("prefer-source"))).toEqual([]);
    });
  });

  it("a checklist component with no componentConfig gives one hole there; with one, none", () => {
    const doc = complete();
    doc.components.push({ id: "c-list", name: "checklist", bindings: { dataTypeIds: ["dt-note"] }, componentType: "checklist" });
    doc.views[0]!.componentIds.push("c-list");
    expect(holesOf(doc)).toEqual([hole(13, ["components", 1, "componentConfig"])]);
    doc.components[1]!.componentConfig = { labelField: "title", checkedField: "title" };
    expect(holesOf(doc)).toEqual([]);
  });

  it("a view whose componentIds is an empty list gives one hole at that list", () => {
    const doc = complete();
    doc.views.push({ id: "v-empty", name: "empty", componentIds: [] });
    expect(holesOf(doc)).toEqual([hole(14, ["views", 1, "componentIds"])]);
  });

  it("an empty answers list gives one hole at answers, beside app and archetype on a fresh engine", () => {
    const doc = complete();
    doc.answers = [];
    expect(holesOf(doc)).toEqual([hole(15, ["answers"])]);
    const fresh: readonly unknown[] = Engine.start().holes();
    expect(fresh).toEqual(expect.arrayContaining([hole(15, ["answers"]), hole(1, ["app"]), hole(2, ["archetype"])]));
  });

  it("every hole's sentence is the one on its line of the schema: all fifteen in one document", () => {
    const doc: WorkingAppSpec = {
      appspec: "0",
      answers: [],
      requirements: [{ id: "r1", type: "read", answerIds: [], description: "see the notes" }],
      dataTypes: [
        {
          id: "dt-note",
          name: "Note",
          source: "new",
          fields: [
            { name: "status", type: "enum", required: true, values: [] },
            { name: "steps", type: "object-list", required: false, fields: [] },
          ],
          origin: { kind: "seeded", source: { name: "a feed" }, refresh: "recurring", onConflict: "ask-user" },
        },
        { id: "dt-empty", name: "Empty", cardinality: "collection", source: "new", fields: [] },
        { ...plainType("dt-shared") },
      ],
      reads: [{ id: "read-shared", returns: { dataTypeId: "dt-shared", list: true }, from: "network", answeredBy: { contract: "declared" } }],
      components: [
        { id: "c-bare", name: "bare", bindings: {} },
        { id: "c-picker", name: "picker", bindings: {}, componentType: "list", parameterizes: "c-detail" },
        { id: "c-detail", name: "detail", bindings: {}, componentType: "detail", inputs: [{ name: "note", type: { dataTypeId: "dt-note" } }] },
        { id: "c-timer", name: "timer", bindings: {}, componentType: "open", openDescription: "a countdown timer" },
        { id: "c-list", name: "checklist", bindings: {}, componentType: "checklist" },
      ],
      views: [{ id: "v-empty", name: "empty", componentIds: [] }],
    };
    // dt-shared is written by the app, so its network read asks for a merge identity.
    doc.requirements.push({ id: "r2", type: "do-data", answerIds: [], description: "share a note", dataTypeIds: ["dt-shared"] });
    const expected = [
      hole(1, ["app"]),
      hole(2, ["archetype"]),
      hole(3, ["dataTypes", 0, "cardinality"]),
      hole(4, ["dataTypes", 2, "mergeIdentity"]),
      hole(5, ["components", 0]),
      hole(6, ["dataTypes", 0, "fields", 0, "values"]),
      hole(7, ["dataTypes", 0, "fields", 1, "fields"]),
      hole(8, ["components", 1, "parameterizes"]),
      hole(9, ["components", 3, "acceptedAsTerminal"]),
      hole(10, ["requirements", 0]),
      hole(11, ["dataTypes", 1, "fields"]),
      hole(12, ["dataTypes", 0, "origin"]),
      hole(13, ["components", 4, "componentConfig"]),
      hole(14, ["views", 0, "componentIds"]),
      hole(15, ["answers"]),
    ];
    const holes = holesOf(doc);
    expect(holes).toHaveLength(15);
    expect(holes).toEqual(expect.arrayContaining(expected));
  });

  it("emit on a document with holes throws a Refusal carrying the same records", () => {
    for (const engine of [Engine.start(), engineFor({ ...complete(), views: [{ id: "v-empty", name: "empty", componentIds: [] }] })]) {
      let thrown: unknown;
      try {
        engine.emit();
      } catch (e) {
        thrown = e;
      }
      expect(thrown).toBeInstanceOf(Refusal);
      const records: readonly unknown[] = engine.holes();
      expect(records.length).toBeGreaterThan(0);
      expect((thrown as Refusal).problems).toEqual(records);
    }
  });

  it("a document with no holes emits as before", () => {
    const doc = complete();
    expect(engineFor(doc).emit()).toEqual({ ...doc, app: { name: "Notes" } });
    expect(engineFor(doc).emit("did:plc:example")).toEqual({ ...doc, app: { name: "Notes", author: "did:plc:example" } });
    const fixture = JSON.parse(readFileSync(join(__dirname, "../../fixtures/11-personal-site.appspec.json"), "utf8"));
    expect(engineFor(fixture).emit()).toEqual(fixture);
  });
});
