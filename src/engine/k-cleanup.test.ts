/**
 * Task K's engine cleanups: a document whose lists are not lists is refused by the check
 * (never a crash on opening), a document from a newer builder is refused with one "newer
 * version" sentence, and a gone field is accepted in every slot that names a field, reported
 * incomplete there, and refused at emission.
 */

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { WorkingAppSpec } from "../templates";
import { emptySession } from "../templates/support";
import { t19, type T19Answer } from "../templates/t19-generation-gate";
import { handIn, incomplete, openDocument, previewHandIn } from "./door";
import { Refusal } from "./engine";
import { danglingProblems, goneFields } from "./incomplete";
import { stripAnnotations } from "./replay";
import { validate } from "./validate";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const fixture = (name: string): WorkingAppSpec =>
  stripAnnotations(JSON.parse(readFileSync(resolve(root, "fixtures", `${name}.appspec.json`), "utf8"))) as WorkingAppSpec;
const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** The refusal `openDocument` throws, or a failure naming what it threw instead. */
function refusalOf(doc: unknown): Refusal {
  try {
    openDocument(doc);
  } catch (e) {
    if (e instanceof Refusal) return e;
    throw new Error(`openDocument threw ${String(e)}, not a refusal`);
  }
  throw new Error("openDocument opened the document");
}

describe("a list that is not a list is refused by the check, never a crash", () => {
  const kinds = ["answers", "requirements", "dataTypes", "reads", "methods", "components", "views"] as const;
  const wrong: [string, unknown][] = [["an object", {}], ["a string", "x"], ["a number", 3], ["null", null]];

  for (const kind of kinds) {
    it.each(wrong)(`the document's ${kind} as %s`, (_what, value) => {
      const doc = { ...fixture("01-grocery-list-single-user"), [kind]: value } as unknown;
      const records = validate(doc);
      expect(records).toContainEqual({ where: "document", path: [kind], sentence: `The document: its ${kind} must be a list.` });
      expect(refusalOf(doc).problems.map((p) => p.path)).toContainEqual([kind]);
    });
  }

  const nested: [string, (d: WorkingAppSpec) => (string | number)[]][] = [
    ["a requirement's answerIds", (d) => ((d.requirements[0] as unknown as Record<string, unknown>).answerIds = {}, ["requirements", 0, "answerIds"])],
    ["a requirement's dataTypeIds", (d) => {
      const i = d.requirements.findIndex((r) => r.dataTypeIds !== undefined);
      (d.requirements[i] as unknown as Record<string, unknown>).dataTypeIds = null;
      return ["requirements", i, "dataTypeIds"];
    }],
    ["a data type's fields", (d) => ((d.dataTypes![0] as unknown as Record<string, unknown>).fields = "x", ["dataTypes", 0, "fields"])],
    ["a component's bindings", (d) => ((d.components[0] as unknown as Record<string, unknown>).bindings = null, ["components", 0, "bindings"])],
    ["a component's requirementIds", (d) => ((d.components[0]!.bindings as unknown as Record<string, unknown>).requirementIds = {}, ["components", 0, "bindings", "requirementIds"])],
    ["a view's componentIds", (d) => ((d.views[0] as unknown as Record<string, unknown>).componentIds = null, ["views", 0, "componentIds"])],
  ];
  it.each(nested)("%s", (_what, change) => {
    const doc = fixture("01-grocery-list-single-user");
    const at = change(doc);
    expect(validate(doc).map((r) => r.path)).toContainEqual(at);
    expect(refusalOf(doc).problems.map((p) => p.path)).toContainEqual(at);
  });
});

describe("a document from a newer builder is refused with one sentence", () => {
  const NEWER = "This app was made by a newer version of the builder, which this one cannot open.";

  it.each(["1", "2", "10"])("appspec %s", (appspec) => {
    // Its other slots may follow rules this builder does not know; they are not reported.
    const doc = { ...fixture("01-grocery-list-single-user"), appspec, components: {} };
    expect(validate(doc)).toEqual([{ where: "document", path: ["appspec"], sentence: NEWER }]);
    expect(refusalOf(doc).problems).toEqual([{ where: "document", path: ["appspec"], sentence: NEWER }]);
  });

  it("a number that is not newer keeps the check's sentence", () => {
    for (const appspec of ["x", "0.1", "", "-1"]) {
      const sentences = validate({ ...fixture("01-grocery-list-single-user"), appspec }).map((r) => r.sentence);
      expect(sentences, appspec).toEqual([`The document has appspec “${appspec}”; it must be "0".`]);
    }
    expect(validate(fixture("01-grocery-list-single-user"))).toEqual([]);
  });
});

/**
 * The shared grocery list, with a field on the list type for each slot that names a field:
 * `owner` gives a read its people, `parent` and `child` are its follow and its reciprocal,
 * and the item's `status` gives a picker its choices as well as the checklist its checkbox.
 */
