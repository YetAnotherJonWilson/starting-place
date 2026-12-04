/**
 * Changing and deleting items on the map (task E), the parts that live outside the page: the
 * "came from" links and the trace from a selected item, the sentence each item speaks, the
 * delete confirm's words from the engine's trial run, the inline forms' changed documents
 * through the engine's door, the reopened realization card's new look, and the data type
 * form's draft, checks and Save.
 */

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { handIn, incomplete, openDocument, previewHandIn, previewRemove, type ItemRef } from "../engine/door";
import { Engine, type EngineSnapshot } from "../engine/engine";
import { stripAnnotations } from "../engine/replay";
import type { WorkingAppSpec } from "../templates";
import { confirmWords } from "./delete";
import { checkDraft, documentWith, draftOf, newField, renamesOf, setKind, setTogether, typeOf } from "./forms/data-type-draft";
import { changedDocument } from "./forms/inline";
import { withLook, withoutLook } from "./forms/look";
import { spokenConnections, traced, traceLinks, itemKey } from "./map/trace-graph";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const grocerySnapshot = (): EngineSnapshot => JSON.parse(readFileSync(resolve(root, "e2e/states/e-grocery-done.state.json"), "utf8")) as EngineSnapshot;
const grocery = (): Engine => Engine.load(grocerySnapshot());
const fixture = (file: string): Engine =>
  openDocument(stripAnnotations(JSON.parse(readFileSync(resolve(root, "fixtures", `${file}.appspec.json`), "utf8"))) as WorkingAppSpec);
const copy = (doc: WorkingAppSpec): WorkingAppSpec => JSON.parse(JSON.stringify(doc)) as WorkingAppSpec;

describe("the trace from a selected item", () => {
  it("follows what came from it and what it came from, as far as each goes", () => {
    const doc = grocery().doc;
    const { links, lit } = traced(doc, { kind: "requirement", id: "r2" });
    expect(links.map((l) => `${itemKey(l.from)}>${itemKey(l.to)}`).sort()).toEqual(
      [
        "answer:a2>requirement:r2",
        "requirement:r2>dataType:dt1",
        "requirement:r2>component:c2",
        "requirement:r2>component:c3",
        "component:c2>view:v2",
        "component:c3>view:v1",
      ].sort(),
    );
    expect(lit.map(itemKey).sort()).toEqual(["answer:a2", "component:c2", "component:c3", "dataType:dt1", "view:v1", "view:v2"]);
  });

  it("an answer's trace runs down to the pages", () => {
    const { lit } = traced(grocery().doc, { kind: "answer", id: "a1" });
    expect(lit.map(itemKey).sort()).toEqual(["component:c1", "dataType:dt1", "requirement:r1", "view:v2"]);
  });

  it("links name only items that are there", () => {
    const doc = copy(grocery().doc);
    doc.views[1]!.componentIds.push("c-gone");
    expect(traceLinks(doc).some((l) => l.from.id === "c-gone")).toBe(false);
  });

  it("each item says its kind and its connections", () => {
    const doc = grocery().doc;
    expect(spokenConnections(doc, { kind: "component", id: "c2" })).toBe("component, in the view “Home”, came from the requirement “what is on my list”");
    expect(spokenConnections(doc, { kind: "requirement", id: "r1" })).toBe(
      "requirement, came from the answer “Add items to my grocery list”, uses “Grocery item”, built by “Add an item to my list”",
    );
    expect(spokenConnections(doc, { kind: "view", id: "v2" })).toBe("page, holds “Add an item to my list” and “What is on my list”");
  });
});

