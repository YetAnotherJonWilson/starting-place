/**
 * The runs of cards that build a data type (T7, T8, T9 and its four follow-ups, T14, T17,
 * T18; `builder/ui-spec.md` § 1 item 15 in appspec-design, scenario E for T9): each run
 * walked card by card through the headless driver, its cards checked, and the answer it
 * finishes with accepted by the engine.
 */

import { assert, describe, expect, it } from "vitest";
import { DriverSession } from "../driver/driver";
import { Engine, type AskedQuestion } from "../engine/engine";
import type { Card, CardAnswer, ChoiceControl, LineControl, RepeatControl } from "./cards";

function cardAfter(q: AskedQuestion | undefined, sofar: CardAnswer[] = []): Card {
  expect(q?.run, `${q?.templateId} has a run`).toBeDefined();
  const step = q!.run!(sofar);
  if (!("card" in step)) assert.fail(`the run finished after ${sofar.length} card answers`);
  return step.card;
}

function control<K extends Card["controls"][number]["kind"]>(card: Card, kind: K): Extract<Card["controls"][number], { kind: K }> {
  const found = card.controls.find((c) => c.kind === kind);
  if (found === undefined) assert.fail(`card ${card.step} has no ${kind}`);
  return found as Extract<Card["controls"][number], { kind: K }>;
}

function rows(card: Card): { label: string; value: unknown; secondLine?: string; disclosure?: string; wayOut?: true }[] {
  return (control(card, "choice") as ChoiceControl).sections.flatMap((s) => s.options);
}

function accept(driver: DriverSession, cards: CardAnswer[]): void {
  expect(driver.answerCards(cards)).toEqual({ accepted: true });
}

function expectAt(driver: DriverSession, templateId: string, target?: string): AskedQuestion {
  const q = driver.question();
  expect(q?.templateId).toBe(templateId);
  if (target !== undefined) expect(q?.target).toBe(target);
  return q!;
}

/** Grocery list, its answer broken into a write (r1) and a read (r2), Something new picked for the write: at T7. */
function atT7(): DriverSession {
  const driver = DriverSession.start();
  accept(driver, [{ fit: "core" }]);
  accept(driver, [{ name: "Grocery list", description: "", archetype: "do-led" }]);
  accept(driver, [{ text: "Add items to my list and see what others nearby are adding" }]);
  accept(driver, [{ saved: "yes" }, { who: "user" }]);
  accept(driver, [
    { mode: "several" },
    {
      pieces: [
        { entry: "new", description: "add items to my list", type: "do-data" },
        { entry: "new", description: "see what others nearby are adding", type: "read" },
      ],
    },
  ]);
  accept(driver, [{ pick: { choice: "new" } }]);
  return driver;
}

/** As `atT7`, Grocery item made, several, with a name field and made by hand: at T9 again. */
function withItem(): DriverSession {
  const driver = atT7();
  accept(driver, [{ several: true }]);
  accept(driver, [{ name: "Grocery item" }]);
  accept(driver, [{ fieldName: "name" }, { fieldType: "text" }, { required: true }]);
  accept(driver, [{ kind: "manual" }]);
  expectAt(driver, "T9", "dt1");
  return driver;
}

const item = (driver: DriverSession) => driver.state().snapshot.doc.dataTypes!.find((t) => t.id === "dt1")!;

