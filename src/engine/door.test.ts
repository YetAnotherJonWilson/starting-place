/**
 * The engine's door (`./door.ts`): opening a document, handing an edited one in, deleting
 * with its preview, forgetting, and the incomplete list with its gate entries.
 */

import { readdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { WorkingAppSpec } from "../templates";
import { Engine, Refusal } from "./engine";
import { handIn, incomplete, openDocument, previewHandIn, previewRemove, remove } from "./door";
import { stripAnnotations } from "./replay";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const fixtureFiles = readdirSync(resolve(root, "fixtures")).filter((f) => f.endsWith(".appspec.json"));
const fixture = (file: string): WorkingAppSpec =>
  stripAnnotations(JSON.parse(readFileSync(resolve(root, "fixtures", file), "utf8"))) as WorkingAppSpec;
const grocery = (): Engine => openDocument(fixture("01-grocery-list-single-user.appspec.json"));
const doc = (e: Engine): WorkingAppSpec => JSON.parse(JSON.stringify(e.doc)) as WorkingAppSpec;
const asked = (e: Engine): string | undefined => {
  const q = e.nextQuestion();
  return q === undefined ? undefined : `${q.templateId}:${q.target ?? ""}`;
};

describe("opening a document alone", () => {
  it.each(fixtureFiles)("%s opens with no question and nothing incomplete", (file) => {
    const engine = openDocument(fixture(file));
    expect(engine.nextQuestion()).toBeUndefined();
    expect(incomplete(engine)).toEqual([]);
    expect(() => engine.emit()).not.toThrow();
  });

  it("a finished document still asks nothing once generation is asked for", () => {
    for (const file of fixtureFiles) {
      const engine = openDocument(fixture(file));
      engine.requestGeneration();
      expect(engine.nextQuestion(), file).toBeUndefined();
    }
  });

  it("a document with a real hole asks about it", () => {
    const d = fixture("01-grocery-list-single-user.appspec.json");
    d.dataTypes![0]!.fields = [];
    expect(asked(openDocument(d))).toBe(`T9:${d.dataTypes![0]!.id}`);
  });

  it("a document that fails the check is refused", () => {
    expect(() => openDocument({ appspec: "0" })).toThrow(Refusal);
  });
});

describe("handing in an edited document", () => {
  it("a refused document changes nothing", () => {
    const engine = grocery();
    const before = engine.save();
    const d = doc(engine);
    (d.requirements[0] as { type: string }).type = "not a kind";
    expect(() => handIn(engine, d)).toThrow(Refusal);
    expect(engine.save()).toEqual(before);
  });

  it("rewording an answer that has requirements asks nothing", () => {
    const engine = grocery();
    const d = doc(engine);
    d.answers[1]!.text = "I keep several lists";
    handIn(engine, d);
    expect(engine.doc.answers[1]!.text).toBe("I keep several lists");
    expect(engine.nextQuestion()).toBeUndefined();
  });

  it("rewording an answer left as a note classifies it again", () => {
    const d = fixture("01-grocery-list-single-user.appspec.json");
    d.answers.push({ id: "a9", text: "maybe share it later" });
    const engine = openDocument(d);
    expect(engine.nextQuestion()).toBeUndefined();
    const edited = doc(engine);
    edited.answers.find((a) => a.id === "a9")!.text = "share it with my partner";
    handIn(engine, edited);
    expect(asked(engine)).toBe("T3:a9");
  });

  it("rewording a requirement asks nothing; changing its kind asks its definition again", () => {
    const engine = grocery();
    const d = doc(engine);
    d.requirements[0]!.description = "add a grocery item";
    handIn(engine, d);
    expect(engine.nextQuestion()).toBeUndefined();
    const again = doc(engine);
    again.requirements.find((r) => r.id === "r5")!.type = "do-ui";
    handIn(engine, again);
    expect(asked(engine)).toBe("T4:r5");
  });

  it("a requirement written by hand is not asked to be worded", () => {
    const engine = grocery();
    const d = doc(engine);
    d.requirements.push({ id: "r9", type: "show", answerIds: ["a3"], description: "show a count" });
    handIn(engine, d);
    // Its wording is settled; what it still needs (a component) is asked.
    expect(asked(engine)).toBe("T15:r9");
  });

  it("a missing item is a deletion, with the cascade", () => {
    const engine = grocery();
    const d = doc(engine);
    d.answers = d.answers.filter((a) => a.id !== "a4");
    handIn(engine, d);
    expect(engine.doc.requirements.some((r) => r.id === "r4")).toBe(false);
  });

  it("a renamed field is carried into the lists that name it", () => {
    const engine = withSortedRead();
    const d = doc(engine);
    d.dataTypes!.find((t) => t.id === "dt-item")!.fields.find((f) => f.name === "name")!.name = "title";
    handIn(engine, d, { renamed: [{ dataTypeId: "dt-item", from: "name", to: "title" }] });
    expect(engine.doc.reads![0]!.orderBy!.field).toBe("title");
    expect(incomplete(engine)).toEqual([]);
  });

  it("an outstanding question about an item no longer there is dropped", () => {
    const d = fixture("01-grocery-list-single-user.appspec.json");
    d.answers.push({ id: "a9", text: "maybe share it later" });
    const engine = openDocument(d);
    const edited = doc(engine);
    edited.answers.find((a) => a.id === "a9")!.text = "share it";
    handIn(engine, edited);
    expect(asked(engine)).toBe("T3:a9");
    const gone = doc(engine);
    gone.answers = gone.answers.filter((a) => a.id !== "a9");
    handIn(engine, gone);
    expect(engine.nextQuestion()).toBeUndefined();
  });
});

/** The grocery list with a read sorting the items by name, bound by the items list. */
function withSortedRead(): Engine {
  const engine = grocery();
  const d = doc(engine);
  d.reads = [{ id: "read-items", returns: { dataTypeId: "dt-item", list: true }, orderBy: { field: "name", direction: "asc" } }];
  d.components.find((c) => c.id === "c3")!.bindings.readIds = ["read-items"];
  handIn(engine, d);
  // The list's binding changed, so whether it opens a detail page is asked again.
  expect(asked(engine)).toBe("T11:c3");
  engine.answer({ species: "drill-down", open: false });
  expect(engine.nextQuestion()).toBeUndefined();
  return engine;
}

describe("deleting an item", () => {
  it("an answer takes the requirements it alone was said from", () => {
    const engine = grocery();
    const removed = remove(engine, { kind: "answer", id: "a3" });
    expect(removed).toEqual([
      { kind: "answer", id: "a3" },
      { kind: "requirement", id: "r3" },
      { kind: "requirement", id: "r5" },
    ]);
    expect(engine.doc.requirements.map((r) => r.id)).toEqual(["r1", "r2", "r4"]);
    // The components that built them stay, marked.
    const cases = incomplete(engine).map((r) => `${r.case}:${r.item.id}`);
    expect(cases).toContain("requirement-gone:c1");
    expect(cases).toContain("requirement-gone:c4");
  });

  it("the first answer is refused, and so is an item that is not there", () => {
    const engine = grocery();
    expect(() => remove(engine, { kind: "answer", id: "a1" })).toThrow(Refusal);
    expect(() => remove(engine, { kind: "view", id: "v9" })).toThrow(Refusal);
  });

  it("an answer's last requirement deleted leaves the answer, and brings its classification back", () => {
    const engine = grocery();
    remove(engine, { kind: "requirement", id: "r4" });
    expect(engine.doc.answers.some((a) => a.id === "a4")).toBe(true);
    expect(incomplete(engine).map((r) => `${r.case}:${r.item.id}`)).toContain("not-a-requirement:a4");
    expect(asked(engine)).toBe("T3:a4");
  });

  it("a data type leaves its requirements, which ask for their data again, built or not", () => {
    const d = fixture("01-grocery-list-single-user.appspec.json");
    d.requirements.push({ id: "r9", type: "read", answerIds: ["a4"], description: "see the items again", dataTypeIds: ["dt-item"] });
    const engine = openDocument(d);
    // r1 and r4 are built, by components left with no data type (build-log entry 36);
    // r9 is built by nothing. Each is asked, the first entered first.
    remove(engine, { kind: "dataType", id: "dt-item" });
    expect(engine.doc.requirements.find((r) => r.id === "r9")!.dataTypeIds).toBeUndefined();
    expect(asked(engine)).toBe("T6:r1");
    expect(engine.pending.filter((p) => p.templateId === "T6").map((p) => p.target)).toEqual(["r4", "r9"]);
    const cases = incomplete(engine).map((r) => `${r.case}:${r.item.id}`);
    expect(cases).toContain("type-gone:c3");
    expect(cases).toContain("type-gone:c2");
    expect(() => engine.emit()).toThrow(Refusal);
  });

  it("a component leaves every view's list and empties its slot in a layout", () => {
    const engine = grocery();
    const d = doc(engine);
    d.views[1]!.layout = {
      desktop: [[{ componentId: "c3" }, { componentId: "c2" }]],
      tablet: [[{ componentId: "c3" }], [{ componentId: "c2" }]],
      mobile: [[{ componentId: "c3" }], [{ componentId: "c2" }]],
    };
    handIn(engine, d);
    remove(engine, { kind: "component", id: "c2" });
    expect(engine.doc.views[1]!.componentIds).toEqual(["c3"]);
    expect(engine.doc.views[1]!.layout!.desktop).toEqual([[{ componentId: "c3" }, {}]]);
    expect(incomplete(engine).map((r) => `${r.case}:${r.item.id}`)).toContain("not-built:r1");
  });
});

describe("the trial run before a change", () => {
  it("a deletion's preview names what goes and what is newly incomplete, and changes nothing", () => {
    const engine = grocery();
    const before = engine.save();
    const preview = previewRemove(engine, { kind: "answer", id: "a3" });
    expect(engine.save()).toEqual(before);
    expect(preview.removed.map((r) => r.id)).toEqual(["a3", "r3", "r5"]);
    expect(preview.incomplete.map((r) => [r.name, r.soon])).toEqual([
      ["picker heading", "will have no requirement"],
      ["list picker", "will have no requirement"],
    ]);
  });

  it("a deletion nothing depends on previews nothing new", () => {
    const d = fixture("01-grocery-list-single-user.appspec.json");
    d.answers.push({ id: "a9", text: "a note" });
    const engine = openDocument(d);
    expect(previewRemove(engine, { kind: "answer", id: "a9" })).toEqual({ removed: [{ kind: "answer", id: "a9" }], incomplete: [] });
  });

  it("a changed data type's preview names a list sorted by a removed field", () => {
    const engine = withSortedRead();
    const d = doc(engine);
    const item = d.dataTypes!.find((t) => t.id === "dt-item")!;
    item.fields = item.fields.filter((f) => f.name !== "name");
    const preview = previewHandIn(engine, d);
    expect(preview.removed).toEqual([]);
    expect(preview.incomplete).toEqual([
      expect.objectContaining({
        case: "field-gone",
        item: { kind: "component", id: "c3" },
        name: "items on this list",
        soon: "is sorted by “name”, which you removed",
        fix: "Choose another field to sort it by, or stop sorting it.",
      }),
    ]);
    // Save anyway: the working document carries the gone field; emission refuses it.
    handIn(engine, d);
    expect(() => engine.emit()).toThrow(Refusal);
  });
});

describe("the incomplete list", () => {
  it("every record names its item, a sentence, a fix and the confirm's phrase", () => {
    const engine = Engine.start();
    const records = incomplete(engine);
    expect(records.map((r) => r.case)).toEqual(["no-name", "no-kind", "no-answers"]);
    for (const r of records) {
      expect(r.sentence.length).toBeGreaterThan(0);
      expect(r.fix).toMatch(/\.$/);
      expect(r.soon.length).toBeGreaterThan(0);
    }
  });

  it("a data type nothing uses is reported, and the gate removes it", () => {
    const d = fixture("01-grocery-list-single-user.appspec.json");
    d.dataTypes!.push({ id: "dt-spare", name: "Spare", source: "new", cardinality: "collection", fields: [{ name: "note", type: "text", required: false }] });
    const engine = openDocument(d);
    expect(incomplete(engine).map((r) => `${r.case}:${r.item.id}`)).toEqual(["unused-type:dt-spare"]);
    engine.requestGeneration();
    const q = engine.nextQuestion()!;
    expect(`${q.templateId}:${q.target}`).toBe("T19:dt-spare");
    expect(q.choices!.map((c) => c.label)).toEqual(["fix it by hand", "remove it"]);
    engine.answer({ subject: "dangling", action: "remove" });
    expect(engine.doc.dataTypes!.some((t) => t.id === "dt-spare")).toBe(false);
    expect(engine.nextQuestion()).toBeUndefined();
  });

  it("the gate's fix by hand asks again until the item is fixed through the door", () => {
    const d = fixture("01-grocery-list-single-user.appspec.json");
    d.dataTypes!.push({ id: "dt-spare", name: "Spare", source: "new", cardinality: "collection", fields: [{ name: "note", type: "text", required: false }] });
    const engine = openDocument(d);
    engine.requestGeneration();
    engine.nextQuestion();
    engine.answer({ subject: "dangling", action: "fix" });
    expect(asked(engine)).toBe("T19:dt-spare");
    const fixed = doc(engine);
    fixed.requirements.find((r) => r.id === "r1")!.dataTypeIds = ["dt-item", "dt-spare"];
    fixed.components.find((c) => c.id === "c2")!.bindings.dataTypeIds = ["dt-item", "dt-spare"];
    handIn(engine, fixed);
    expect(engine.nextQuestion()).toBeUndefined();
  });

  it("the gate asks about an answer not yet a requirement, and can leave it as a note", () => {
    const d = fixture("01-grocery-list-single-user.appspec.json");
    d.answers.push({ id: "a9", text: "share it later" });
    const engine = openDocument(d);
    // As a classification passed over leaves it: asked, and neither a requirement nor a note.
    engine.session.answerZero.delete("a9");
    engine.session.asked.add("T3:a9");
    expect(incomplete(engine).map((r) => `${r.case}:${r.item.id}`)).toEqual(["not-a-requirement:a9"]);
    engine.requestGeneration();
    const q = engine.nextQuestion()!;
    expect(`${q.templateId}:${q.target}`).toBe("T19:a9");
    expect(q.choices!.map((c) => c.label)).toEqual(["decide now", "leave it as a note", "remove it"]);
    engine.answer({ subject: "answer", action: "note" });
    expect(engine.session.answerZero.has("a9")).toBe(true);
    expect(engine.nextQuestion()).toBeUndefined();
  });

  it("deciding now at the gate brings the classification back", () => {
    const d = fixture("01-grocery-list-single-user.appspec.json");
    d.answers.push({ id: "a9", text: "share it later" });
    const engine = openDocument(d);
    engine.session.answerZero.delete("a9");
    engine.session.asked.add("T3:a9");
    engine.requestGeneration();
    engine.nextQuestion();
    engine.answer({ subject: "answer", action: "decide" });
    expect(asked(engine)).toBe("T3:a9");
  });
});
