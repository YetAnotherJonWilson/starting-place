/**
 * Image and checklist over an adopted type whose fields are not picked yet (build-log entry
 * 65, in appspec-design): T12 asks for a published type's fields only after the kind, so the
 * kinds that need a field count the published fields, and the setting's fields join the pick.
 */

import { assert, describe, expect, it } from "vitest";
import { DriverSession } from "../driver/driver";
import type { Card, CardAnswer, ChoiceControl, TilesControl } from "./cards";
import type { Field } from "../types/appspec";

function cardAfter(driver: DriverSession, sofar: CardAnswer[] = []): Card {
  const step = driver.question()!.run!(sofar);
  if (!("card" in step)) assert.fail(`the run finished after ${sofar.length} card answers: ${JSON.stringify(step.done)}`);
  return step.card;
}

function accept(driver: DriverSession, cards: CardAnswer[]): void {
  expect(driver.answerCards(cards)).toEqual({ accepted: true });
}

const tile = (card: Card, label: string) => (card.controls[0] as TilesControl).tiles.find((t) => t.label === label);
const choiceOf = (card: Card, key: string): ChoiceControl => card.controls.find((c) => "key" in c && c.key === key) as ChoiceControl;
const labels = (c: ChoiceControl): string[] => c.sections.flatMap((s) => s.options.map((o) => o.label));
const kind = (componentType: string): CardAnswer => ({ realization: { realization: "componentType", componentType } });
const picked = (...names: string[]): CardAnswer => ({ fields: names.map((field) => ({ field })) });

/** An app showing one adopted type, its fields not picked yet: at T12 for its component. */
function adoptedAtT12(nsid: string, cardinality: "singleton" | "collection", fields: Field[]): DriverSession {
  const driver = DriverSession.start();
  for (const s of [
    [{ fit: "core" }],
    [{ name: "Test app", description: "", archetype: "do-led" }],
    [{ text: "Show my things" }],
    [{ saved: "yes" }, { who: "app" }],
    [{ mode: "one" }],
    [{ description: "my things" }],
  ] as CardAnswer[][]) {
    accept(driver, s);
  }
  expect(driver.answer({ choice: "already-on-network", name: "thing", nsid, published: { cardinality, fields } })).toEqual({ accepted: true });
  accept(driver, [{ pick: { choice: "nothing-else" } }, { from: "self" }]);
  accept(driver, [{ done: true }]);
  accept(driver, []);
  expect(driver.question()).toMatchObject({ templateId: "T12", target: "c1" });
  return driver;
}

const PROFILE: Field[] = [
  { name: "displayName", type: "text", required: false },
  { name: "avatar", type: "blob", required: false, accept: ["image/png", "image/jpeg"] },
  { name: "banner", type: "blob", required: false, accept: ["image/png", "image/jpeg"] },
];

const TODO: Field[] = [
  { name: "title", type: "text", required: true },
  { name: "done", type: "yes-no", required: false },
];

describe("an adopted type's fields, before they are picked", () => {
  it("the Bluesky profile offers Image; the picture card lists its published pictures", () => {
    const driver = adoptedAtT12("app.bsky.actor.profile", "singleton", PROFILE);
    expect(tile(cardAfter(driver), "Image")).toMatchObject({ secondLine: "one record’s picture, large" });
    expect(tile(cardAfter(driver), "Image")?.disabled).toBeUndefined();
    const card = cardAfter(driver, [kind("image"), picked("displayName")]);
    expect(labels(choiceOf(card, "imageField"))).toEqual(["avatar", "banner"]);
    expect(labels(choiceOf(card, "captionField"))).toEqual(["No caption", "displayName"]);
    accept(driver, [kind("image"), picked("displayName"), { imageField: "avatar", captionField: "displayName" }, { fit: "fits" }]);
    const doc = driver.state().snapshot.doc;
    expect(doc.components[0]).toMatchObject({ componentType: "image", componentConfig: { imageField: "avatar", captionField: "displayName" } });
    // The picture joins the fields picked, so the setting names a field the type has.
    expect(doc.dataTypes![0]!.fields.map((f) => f.name).sort()).toEqual(["avatar", "displayName"]);
  });

  it("a picture picked at the field pick is not added twice", () => {
    const driver = adoptedAtT12("app.bsky.actor.profile", "singleton", PROFILE);
    accept(driver, [kind("image"), picked("avatar", "displayName"), { imageField: "avatar", captionField: "" }, { fit: "fits" }]);
    expect(driver.state().snapshot.doc.dataTypes![0]!.fields.map((f) => f.name)).toEqual(["displayName", "avatar"]);
  });

  it("a published type with a text and a yes-or-no field offers Checklist, and its fields join the pick", () => {
    const driver = adoptedAtT12("com.example.todo", "collection", TODO);
    expect(tile(cardAfter(driver), "Checklist")?.disabled).toBeUndefined();
    accept(driver, [kind("checklist"), picked("title"), { labelField: "title", checkedField: "done" }, { fit: "fits" }]);
    const doc = driver.state().snapshot.doc;
    expect(doc.components[0]?.componentConfig).toEqual({ labelField: "title", checkedField: "done" });
    expect(doc.dataTypes![0]!.fields.map((f) => f.name).sort()).toEqual(["done", "title"]);
  });

  it("List and Table are greyed for a type a person keeps only one of", () => {
    const one = cardAfter(adoptedAtT12("app.bsky.actor.profile", "singleton", PROFILE));
    for (const label of ["List", "Table"]) {
      expect(tile(one, label)).toMatchObject({ disabled: true, secondLine: "for a type a person keeps several of", value: null });
    }
    expect(tile(one, "Detail")?.disabled).toBeUndefined();
    const several = cardAfter(adoptedAtT12("com.example.todo", "collection", TODO));
    for (const label of ["List", "Table"]) expect(tile(several, label)?.disabled).toBeUndefined();
  });

  it("List and Table stay offered when the piece shows other people's records of such a type", () => {
    const driver = DriverSession.start();
    for (const s of [
      [{ fit: "core" }],
      [{ name: "Test app", description: "", archetype: "do-led" }],
      [{ text: "Show everyone's profile" }],
      [{ saved: "yes" }, { who: "app" }],
      [{ mode: "one" }],
      [{ description: "everyone's profile" }],
    ] as CardAnswer[][]) {
      accept(driver, s);
    }
    expect(driver.answer({ choice: "already-on-network", name: "profile", nsid: "app.bsky.actor.profile", published: { cardinality: "singleton", fields: PROFILE } })).toEqual({ accepted: true });
    accept(driver, [{ pick: { choice: "nothing-else" } }, { from: "network" }]);
    accept(driver, [{ who: "declared" }, { returns: { dataTypeId: "dt1", list: true } }, { inputs: [] }, { name: "Profiles", description: "everyone's profile" }]);
    while (driver.question()?.templateId !== "T12") accept(driver, driver.question()?.templateId === "T15" ? [] : [{ done: true }]);
    for (const label of ["List", "Table"]) expect(tile(cardAfter(driver), label)?.disabled).toBeUndefined();
  });

  it("Image stays greyed when the published type has no picture", () => {
    const driver = adoptedAtT12("com.example.todo", "collection", TODO);
    expect(tile(cardAfter(driver), "Image")).toMatchObject({ disabled: true, secondLine: "needs a picture field" });
  });
});
