/**
 * Export and Open a file outside the page (`./open-file.ts`; `builder/ui-spec.md` § 1 items 9
 * and 13, in appspec-design): the export's name and text, and what opening a file gives back,
 * from saved states of a grocery list made by `npm run states`.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { Engine, type EngineSnapshot } from "../engine/engine";
import { RECORD_VERSION, saveRecord } from "../engine/record";
import { FILE_WORDS } from "../templates/file-words";
import { BrowserSession } from "./session";
import { exportName, exportText, inProgress, openFileText } from "./open-file";

function stateOf(name: string): EngineSnapshot {
  return JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "e2e", "states", `${name}.state.json`), "utf8")) as EngineSnapshot;
}

const finished = stateOf("h-finished");
const partway = stateOf("h-at-t7");
const empty = Engine.start().save().doc;

describe("Export", () => {
  test("names the file after the app, lower case, joined by hyphens", () => {
    expect(exportName(finished.doc)).toBe("grocery-list.appspec.json");
  });

  test("names an app with no name yet untitled-app", () => {
    expect(exportName(empty)).toBe("untitled-app.appspec.json");
  });

  test("holds the document alone", () => {
    expect(JSON.parse(exportText(partway.doc))).toEqual(partway.doc);
  });
});

describe("Open a file", () => {
  test("a finished app's export opens finished, with nothing incomplete and no question", () => {
    const result = openFileText(exportText(finished.doc));
    if (!result.opened) throw new Error(result.reasons.join(" "));
    expect(result.engine.save().doc).toEqual(finished.doc);
    expect(result.engine.nextQuestion()).toBeUndefined();
    expect(result.engine.holes()).toEqual([]);
    expect(result.engine.gateItems()).toEqual([]);
  });

  test("an app exported partway opens on its real hole: the requirement with no data yet", () => {
    const result = openFileText(exportText(partway.doc));
    if (!result.opened) throw new Error(result.reasons.join(" "));
    // The export holds no bookkeeping, so T7's type in progress is not there; T6 asks again
    // for the requirement it was for (build-log entry 17).
    expect(result.engine.nextQuestion()?.templateId).toBe("T6");
  });

  test("an export with a piece of the old kind “text” opens with that piece's look not chosen, asked next", () => {
    const doc = structuredClone(finished.doc);
    const piece = doc.components[0]!;
    for (const key of ["componentType", "inlayComponentRef", "contentNodes", "componentConfig"] as const) delete piece[key];
    Object.assign(piece, { componentType: "text", origin: "first-party" });
    const result = openFileText(JSON.stringify(doc));
    if (!result.opened) throw new Error(result.reasons.join(" "));
    expect(result.engine.doc.components[0]!.componentType).toBeUndefined();
    expect(result.engine.nextQuestion()).toMatchObject({ templateId: "T12", target: piece.id });
  });

  test("a saved record opens as it was saved", () => {
    const record = saveRecord(Engine.load(partway));
    const result = openFileText(JSON.stringify(record));
    if (!result.opened) throw new Error(result.reasons.join(" "));
    expect(result.engine.save()).toEqual(Engine.load(partway).save());
  });

  test("a record from a newer version is refused with the engine's sentence", () => {
    const record = { ...saveRecord(Engine.load(partway)), version: RECORD_VERSION + 1 };
    expect(openFileText(JSON.stringify(record))).toEqual({
      opened: false,
      reasons: ["This app was saved by a newer version of the builder, which this one cannot open."],
    });
  });

  test("text that is not JSON, and JSON that is not an AppSpec, are refused", () => {
    expect(openFileText("not json")).toEqual({ opened: false, reasons: [FILE_WORDS.notJson] });
    expect(openFileText('{"recipes":[]}')).toEqual({ opened: false, reasons: [FILE_WORDS.notAppSpec] });
    expect(openFileText("[1, 2]")).toEqual({ opened: false, reasons: [FILE_WORDS.notAppSpec] });
  });

  test("a damaged document is refused with the check's sentences", () => {
    const broken = { ...finished.doc, components: "none" };
    const result = openFileText(JSON.stringify(broken));
    expect(result.opened).toBe(false);
    if (!result.opened) expect(result.reasons.length).toBeGreaterThan(0);
  });

  test("a document whose lists are not lists gets the check's sentence, not the damaged one", () => {
    for (const components of [{}, "none", null]) {
      expect(openFileText(JSON.stringify({ ...finished.doc, components }))).toEqual({
        opened: false,
        reasons: ["The document: its components must be a list."],
      });
    }
  });

  test("a document from a newer builder gets the newer-version sentence alone", () => {
    expect(openFileText(JSON.stringify({ ...finished.doc, appspec: "1", components: {} }))).toEqual({
      opened: false,
      reasons: ["This app was made by a newer version of the builder, which this one cannot open."],
    });
  });

  test("an empty app is not in progress; one with an answer is", () => {
    expect(inProgress(empty)).toBe(false);
    expect(inProgress(partway.doc)).toBe(true);
  });

  test("the session goes on from the opened engine, with nothing to go back to", () => {
    const session = BrowserSession.resume(partway);
    const result = openFileText(exportText(finished.doc));
    if (!result.opened) throw new Error(result.reasons.join(" "));
    session.open(result.engine);
    expect(session.finished()).toBe(true);
    expect(session.canGoBack()).toBe(false);
    expect(session.snapshot().doc).toEqual(finished.doc);
  });
});
