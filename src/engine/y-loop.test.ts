/**
 * Two requirements left with no data at once: a type being drafted is finished (T7, T8,
 * T9) before T6 asks about the other requirement; and the engine never makes an id it
 * made before in the session, even after the item holding it was deleted.
 */

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { WorkingAppSpec } from "../templates";
import { Engine } from "./engine";
import { openDocument, remove } from "./door";
import { newId } from "./ids";
import { stripAnnotations } from "./replay";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const grocery = (): WorkingAppSpec =>
  stripAnnotations(
    JSON.parse(readFileSync(resolve(root, "fixtures", "01-grocery-list-single-user.appspec.json"), "utf8")),
  ) as WorkingAppSpec;
const asked = (e: Engine): string | undefined => {
  const q = e.nextQuestion();
  return q === undefined ? undefined : `${q.templateId}:${q.target ?? ""}`;
};

describe("two requirements lose their data at once", () => {
  it("the first one's new type is finished before the second is asked", () => {
    const d = grocery();
    d.requirements.push(
      { id: "r9", type: "read", answerIds: ["a4"], description: "see the items again", dataTypeIds: ["dt-item"] },
      { id: "r10", type: "read", answerIds: ["a4"], description: "count the items", dataTypeIds: ["dt-item"] },
    );
    const engine = openDocument(d);
    remove(engine, { kind: "dataType", id: "dt-item" });

    // r1 and r4 lost theirs too, built by components left with no data (experiment-log entry
    // 36): r1, the first entered, is asked first.
    const first = asked(engine);
    expect(first).toBe("T6:r1");
    engine.answer({ choice: "new" });
    expect(asked(engine)).toBe(`T7:${first!.slice(3)}`);
    engine.answer({ several: true });
    expect(asked(engine)).toBe(`T8:${first!.slice(3)}`);
    engine.answer({ name: "thing" });
    const made = engine.doc.dataTypes!.find((t) => t.name === "thing")!;
    expect(engine.doc.requirements.find((r) => r.id === first!.slice(3))!.dataTypeIds).toEqual([made.id]);

    // Before the other requirement is asked, the new type's own questions run their course.
    const seen: string[] = [];
    for (let i = 0; i < 30; i++) {
      const q = asked(engine);
      if (q === undefined || (q.startsWith("T6:") && q !== first)) break;
      seen.push(q);
      if (q === `T9:${made.id}` && made.fields.length === 0) engine.answer({ fieldName: "label", required: true, fieldType: "text" });
      else if (q.startsWith("T9:")) engine.answer({ done: true });
      else if (q.startsWith("T6:")) engine.answer({ choice: "nothing-else", readFrom: "self" });
      else engine.skip();
    }
    expect(seen).toContain(`T9:${made.id}`);
    expect(asked(engine)).toBe("T6:r4");
    // The other requirement may now pick the new type as one already in the app.
    engine.answer({ choice: "existing", dataTypeId: made.id });
    expect(engine.doc.requirements.find((r) => r.id === "r4")!.dataTypeIds).toEqual([made.id]);
  });
});

describe("ids are never made twice in a session", () => {
  it("a deleted requirement's id is not given to a new one", () => {
    const d = grocery();
    d.requirements.push({ id: "r9", type: "read", answerIds: ["a4"], description: "see the items again", dataTypeIds: ["dt-item"] });
    const engine = openDocument(d);
    expect(newId({ doc: engine.doc, session: engine.session }, "requirement")).toBe("r10");
    remove(engine, { kind: "requirement", id: "r9" });
    expect(newId({ doc: engine.doc, session: engine.session }, "requirement")).toBe("r10");
  });

  it("an id made and then deleted is not made again, across a save and load", () => {
    const d = grocery();
    d.requirements.push({ id: "r9", type: "read", answerIds: ["a4"], description: "see the items again", dataTypeIds: ["dt-item"] });
    const engine = openDocument(d);
    remove(engine, { kind: "requirement", id: "r9" });
    const reloaded = Engine.load(JSON.parse(JSON.stringify(engine.save())));
    expect(newId({ doc: reloaded.doc, session: reloaded.session }, "requirement")).toBe("r10");
  });
});
