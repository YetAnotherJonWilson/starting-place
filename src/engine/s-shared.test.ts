/**
 * The data question for a shared component (`notes/experiment-log.md` entry 37, in
 * appspec-design-deploy): "add an item" and "check an item" share one checklist (entry 28).
 * Deleting their one data type brings the question back for both; the first's new type
 * re-points the shared component, and the second is asked all the same. Picking the type
 * the component already binds adds nothing to it, and nothing is left incomplete.
 */

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { Engine, type EngineSnapshot } from "./engine";
import { incomplete, pendingQuestionFor, remove } from "./door";
import { walkRun } from "./walk-run";
import type { CardAnswer } from "../templates";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const done = (): Engine =>
  Engine.load(JSON.parse(readFileSync(resolve(root, "e2e/states/s-shared-done.state.json"), "utf8")) as EngineSnapshot);

const asked = (e: Engine): string | undefined => {
  const q = e.nextQuestion();
  return q === undefined ? undefined : `${q.templateId}:${q.target ?? ""}`;
};
function cards(e: Engine, ...answers: CardAnswer[]): void {
  e.answer(walkRun(e.nextQuestion()!.run!, answers));
}
const shared = (e: Engine) => e.doc.components.find((c) => c.id === "c1")!;

describe("deleting the data type of two requirements that share one component", () => {
  it("asks r1, then r2 after r1's new type re-points the component; r2's pick adds nothing twice", () => {
    const e = done();
    expect(asked(e)).toBeUndefined();
    remove(e, { kind: "dataType", id: "dt-item" });
    expect(asked(e)).toBe("T6:r1");
    expect(pendingQuestionFor(e, { kind: "requirement", id: "r2" })).toMatchObject({ templateId: "T6", target: "r2" });

    cards(e, { pick: { choice: "new" } });
    cards(e, { several: true });
    cards(e, { name: "item" });
    const made = e.doc.dataTypes!.find((t) => t.name === "item")!;
    expect(shared(e).bindings.dataTypeIds).toEqual([made.id]);
    cards(e, { fieldName: "name" }, { fieldType: "text" }, { required: true });
    cards(e, { kind: "manual" });
    cards(e, { fieldName: "checked" }, { fieldType: "yes-no" }, { required: true });
    cards(e, { done: true });
    expect(asked(e)).toBe("T6:r1");
    cards(e, { pick: { choice: "nothing-else" } });
    expect(asked(e)).toBe("T12:c1");
    cards(
      e,
      { realization: { realization: "componentType", componentType: "checklist" } },
      { labelField: "name", checkedField: "checked" },
      { fit: "fits" },
    );

    // The component binds a type again, and r2 is still asked.
    expect(asked(e)).toBe("T6:r2");
    expect(pendingQuestionFor(e, { kind: "requirement", id: "r2" })).toMatchObject({ templateId: "T6", target: "r2" });
    cards(e, { pick: { choice: "existing", dataTypeId: made.id } });
    expect(e.doc.requirements.find((r) => r.id === "r2")!.dataTypeIds).toEqual([made.id]);
    expect(shared(e).bindings).toEqual({ requirementIds: ["r1", "r2"], dataTypeIds: [made.id] });
    expect(shared(e).componentType).toBe("checklist");
    expect(asked(e)).toBe("T6:r2");
    cards(e, { pick: { choice: "nothing-else" } });

    expect(asked(e)).toBeUndefined();
    expect(incomplete(e)).toEqual([]);
    expect(() => e.emit()).not.toThrow();
  });

  it("asks r2 once only: a skip is not asked again", () => {
    const e = done();
    remove(e, { kind: "dataType", id: "dt-item" });
    cards(e, { pick: { choice: "new" } });
    cards(e, { several: true });
    cards(e, { name: "item" });
    cards(e, { fieldName: "name" }, { fieldType: "text" }, { required: true });
    cards(e, { kind: "manual" });
    cards(e, { fieldName: "checked" }, { fieldType: "yes-no" }, { required: true });
    cards(e, { done: true });
    cards(e, { pick: { choice: "nothing-else" } });
    cards(
      e,
      { realization: { realization: "componentType", componentType: "checklist" } },
      { labelField: "name", checkedField: "checked" },
      { fit: "fits" },
    );
    expect(asked(e)).toBe("T6:r2");
    e.skip();
    expect(asked(e)).not.toBe("T6:r2");
  });
});