describe("T7 and T8: several or one, then the name, beside Data", () => {
  it("T7 quotes the requirement and offers several or just one; the pick is the answer", () => {
    const driver = atT7();
    const q = expectAt(driver, "T7", "r1");
    const card = cardAfter(q);
    expect(card).toMatchObject({ title: "A new data type", counter: "Several or one", place: { beside: "data" } });
    expect(card.quote?.text).toBe("add items to my list");
    expect(rows(card).map((r) => [r.label, r.value])).toEqual([["Several", true], ["Just one", false]]);
    expect(q.run!([{ several: false }])).toEqual({ done: { several: false } });
    accept(driver, [{ several: true }]);
    expectAt(driver, "T8", "r1");
  });

  it("T8 is one line; a name another data type has is refused under the box; the name makes the type", () => {
    const driver = atT7();
    accept(driver, [{ several: true }]);
    const card = cardAfter(expectAt(driver, "T8"));
    const line = control(card, "line") as LineControl;
    expect(line).toMatchObject({ key: "name", label: "Name", required: true });
    expect(line.refuse?.("Grocery item")).toBeUndefined();
    accept(driver, [{ name: "Grocery item" }]);
    expect(item(driver)).toMatchObject({ name: "Grocery item", cardinality: "collection", source: "new", fields: [{ name: "createdAt", type: "created", required: true }] });

    // A second new type on the same requirement: the first type's name is now in use.
    const again = atT7();
    accept(again, [{ several: true }]);
    accept(again, [{ name: "Grocery item" }]);
    accept(again, [{ fieldName: "name" }, { fieldType: "text" }, { required: true }]);
    accept(again, [{ kind: "manual" }]);
    accept(again, [{ done: true }]);
    accept(again, [{ pick: { choice: "existing", dataTypeId: "dt1" } }]);
    accept(again, [{ pick: { choice: "new" } }]);
    accept(again, [{ several: true }]);
    const refuse = (control(cardAfter(expectAt(again, "T8")), "line") as LineControl).refuse!;
    expect(refuse("grocery-item")).toBe("Another data type is already called “grocery-item”. Choose a different name.");
  });
});

describe("T9: add a field, the four cards of scenario E", () => {
  it("the name card refuses the names the wizard keeps and a field the type has; No more fields only once there is one", () => {
    const driver = atT7();
    accept(driver, [{ several: true }]);
    accept(driver, [{ name: "Grocery item" }]);
    const first = cardAfter(expectAt(driver, "T9", "dt1"));
    expect(first).toMatchObject({ title: "Adding a field to Grocery item", prompt: "What’s something you’d record about a Grocery item?", place: { beside: "data", item: "dt1" } });
    expect(first.controls.some((c) => c.kind === "way-out")).toBe(false);
    const refuse = (control(first, "line") as LineControl).refuse!;
    expect(refuse("ID")).toBe("The app builder uses the name “ID” for a field of its own. Choose another.");
    expect(refuse("imported from")).toBe("The app builder uses the name “imported from” for a field of its own. Choose another.");
    expect(refuse("userEdited")).toBe("The app builder uses the name “userEdited” for a field of its own. Choose another.");
    expect(refuse("name")).toBeUndefined();

    const later = withItem();
    const card = cardAfter(later.question());
    expect((control(card, "line") as LineControl).refuse!("Name")).toBe("This data type already has a field called “Name”.");
    expect(control(card, "way-out")).toMatchObject({ label: "No more fields", value: { done: true } });
    expect(card.explanation).toBe("One field at a time. A Grocery item already has name.");
  });

  it("the kind card is ten fixed rows, the two reference rows with no type in them", () => {
    const q = withItem().question()!;
    const card = cardAfter(q, [{ fieldName: "goes with" }]);
    expect(card.prompt).toBe("What kind of thing is “goes with”?");
    expect(rows(card).map((r) => r.label)).toEqual([
      "Text",
      "Number",
      "Yes or no",
      "Date",
      "One of a fixed set of values",
      "A file or picture",
      "A list of smaller records",
      "A reference to an outside catalog",
      "A reference to another data type",
      "A list of references to another data type",
    ]);
    expect(q.choices).toHaveLength(10);
  });

  it("a reference asks which type, the one being edited shown as another one of these, then required or optional", () => {
    const driver = withItem();
    const q = driver.question()!;
    const which = cardAfter(q, [{ fieldName: "goes with" }, { fieldType: "reference" }]);
    expect(which).toMatchObject({ step: "which-type", prompt: "Which type does “goes with” point to?" });
    expect(rows(which)).toEqual([{ label: "Grocery item", secondLine: "another one of these", value: "dt1" }]);
    const required = cardAfter(q, [{ fieldName: "goes with" }, { fieldType: "reference" }, { refTarget: "dt1" }]);
    expect(required.prompt).toBe("Must every Grocery item have a “goes with”, or is it optional?");
    expect(rows(required).map((r) => r.label)).toEqual(["Every one must have it", "Optional"]);
    accept(driver, [{ fieldName: "goes with" }, { fieldType: "reference" }, { refTarget: "dt1" }, { required: false }]);
    expect(item(driver).fields.at(-1)).toEqual({ name: "goes with", type: "reference", refTarget: "dt1", required: false });
  });

  it("No more fields ends the loop; the engine refuses a kept name or a reference to no type", () => {
    const driver = withItem();
    expect(driver.answer({ fieldName: "id", required: true, fieldType: "text" })).toMatchObject({ accepted: false });
    expect(driver.answer({ fieldName: "x", required: true, fieldType: "reference", refTarget: "dt-ghost" })).toMatchObject({ accepted: false });
    expect(driver.question()!.run!([{ done: true }])).toEqual({ done: { done: true } });
    accept(driver, [{ done: true }]);
    expect(driver.question()?.templateId).not.toBe("T9");
  });
});

