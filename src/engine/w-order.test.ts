/**
 * Questions about things come in the order the things were entered: two answers, each a
 * change to the same type, then "that's everything". Each requirement gets its own
 * component, and "How should it be shown?" (T12) is asked for the first answer's component
 * first.
 */

import { describe, expect, it } from "vitest";
import { Engine } from "./engine";

const asked = (e: Engine): string | undefined => {
  const q = e.nextQuestion();
  return q === undefined ? undefined : `${q.templateId}:${q.target ?? ""}`;
};

function twoAnswersOnOneType(): Engine {
  const e = Engine.start();
  const answers: unknown[] = [
    { fit: "core" },
    { archetype: "do-led", name: "Checklist" },
    { id: "a1", text: "Add an item" },
    { substrate: "data", actor: "user" },
    { mode: "keep-as-one", requirements: [{}] },
    { description: "add an item" },
    { choice: "new" },
    { several: true },
    { id: "dt-item", name: "Item" },
    { fieldName: "name", required: true, fieldType: "text" },
    { kind: "manual" },
    { fieldName: "done", required: true, fieldType: "yes-no" },
    { done: true },
    { choice: "nothing-else" },
    { id: "a2", text: "Check an item" },
    { substrate: "data", actor: "user" },
    { mode: "keep-as-one", requirements: [{}] },
    { description: "check an item" },
    { choice: "existing", dataTypeId: "dt-item" },
    { choice: "nothing-else" },
  ];
  for (const a of answers) {
    expect(e.nextQuestion()).toBeDefined();
    e.answer(a);
  }
  expect(asked(e)).toBe("T2:");
  e.answer({ done: true });
  return e;
}

describe("after intake ends, components are asked about in the order their answers were given", () => {
  it("T15 and T12 come for the first answer's requirement before the second's", () => {
    const e = twoAnswersOnOneType();
    const seen: string[] = [];
    for (let i = 0; i < 6; i++) {
      const q = e.nextQuestion();
      if (q === undefined || q.templateId === "T20") break;
      seen.push(`${q.templateId}:${q.templateId === "T12" ? e.doc.components.find((c) => c.id === q.target)?.bindings.requirementIds?.join() : q.target}`);
      if (q.templateId === "T15") e.answer({ groups: [{ name: e.doc.requirements.find((r) => r.id === q.target)!.description, requirementIds: [q.target!] }] });
      else e.answer({ realization: "componentType", componentType: "form" });
    }
    expect(seen).toEqual(["T15:r1", "T12:r1", "T15:r2", "T12:r2"]);
    // Placement follows the same order: the first answer's component is placed first.
    expect(asked(e)).toBe(`T20:${e.doc.components.find((c) => c.bindings.requirementIds?.includes("r1"))!.id}`);
  });
});
