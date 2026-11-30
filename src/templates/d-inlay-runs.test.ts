/**
 * T12's Inlay choice (task d-inlay): the Inlay entry on scenario B's realization card, the
 * Inlay list's card, the slots card when the chosen definition has slots, the field pick for
 * a published type, and the fit confirm. Each run is walked card by card through the headless
 * driver and the answer it finishes with is accepted by the engine. Also the definition the
 * answer carries (`builder/ui-spec.md` § 3 item 6): kept in the session, and the validator
 * checks a composite's slot names against it.
 */

import { assert, describe, expect, it } from "vitest";
import { DriverSession } from "../driver/driver";
import { Engine } from "../engine/engine";
import { validate } from "../engine/validate";
import type { Card, CardAnswer, CardValue, ChipsControl, InlaySearchControl, LineControl, TilesControl } from "./cards";
import type { FoundInlayComponent } from "./inlay-cards";
import type { InlayDefinition } from "./support";

function cardAfter(driver: DriverSession, sofar: CardAnswer[] = []): Card {
  const step = driver.question()!.run!(sofar);
  if (!("card" in step)) assert.fail(`the run finished after ${sofar.length} card answers: ${JSON.stringify(step.done)}`);
  return step.card;
}

function accept(driver: DriverSession, cards: CardAnswer[]): void {
  expect(driver.answerCards(cards)).toEqual({ accepted: true });
}

const PROFILE_NSID = "app.bsky.actor.profile";

/** A profile page over the adopted app.bsky.actor.profile: at T12 for “My profile”. */
function profileAtT12(): DriverSession {
  const driver = DriverSession.start();
  const steps: CardAnswer[][] = [
    [{ fit: "core" }],
    [{ name: "Profile page", description: "", archetype: "do-led" }],
    [{ text: "Show my profile" }],
    [{ saved: "yes" }, { who: "app" }],
    [{ mode: "one" }],
    [{ description: "my profile" }],
  ];
  for (const s of steps) accept(driver, s);
  expect(
    driver.answer({
      choice: "already-on-network",
      name: "profile",
      nsid: PROFILE_NSID,
      published: {
        cardinality: "singleton",
        fields: [
          { name: "displayName", type: "text", required: false },
          { name: "description", type: "text", required: false },
        ],
      },
    }),
  ).toEqual({ accepted: true });
  accept(driver, [{ pick: { choice: "nothing-else" } }, { from: "self" }]);
  accept(driver, [{ done: true }]);
  accept(driver, []);
  expect(driver.question()).toMatchObject({ templateId: "T12", target: "c1" });
  return driver;
}

/** A recipe and its timer as two components: at T12 for “A saved recipe”, “Start its timer” beside it. */
function recipeAtT12(): DriverSession {
  const driver = DriverSession.start();
  for (const a of [
    { fit: "core" },
    { archetype: "do-led", name: "Recipe box" },
    { id: "a1", text: "Pick a saved recipe and start its timer" },
    { fanOut: ["read", "do-ui"] },
    { mode: "keep-as-one", requirements: [{}, {}] },
    { description: "a saved recipe" },
    { description: "start its timer" },
    { choice: "new" },
    { several: true },
    { id: "dt-recipe", name: "Recipe" },
    { fieldName: "title", required: true, fieldType: "text" },
    { kind: "manual" },
    { done: true },
    { choice: "nothing-else", readFrom: "self" },
    { done: true },
  ]) {
    expect(driver.answer(a), JSON.stringify(a)).toEqual({ accepted: true });
  }
  accept(driver, [{ shape: "two" }]);
  expect(driver.question()).toMatchObject({ templateId: "T12", target: "c1" });
  return driver;
}

const INLAY = { realization: { realization: "inlay" } };

const found = (definition: InlayDefinition, compatible = true): FoundInlayComponent => ({
  uri: "at://did:plc:fpruhuo22xkm5o7ttr2ktxdo/at.inlay.component/mov.danabra.Profile",
  nsid: "mov.danabra.Profile",
  author: "danabra.mov",
  compatible,
  definition,
});
const chosen = (f: FoundInlayComponent): CardAnswer => ({ component: f as unknown as CardValue });

const TABS: InlayDefinition = {
  slots: [
    { name: "title", takes: "value" },
    { name: "header", takes: "one-component" },
    { name: "tabs", takes: "components" },
  ],
};