describe("T9's follow-ups", () => {
  it("T9-enum: the values one at a time, No more values waiting on one; no removal card where nothing merges", () => {
    const driver = withItem();
    accept(driver, [{ fieldName: "status" }, { fieldType: "enum" }, { required: true }]);
    const q = expectAt(driver, "T9-enum", "dt1.status");
    const card = cardAfter(q);
    expect(card).toMatchObject({ title: "Adding a field to Grocery item", prompt: "What values can “status” take?", place: { beside: "data", item: "dt1" } });
    const repeat = control(card, "repeat") as RepeatControl;
    expect(repeat.rows[0]!.fields).toEqual([{ kind: "line", key: "value", label: "A value" }]);
    expect(repeat.done).toMatchObject({ label: "No more values", min: 1 });
    accept(driver, [{ values: [{ entry: "value", value: "to buy" }, { entry: "value", value: "bought" }] }]);
    expect(item(driver).fields.at(-1)).toEqual({ name: "status", type: "enum", values: ["to buy", "bought"], required: true });
  });

  it("T9-enum: where the type merges, a second card asks the removal value, each row disclosing what it means", () => {
    const driver = atT14();
    accept(driver, [{ collaborate: true }]);
    // The type merges now; an enum field waiting for its values, asked next.
    const snapshot = driver.state().snapshot;
    snapshot.doc.dataTypes!.find((t) => t.id === "dt1")!.fields.push({ name: "status", type: "enum", values: [], required: true });
    snapshot.worklist = { items: [{ templateId: "T9-enum", target: "dt1.status", answerId: "a1", seq: 0 }], seqCounter: 1, chain: "a1" };
    delete snapshot.current;
    const engine = Engine.load(snapshot);
    const q = engine.nextQuestion()!;
    expect([q.templateId, q.target]).toEqual(["T9-enum", "dt1.status"]);
    const values = { values: [{ entry: "value", value: "to buy" }, { entry: "value", value: "removed" }] };
    const card = cardAfter(q, [values]);
    expect(card.step).toBe("removal-value");
    expect(rows(card).map((r) => r.label)).toEqual(["to buy", "removed", "None of them"]);
    expect(rows(card)[1]!.disclosure).toBe(
      "A Grocery item with “status” set to “removed” wins over any other change to it, from anyone. That is how a removal sticks.",
    );
    expect(rows(card)[2]!.wayOut).toBe(true);
    expect(q.run!([values, { tombstone: null }])).toEqual({ done: { values: ["to buy", "removed"] } });
    const done = q.run!([values, { tombstone: "removed" }]);
    if (!("done" in done)) assert.fail("the run asks another card");
    engine.answer(done.done);
    expect(engine.doc.dataTypes!.find((t) => t.id === "dt1")!.fields.find((f) => f.name === "status")).toMatchObject({
      values: ["to buy", "removed"],
      tombstoneValue: "removed",
    });
  });

  it("T9-media: uploaded or a link; upload makes a file field, the link a text one", () => {
    const driver = withItem();
    accept(driver, [{ fieldName: "photo" }, { fieldType: "file-media" }, { required: false }]);
    const card = cardAfter(expectAt(driver, "T9-media", "photo"));
    expect(card.place).toEqual({ beside: "data", item: "dt1" });
    expect(rows(card).map((r) => r.value)).toEqual(["upload", "external-link"]);
    accept(driver, [{ storage: "upload" }]);
    expect(item(driver).fields.at(-1)).toEqual({ name: "photo", type: "blob", required: false });
    accept(driver, [{ fieldName: "recipe" }, { fieldType: "file-media" }, { required: false }]);
    accept(driver, [{ storage: "external-link" }]);
    expect(item(driver).fields.at(-1)).toEqual({ name: "recipe", type: "text", required: false });
  });

  it("T9-object: one card listing the smaller record's fields, each with its name, kind and whether required", () => {
    const driver = withItem();
    accept(driver, [{ fieldName: "steps" }, { fieldType: "object-list" }, { required: false }]);
    const card = cardAfter(expectAt(driver, "T9-object", "dt1.steps"));
    const repeat = control(card, "repeat") as RepeatControl;
    const kind = repeat.rows[0]!.fields[1]!;
    if (kind.kind !== "select") assert.fail("the second field is the kind");
    expect(kind.options.map((o) => o.label)).not.toContain("A list of smaller records");
    expect(kind.options.map((o) => o.label)).toContain("A reference to Grocery item (another one of these)");
    accept(driver, [
      {
        fields: [
          { entry: "field", name: "what", kind: "text", required: "yes" },
          { entry: "field", name: "minutes", kind: "number", required: "no" },
          { entry: "field", name: "uses", kind: "reference:dt1", required: "no" },
        ],
      },
    ]);
    expect(item(driver).fields.at(-1)).toEqual({
      name: "steps",
      type: "object-list",
      required: false,
      fields: [
        { name: "what", type: "text", required: true },
        { name: "minutes", type: "number", required: false },
        { name: "uses", type: "reference", refTarget: "dt1", required: false },
      ],
    });
  });

  it("T9-external-id: a repeating line of catalogs, which may be left empty", () => {
    const driver = withItem();
    accept(driver, [{ fieldName: "barcode" }, { fieldType: "external-id" }, { required: false }]);
    const q = expectAt(driver, "T9-external-id", "dt1.barcode");
    expect((control(cardAfter(q), "repeat") as RepeatControl).done.min).toBe(0);
    expect(q.run!([{ authorities: [] }])).toEqual({ done: {} });
    accept(driver, [{ authorities: [{ entry: "authority", authority: "gtin" }] }]);
    expect(item(driver).fields.at(-1)).toEqual({ name: "barcode", type: "external-id", required: false, authorities: ["gtin"] });
  });
});