function shared(): WorkingAppSpec {
  const d = fixture("02-grocery-list-shared");
  const list = d.dataTypes!.find((t) => t.id === "dt-list")!;
  list.fields.push(
    { name: "owner", type: "text", required: false },
    { name: "parent", type: "reference", refTarget: "dt-list", required: false },
    { name: "child", type: "reference", refTarget: "dt-list", required: false },
  );
  d.reads!.push(
    {
      id: "read-owners",
      returns: { dataTypeId: "dt-item", list: true },
      inputs: [{ name: "list", type: { dataTypeId: "dt-list" } }],
      from: { set: { of: "input", field: "owner" } },
    },
    {
      id: "read-related",
      returns: { dataTypeId: "dt-list", list: true },
      inputs: [{ name: "list", type: { dataTypeId: "dt-list" } }],
      from: "network",
      answeredBy: { contract: "declared" },
      inputFollows: { field: "parent", reciprocal: "child", transitive: false, dedupeBy: { field: "name" } },
    },
  );
  d.components.find((c) => c.id === "c3")!.inputs = [{ name: "pick", type: { field: { dataTypeId: "dt-item", field: "status" } } }];
  return d;
}

const without = (d: WorkingAppSpec, typeId: string, ...names: string[]): WorkingAppSpec => {
  const next = copy(d);
  const t = next.dataTypes!.find((x) => x.id === typeId)!;
  t.fields = t.fields.filter((f) => !names.includes(f.name));
  return next;
};

describe("a gone field is accepted in every slot that names a field, and reported there", () => {
  it("the document with every slot filled passes", () => {
    expect(validate(shared())).toEqual([]);
  });

  it("removing the fields leaves the document accepted, each slot named as gone", () => {
    const d = without(without(shared(), "dt-list", "owner", "parent", "child"), "dt-item", "status");
    expect(validate(d)).toEqual([]);
    expect(goneFields(d).map((g) => [g.id, g.how, g.field, g.path.join(".")])).toEqual([
      ["read-owners", "people", "owner", "reads.2.from.set.field"],
      ["read-related", "followed", "parent", "reads.3.inputFollows.field"],
      ["read-related", "followed", "child", "reads.3.inputFollows.reciprocal"],
      ["c3", "valued", "status", "components.3.inputs.0.type.field.field"],
      ["c3", "checked", "status", "components.3.componentConfig.checkedField"],
    ]);
    expect(danglingProblems(d).length).toBeGreaterThan(0);
  });

  it("a gone label field and a gone repeat field are named too", () => {
    const d = without(without(shared(), "dt-item", "name"), "dt-list", "name");
    expect(validate(d)).toEqual([]);
    expect(goneFields(d).map((g) => [g.id, g.how, g.field])).toEqual([
      ["read-related", "deduped", "name"],
      ["c3", "labeled", "name"],
    ]);
  });

  it("a field there but of the wrong kind is still refused", () => {
    const d = shared();
    d.reads!.find((r) => r.id === "read-related")!.inputFollows!.field = "owner";
    d.components.find((c) => c.id === "c3")!.componentConfig!.checkedField = "name";
    expect(validate(d).map((r) => r.path.join("."))).toEqual(["reads.3.inputFollows.field", "components.3.componentConfig.checkedField"]);
  });

  it("the data type's form saves, names each use at Save, and the incomplete list carries each", () => {
    const engine = openDocument(shared());
    const removed = without(engine.doc, "dt-item", "status");
    expect(previewHandIn(engine, removed).incomplete.map((r) => `“${r.name}” ${r.soon}.`)).toEqual([
      "“items on this list” takes its choices from “status”, which you removed.",
      "“items on this list” sets “status” with its checkbox, which you removed.",
    ]);
    handIn(engine, removed);
    expect(incomplete(engine).filter((r) => r.case === "field-gone").map((r) => [r.sentence, r.fix])).toEqual([
      ["It takes its choices from “status”, a field that is gone.", "Choose another field to take its choices from."],
      ["Its checkbox sets “status”, a field that is gone.", "Choose another field for its checkbox to set."],
    ]);
  });

  it("the gate offers only Fix it by hand for a field the list is shaped by, and Stop using it for a repeat check", () => {
    const choices = (d: WorkingAppSpec, target: string): string[] =>
      (t19.options as { choices: (d: WorkingAppSpec, s: ReturnType<typeof emptySession>, t: string) => { value: unknown }[] })
        .choices(d, emptySession(), target)
        .map((c) => (c.value as T19Answer).action);
    const shaped = without(shared(), "dt-list", "parent");
    expect(choices(shaped, "read-related")).toEqual(["fix"]);
    const deduped = without(shared(), "dt-list", "name");
    expect(choices(deduped, "read-related")).toEqual(["fix", "remove"]);
    const session = emptySession();
    t19.mutate(deduped, session, { subject: "field", action: "remove" }, "read-related");
    expect(deduped.reads!.find((r) => r.id === "read-related")!.inputFollows).toEqual({ field: "parent", reciprocal: "child", transitive: false });
    expect(goneFields(deduped)).toEqual([]);
  });
});