describe("T12's Inlay choice", () => {
  it("the realization card offers an Inlay component under its own header, as scenario B words it", () => {
    const card = cardAfter(profileAtT12());
    const tiles = card.controls[0] as TilesControl;
    expect(tiles.after[0]).toEqual({
      header: "Inlay components",
      options: [{ label: "An Inlay component", secondLine: "published by someone else; find one on the next card", value: { realization: "inlay" } }],
    });
    expect(card.explanation).toBe(
      "Pick one. The built-in kinds are drawn by the generator. An Inlay component is published by someone else; when it has slots, the next card fills them.",
    );
  });

  it("the Inlay list is told the bound type's published name, so the compatible ones come first", () => {
    const card = cardAfter(profileAtT12(), [INLAY]);
    expect(card).toMatchObject({ step: "inlay", counter: "Inlay component", prompt: "Which Inlay component should show “My profile”?", wide: true });
    const list = card.controls[0] as InlaySearchControl;
    expect(list).toMatchObject({ kind: "inlay-search", key: "component", source: "inlay-components", publishedNsid: PROFILE_NSID });
    expect(card.explanation).toContain(`Those made to show ${PROFILE_NSID} come first`);
  });

  it("a type with no published name: no name is handed to the list, so its toggle starts on", () => {
    const card = cardAfter(recipeAtT12(), [INLAY]);
    expect((card.controls[0] as InlaySearchControl).publishedNsid).toBeNull();
    expect(card.explanation).toContain("Recipe has no published name yet");
  });

  it("no slots: the list, the published fields, the confirm; the answer carries the definition, kept in the session", () => {
    const driver = profileAtT12();
    const f = found({ slots: [] });
    const fields = cardAfter(driver, [INLAY, chosen(f)]);
    expect(fields.step).toBe("published-fields-dt1");
    const picked = { fields: [{ field: "displayName" }] };
    const confirm = cardAfter(driver, [INLAY, chosen(f), picked]);
    expect(confirm).toMatchObject({ step: "confirm", prompt: "“My profile” will be the Inlay component Profile, by danabra.mov." });
    expect(confirm.explanation).toBeUndefined();
    expect(driver.question()!.run!([INLAY, chosen(f), picked, { fit: "fits" }])).toEqual({
      done: {
        realization: "inlay",
        inlayComponentRef: f.uri,
        definition: { slots: [] },
        lexiconFieldPicks: [{ dataTypeId: "dt1", cardinality: "singleton", fields: [{ name: "displayName", type: "text", required: false }] }],
      },
    });
    accept(driver, [INLAY, chosen(f), picked, { fit: "fits" }]);
    const snapshot = driver.state().snapshot;
    const c = snapshot.doc.components.find((x) => x.id === "c1")!;
    expect(c).toMatchObject({ inlayComponentRef: f.uri, origin: "inlay" });
    expect(c).not.toHaveProperty("definition");
    expect(snapshot.session.inlayDefinitions).toEqual([[f.uri, { slots: [] }]]);
    expect(Engine.load(snapshot).save().session.inlayDefinitions).toEqual([[f.uri, { slots: [] }]]);
  });

  it("a template that reads the record's fields: no field card; those fields, in the type's order, named on the confirm", () => {
    const driver = profileAtT12();
    // `avatar` is not one of the type's fields, so it is left out.
    const f = found({ slots: [], recordFields: ["avatar", "description", "displayName"] });
    const confirm = cardAfter(driver, [INLAY, chosen(f)]);
    expect(confirm.step).toBe("confirm");
    expect(confirm.explanation).toBe("It shows these fields of profile, as its definition says: description and displayName.");
    expect(driver.question()!.run!([INLAY, chosen(f), { fit: "fits" }])).toMatchObject({
      done: {
        lexiconFieldPicks: [
          {
            dataTypeId: "dt1",
            cardinality: "singleton",
            fields: [
              { name: "displayName", type: "text", required: false },
              { name: "description", type: "text", required: false },
            ],
          },
        ],
      },
    });
    accept(driver, [INLAY, chosen(f), { fit: "fits" }]);
  });

  it("a template whose fields are none of the type's: the field card, as before", () => {
    const driver = profileAtT12();
    const card = cardAfter(driver, [INLAY, chosen(found({ slots: [], recordFields: ["banner"] }))]);
    expect(card.step).toBe("published-fields-dt1");
  });

  it("an incompatible pick says so on the confirm", () => {
    const driver = profileAtT12();
    const confirm = cardAfter(driver, [INLAY, chosen(found({ slots: [] }, false)), { fields: [{ field: "displayName" }] }]);
    expect(confirm.explanation).toBe(`It does not say it shows ${PROFILE_NSID}, so check that it fits.`);
  });

  it("“Change it” on the confirm goes back to the kinds", () => {
    const driver = profileAtT12();
    const card = cardAfter(driver, [INLAY, chosen(found({ slots: [] })), { fields: [{ field: "displayName" }] }, { fit: "change" }]);
    expect(card.step).toBe("realization");
  });

  it("with slots: the slots card, one control a slot, then the confirm; the fills land and the child is slotted", () => {
    const driver = recipeAtT12();
    const f = found(TABS);
    const slots = cardAfter(driver, [INLAY, chosen(f)]);
    expect(slots).toMatchObject({
      step: "slots",
      counter: "Slots",
      prompt: "Profile has three slots. Fill them.",
      explanation: "A slot takes one of this app’s components, or a plain value. The definition says which and how many.",
    });
    const [title, header, tabs] = slots.controls as [LineControl, ChipsControl, ChipsControl];
    expect(title).toEqual({ kind: "line", key: "slot:title", label: "title · a value", required: true });
    expect(header).toMatchObject({ kind: "chips", key: "slot:header", label: "header · one component", min: 1, max: 1 });
    expect(tabs).toMatchObject({ kind: "chips", key: "slot:tabs", label: "tabs · an ordered list of components", min: 1 });
    expect(tabs).not.toHaveProperty("max");
    // The app's components, but not the composite itself.
    expect(tabs.items).toEqual([{ id: "c2", label: "Start its timer" }]);

    const fills = { "slot:title": "Dinner", "slot:header": ["c2"], "slot:tabs": ["c2"] };
    const confirm = cardAfter(driver, [INLAY, chosen(f), fills]);
    // A component in two slots is named once.
    expect(confirm.explanation).toBe("Slotted components leave the view’s top level: “Start its timer” now lives inside “A saved recipe”.");
    const done = driver.question()!.run!([INLAY, chosen(f), fills, { fit: "fits" }]);
    expect(done).toEqual({
      done: {
        realization: "inlay",
        inlayComponentRef: f.uri,
        definition: TABS,
        slots: { title: { value: "Dinner" }, header: { componentIds: ["c2"] }, tabs: { componentIds: ["c2"] } },
      },
    });
  });

  it("one slot: “Fill it”", () => {
    const driver = recipeAtT12();
    const f = found({ slots: [{ name: "body", takes: "components" }] });
    expect(cardAfter(driver, [INLAY, chosen(f)]).prompt).toBe("Profile has one slot. Fill it.");
    accept(driver, [INLAY, chosen(f), { "slot:body": ["c2"] }, { fit: "fits" }]);
    const c1 = driver.state().snapshot.doc.components.find((c) => c.id === "c1")!;
    expect(c1.bindings.slots).toEqual({ body: { componentIds: ["c2"] } });
  });
});