/** As `withItem`, the loop ended, the read declared from everyone on the network: at T14. */
function atT14(): DriverSession {
  const driver = withItem();
  accept(driver, [{ done: true }]);
  accept(driver, [{ pick: { choice: "existing", dataTypeId: "dt1" } }]);
  accept(driver, [{ pick: { choice: "nothing-else" } }]);
  accept(driver, [{ pick: { choice: "nothing-else" } }, { from: "network" }]);
  expect(
    driver.answer({ readId: "read-nearby", returns: { dataTypeId: "dt1", list: true }, answeredBy: { contract: "declared" } }),
  ).toEqual({ accepted: true });
  expectAt(driver, "T14", "dt1");
  return driver;
}

describe("T14: working together on records", () => {
  it("two rows beside the type; Yes discloses the consequence; Yes adds the id field", () => {
    const driver = atT14();
    const card = cardAfter(driver.question());
    expect(card).toMatchObject({ title: "Working together on records", place: { beside: "data", item: "dt1" } });
    expect(card.prompt).toBe("When two people each have a Grocery item, can they work on the same one?");
    const [yes, no] = rows(card);
    expect(yes!.value).toBe(true);
    expect(yes!.disclosure).toMatch(/^Two people can change the same Grocery item/);
    expect(no!.disclosure).toBeUndefined();
    accept(driver, [{ collaborate: true }]);
    expect(item(driver)).toMatchObject({ mergeIdentity: "system-id" });
    expect(item(driver).fields.at(-1)).toEqual({ name: "id", type: "id", required: true });
  });
});