describe("the delete confirm's words", () => {
  const words = (item: ItemRef & { kind: "answer" | "requirement" | "dataType" | "component" | "view" }): { ask: string; line: string } => {
    const engine = grocery();
    return confirmWords(engine.doc, item, previewRemove(engine, item));
  };

  it("an answer names the requirements that go with it, and what is left marked", () => {
    expect(words({ kind: "answer", id: "a2" })).toEqual({
      ask: "Delete this answer and its 1 requirement (“what is on my list”)?",
      line: "Marked incomplete: “What is on my list” will have no requirement; “Grocery item details” will have no requirement. Nothing else is removed.",
    });
  });

  it("a requirement names the answer it leaves with none", () => {
    expect(words({ kind: "requirement", id: "r2" }).line).toBe(
      "Marked incomplete: “See what is on my list” will have no requirement; “What is on my list” will have no requirement; “Grocery item details” will have no requirement. Nothing else is removed.",
    );
  });

  it("an item nothing depends on says so", () => {
    expect(words({ kind: "component", id: "c2" })).toEqual({ ask: "Delete this component, “What is on my list”?", line: "Nothing depends on it." });
  });

  it("a page names the components it leaves on none", () => {
    expect(words({ kind: "view", id: "v2" })).toEqual({
      ask: "Delete this view, “Home”?",
      line: "Marked incomplete: “Add an item to my list” will be in no view; “What is on my list” will be in no view. Nothing else is removed.",
    });
  });
});

describe("the inline forms", () => {
  it("an answer's new words go in through the door", () => {
    const engine = grocery();
    handIn(engine, changedDocument(engine.doc, { kind: "answer", id: "a1" }, "  Add things to my list "));
    expect(engine.doc.answers[0]!.text).toBe("Add things to my list");
  });

  it("a requirement's kind between two kinds with saved information keeps its data", () => {
    const engine = grocery();
    const doc = changedDocument(engine.doc, { kind: "requirement", id: "r2" }, "what is on my list", "do-data");
    expect(doc.requirements[1]).toMatchObject({ type: "do-data", dataTypeIds: ["dt1"] });
    handIn(engine, doc);
    expect(engine.doc.requirements[1]!.type).toBe("do-data");
  });

  it("a kind with nothing saved drops the requirement's data", () => {
    const doc = changedDocument(grocery().doc, { kind: "requirement", id: "r2" }, "what is on my list", "show");
    expect(doc.requirements[1]!.dataTypeIds).toBeUndefined();
  });

  it("a component renamed to a name in use is refused with the engine's sentence", () => {
    const engine = grocery();
    const doc = changedDocument(engine.doc, { kind: "component", id: "c1" }, "Grocery item details");
    expect(() => handIn(engine, doc)).toThrow("Another component is already called “Grocery item details”. Choose a different name.");
  });

  it("a page renamed keeps everything else", () => {
    const engine = grocery();
    handIn(engine, changedDocument(engine.doc, { kind: "view", id: "v2" }, "My list"));
    expect(engine.doc.views[1]).toEqual({ id: "v2", name: "My list", componentIds: ["c1", "c2"] });
    expect(engine.nextQuestion()).toBeUndefined();
  });
});

describe("changing a component's look", () => {
  it("the realization card starts on the component with no look", () => {
    const doc = withoutLook(grocery().doc, "c1");
    expect(doc.components[0]!.componentType).toBeUndefined();
    expect(doc.components[0]!.origin).toBeUndefined();
  });

  it("the new look is T12's own writing, handed in through the door", () => {
    const engine = grocery();
    const made = withLook(engine.save(), "c3", { realization: "componentType", componentType: "card" });
    if (!("doc" in made)) throw new Error("refused");
    handIn(engine, made.doc);
    expect(engine.doc.components[2]).toMatchObject({ componentType: "card", origin: "first-party" });
  });

  it("an answer T12 refuses comes back as its records", () => {
    const made = withLook(grocery().save(), "c3", { realization: "nothing" });
    expect("problems" in made).toBe(true);
  });
});