describe("the composite's definition in the answer (ui-spec § 3 item 6)", () => {
  it("an Inlay answer without its definition is refused, with a record about the answer", () => {
    const driver = recipeAtT12();
    const result = driver.answer({ realization: "inlay", inlayComponentRef: "at://did:plc:x/at.inlay.component/a.b.C" });
    expect(result).toMatchObject({ accepted: false, problems: [{ where: "answer", path: ["definition"] }] });
  });

  it("a slot its definition does not have is refused by the validator", () => {
    const driver = recipeAtT12();
    const result = driver.answer({
      realization: "inlay",
      inlayComponentRef: "at://did:plc:x/at.inlay.component/a.b.C",
      definition: { slots: [{ name: "body", takes: "components" }] },
      slots: { side: { componentIds: ["c2"] } },
    });
    expect(result).toMatchObject({
      accepted: false,
      problems: [
        {
          where: "document",
          path: ["components", 0, "bindings", "slots", "side"],
          sentence: "The component “A saved recipe” fills a slot “side” that its Inlay component does not have; its slots are “body”.",
        },
      ],
    });
  });

  it("the validator checks slot names only for a definition it is handed", () => {
    const driver = recipeAtT12();
    accept(driver, [INLAY, chosen(found({ slots: [{ name: "body", takes: "components" }] })), { "slot:body": ["c2"] }, { fit: "fits" }]);
    const { doc, session } = driver.state().snapshot;
    const ref = doc.components[0]!.inlayComponentRef!;
    expect(validate(doc, { inlayDefinitions: new Map(session.inlayDefinitions) })).toEqual([]);
    expect(validate(doc, { inlayDefinitions: new Map([[ref, { slots: [] }]]) })).toEqual([
      {
        where: "document",
        path: ["components", 0, "bindings", "slots", "body"],
        sentence: "The component “A saved recipe” fills a slot “body” that its Inlay component does not have; it has no slots.",
      },
    ]);
    // Without the definition the names are not checked, as before.
    expect(validate(doc)).toEqual([]);
  });
});