describe("T17 and T18: where records come from, and reviewing changed records", () => {
  it("“The person adds them” ends T17 on its first card", () => {
    const driver = atT7();
    accept(driver, [{ several: true }]);
    accept(driver, [{ name: "Grocery item" }]);
    accept(driver, [{ fieldName: "name" }, { fieldType: "text" }, { required: true }]);
    const q = expectAt(driver, "T17", "dt1");
    const card = cardAfter(q);
    expect(card).toMatchObject({ title: "Where records come from", prompt: "Where do Grocery item records come from?" });
    expect(rows(card).map((r) => r.value)).toEqual(["manual", "seeded", "generated", "community"]);
    expect(q.run!([{ kind: "manual" }])).toEqual({ done: { kind: "manual" } });
  });

  it("another kind runs on: source, credit, once or over time, and over time what happens to an edit; ask the person leads to T18", () => {
    const driver = atT7();
    accept(driver, [{ several: true }]);
    accept(driver, [{ name: "Grocery item" }]);
    accept(driver, [{ fieldName: "name" }, { fieldType: "text" }, { required: true }]);
    const q = expectAt(driver, "T17", "dt1");
    const seeded: CardAnswer[] = [{ kind: "seeded" }, { sourceName: "Shop catalog", sourceRef: "https://shop.example/feed" }];
    expect(cardAfter(q, seeded.slice(0, 1)).step).toBe("source");
    // No other type of the app's own yet: the corpus card is not asked.
    expect(cardAfter(q, seeded).step).toBe("credit");
    expect(cardAfter(q, [...seeded, { credit: true }]).step).toBe("refresh");
    const once = q.run!([...seeded, { credit: true }, { refresh: "once" }]);
    expect(once).toEqual({
      done: { kind: "seeded", sourceName: "Shop catalog", sourceRef: "https://shop.example/feed", provenance: "per-record", refresh: "once" },
    });
    expect(cardAfter(q, [...seeded, { credit: true }, { refresh: "recurring" }]).step).toBe("conflict");
    accept(driver, [...seeded, { credit: true }, { refresh: "recurring" }, { onConflict: "ask-user" }]);
    expect(item(driver).origin).toEqual({
      kind: "seeded",
      source: { name: "Shop catalog", ref: "https://shop.example/feed" },
      provenance: "per-record",
      refresh: "recurring",
      onConflict: "ask-user",
    });
    expect(item(driver).fields.map((f) => f.name)).toEqual(["createdAt", "name", "importedFrom", "userEdited"]);

    // T18 waits for the field loop and the attach loop; answer what comes before it whole.
    for (let i = 0; i < 12 && driver.question()?.templateId !== "T18"; i++) {
      const at = driver.question()!;
      if (at.templateId === "T9") accept(driver, [{ done: true }]);
      else if (at.templateId === "T6") {
        const req = driver.state().snapshot.doc.requirements.find((r) => r.id === at.target)!;
        if ((req.dataTypeIds ?? []).length === 0) accept(driver, [{ pick: { choice: "existing", dataTypeId: "dt1" } }]);
        else accept(driver, req.type === "read" ? [{ pick: { choice: "nothing-else" } }, { from: "self" }] : [{ pick: { choice: "nothing-else" } }]);
      } else break;
    }
    const t18 = expectAt(driver, "T18", "dt1");
    const words = cardAfter(t18);
    expect(words.controls.map((c) => (c.kind === "box" ? c.prefill : ""))).toEqual([
      "see the source changes waiting on Grocery item records you’ve edited",
      "resolve a proposed update to a Grocery item record: keep your value or take the source’s, field by field",
    ]);
    const names = cardAfter(t18, [{ inbox: "x", resolver: "y" }]);
    const typeLine = names.controls[0] as LineControl;
    expect(typeLine.prefill).toBe("Grocery item update");
    expect(typeLine.refuse!("grocery item")).toBe("Another data type is already called “grocery item”. Choose a different name.");
    const prefilled = Object.fromEntries(names.controls.map((c) => [(c as LineControl).key, (c as LineControl).prefill!]));
    accept(driver, [
      { inbox: "see the changes waiting", resolver: "resolve a change" },
      prefilled,
    ]);
    const doc = driver.state().snapshot.doc;
    expect(doc.dataTypes!.map((t) => t.name)).toContain("Grocery item update");
    expect(doc.requirements.map((r) => r.description)).toEqual(expect.arrayContaining(["see the changes waiting", "resolve a change"]));
  });
});
