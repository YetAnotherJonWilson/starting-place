/**
 * A search box and a filter narrowing the same calendar, walked through the wizard's own cards
 * in both orders (triage B7, ruled 2026-12-11): a search box's link stays bare, complete
 * whatever inputs the calendar declares, and it is never asked which input it fills.
 */
import { describe, expect, it } from "vitest";
import { DriverSession } from "../driver/driver";
import type { CardAnswer } from "../templates";
import { planProject } from "../generator/plan";

/** The planner up to its search and filter answers: a Plan with kind, title and day, a form, a calendar. */
const START: CardAnswer[][] = [
  [{"fit": "core"}],
  [{"name": "Planner", "description": "", "archetype": "do-led"}],
  [{"text": "Add the things I have planned"}],
  [{"saved": "yes"}, {"who": "user"}],
  [{"mode": "one"}],
  [{"description": "add a plan"}],
  [{"pick": {"choice": "new"}}],
  [{"several": true}],
  [{"name": "Plan"}],
  [{"fieldName": "kind"}, {"fieldType": "enum"}, {"required": true}],
  [{"kind": "manual"}],
  [{"values": [{"entry": "value", "value": "work"}, {"entry": "value", "value": "home"}, {"entry": "value", "value": "social"}]}],
  [{"fieldName": "title"}, {"fieldType": "text"}, {"required": true}],
  [{"fieldName": "day"}, {"fieldType": "date"}, {"required": true}],
  [{"done": true}],
  [{"pick": {"choice": "nothing-else"}}],
  [{"text": "See my plans on a calendar"}],
  [{"saved": "yes"}, {"who": "app"}],
  [{"mode": "one"}],
  [{"description": "my plans on a calendar"}],
  [{"pick": {"choice": "existing", "dataTypeId": "dt1"}}],
  [{"pick": {"choice": "nothing-else"}}, {"from": "self"}],
];
const SEARCH_ANSWER: CardAnswer[][] = [
  [{"text": "Find a plan by typing words from it"}],
  [{"saved": "no"}, {"who": "user"}],
  [{"mode": "one"}],
  [{"description": "find a plan by its words"}],
];
const FILTER_ANSWER: CardAnswer[][] = [
  [{"text": "Show only one kind of plan"}],
  [{"saved": "no"}, {"who": "user"}],
  [{"mode": "one"}],
  [{"description": "show only one kind of plan"}],
];
/** "Open a plan to read it", then the form and the calendar. */
const MIDDLE: CardAnswer[][] = [
  [{"text": "Open a plan to read it"}],
  [{"saved": "yes"}, {"who": "app"}],
  [{"mode": "one"}],
  [{"description": "one plan"}],
  [{"pick": {"choice": "existing", "dataTypeId": "dt1"}}],
  [{"pick": {"choice": "nothing-else"}}, {"from": "self"}],
  [{"done": true}],
  [{"share": "each"}],
  [{"realization": {"realization": "componentType", "componentType": "form"}}, {"fit": "fits"}],
  [],
  [{"realization": {"realization": "componentType", "componentType": "calendar"}}, {"dateField": "day"}, {"fit": "fits"}],
];
const SEARCH_COMPONENT: CardAnswer[][] = [
  [{"where": {"place": "wire"}}],
  [{"realization": {"realization": "componentType", "componentType": "search"}}, {"fit": "fits"}],
  [{"readComponentId": "c2"}],
];
const FILTER_COMPONENT: CardAnswer[][] = [
  [{"where": {"place": "wire"}}],
  [{"realization": {"realization": "componentType", "componentType": "filter"}}, {"fit": "fits"}],
  [{"readComponentId": "c2"}],
];
/** The page of one plan, and the home page. */
const END: CardAnswer[][] = [
  [],
  [{"realization": {"realization": "componentType", "componentType": "detail"}}, {"fit": "fits"}],
  [{"viewName": "Home"}],
  [{}],
];

function walk(answers: CardAnswer[][]): DriverSession {
  const driver = DriverSession.start();
  for (const step of answers) expect(driver.answerCards(step)).toEqual({ accepted: true });
  expect(driver.question()).toBeUndefined();
  return driver;
}

describe("a search box and a filter on one calendar", () => {
  const orders: [string, CardAnswer[][]][] = [
    ["search box first", [...START, ...SEARCH_ANSWER, ...FILTER_ANSWER, ...MIDDLE, ...SEARCH_COMPONENT, ...FILTER_COMPONENT, ...END]],
    ["filter first", [...START, ...FILTER_ANSWER, ...SEARCH_ANSWER, ...MIDDLE, ...FILTER_COMPONENT, ...SEARCH_COMPONENT, ...END]],
  ];
  for (const [order, answers] of orders) {
    it(`${order}: nothing is left unfinished, the search box's link is bare, and the built calendar is narrowed by both`, () => {
      const driver = walk(answers);
      expect(driver.peek().holes).toEqual([]);
      const doc = driver.state().snapshot.doc;
      const search = doc.components.find((c) => c.componentType === "search")!;
      const filter = doc.components.find((c) => c.componentType === "filter")!;
      expect(search.parameterizes).toBe("c2");
      expect(filter.parameterizes).toEqual({ target: "c2", input: "kind" });
      const finished = driver.finish("did:plc:example");
      if (finished.outcome !== "emitted") throw new Error(`not emitted: ${JSON.stringify(finished)}`);
      const calendar = planProject(finished.appspec, { handle: "alice.example.com" }).components.find((p) => p.component.id === "c2")!;
      expect(calendar.searched).toBe(true);
      expect(calendar.filtered).toEqual({ field: "kind" });
    });
  }
});