describe("the data type's form", () => {
  it("an untouched draft writes the type back as it was", () => {
    for (const file of ["01-grocery-list-single-user", "02-grocery-list-shared", "05-bluesky-feed-viewer"]) {
      const engine = fixture(file);
      for (const t of engine.doc.dataTypes ?? []) expect(typeOf(t, draftOf(engine.doc, t)), `${file} ${t.id}`).toEqual(t);
    }
  });

  it("the name sentences keep Save off", () => {
    const doc = fixture("01-grocery-list-single-user").doc;
    const draft = draftOf(doc, doc.dataTypes![0]!);
    expect(checkDraft(doc, draft)).toEqual({ fields: new Map(), blocked: false });
    draft.name = "list";
    expect(checkDraft(doc, draft)).toMatchObject({ name: "Another data type is already called “List”. Choose a different name.", blocked: true });
    draft.name = "--";
    expect(checkDraft(doc, draft).name).toBe("A name needs at least one letter or digit.");
    draft.name = "grocery-item";
    const added = newField(draft);
    draft.fields.push(added);
    expect(checkDraft(doc, draft)).toEqual({ fields: new Map(), blocked: true });
    added.name = "Name";
    expect(checkDraft(doc, draft).fields.get(added.key)).toBe("This data type already has a field called “Name”.");
    added.name = "id";
    expect(checkDraft(doc, draft).fields.get(added.key)).toBe("The app builder uses the name “id” for a field of its own. Choose another.");
    added.name = "shops";
    setKind(draft, added, "object-list");
    const [first] = added.details;
    first!.name = "shop";
    const second = newField(draft);
    second.name = "Shop";
    added.details.push(second);
    expect(checkDraft(doc, draft).fields.get(second.key)).toBe("This list already has a detail called “shop”.");
  });

  it("“The same ones” adds the field the app fills in, “Each their own” takes it away", () => {
    const doc = fixture("02-grocery-list-shared").doc;
    const draft = draftOf(doc, doc.dataTypes![0]!);
    expect(draft.together).toBe(true);
    setTogether(draft, "per-record");
    expect(typeOf(doc.dataTypes![0]!, draft).fields.some((f) => f.type === "id")).toBe(false);
    setTogether(draft, "system-id");
    expect(typeOf(doc.dataTypes![0]!, draft).fields.filter((f) => f.type === "id")).toEqual([{ name: "id", type: "id", required: true }]);
  });

  it("a renamed field is carried into the list sorted by it; a removed one is named at Save", () => {
    const engine = fixture("01-grocery-list-single-user");
    const d = copy(engine.doc);
    d.reads = [{ id: "read-items", returns: { dataTypeId: "dt-item", list: true }, orderBy: { field: "name", direction: "asc" } }];
    d.components.find((c) => c.id === "c3")!.bindings.readIds = ["read-items"];
    handIn(engine, d);

    const renamed = draftOf(engine.doc, engine.doc.dataTypes![0]!);
    renamed.fields.find((f) => f.name === "name")!.name = "title";
    expect(renamesOf(renamed)).toEqual([{ dataTypeId: "dt-item", from: "name", to: "title" }]);
    expect(previewHandIn(engine, documentWith(engine.doc, renamed), { renamed: renamesOf(renamed) }).incomplete).toEqual([]);

    const removed = draftOf(engine.doc, engine.doc.dataTypes![0]!);
    removed.fields.splice(removed.fields.findIndex((f) => f.name === "name"), 1);
    const preview = previewHandIn(engine, documentWith(engine.doc, removed), { renamed: renamesOf(removed) });
    expect(preview.incomplete.map((r) => `“${r.name}” ${r.soon}.`)).toEqual(["“items on this list” is sorted by “name”, which you removed."]);
    handIn(engine, documentWith(engine.doc, removed));
    expect(incomplete(engine).map((r) => r.case)).toContain("field-gone");
  });

  it("the created date is a locked row: shown, never renamed, kept at Save", () => {
    const engine = fixture("01-grocery-list-single-user");
    const draft = draftOf(engine.doc, engine.doc.dataTypes![0]!);
    const created = draft.fields.find((f) => f.name === "createdAt")!;
    expect(created.locked).toEqual({ name: "createdAt", type: "created", required: true });
    expect(renamesOf(draft)).toEqual([]);
    expect(documentWith(engine.doc, draft).dataTypes![0]!.fields[0]).toEqual({ name: "createdAt", type: "created", required: true });
  });

  it("a file kept as a link is a text field", () => {
    const engine = grocery();
    const draft = draftOf(engine.doc, engine.doc.dataTypes![0]!);
    const f = newField(draft);
    f.name = "photo";
    setKind(draft, f, "file");
    draft.fields.push(f);
    expect(typeOf(engine.doc.dataTypes![0]!, draft).fields.at(-1)).toEqual({ name: "photo", type: "blob", required: false });
    f.store = "link";
    expect(typeOf(engine.doc.dataTypes![0]!, draft).fields.at(-1)).toEqual({ name: "photo", type: "text", required: false });
  });
});
