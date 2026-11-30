/**
 * The words of adding by hand and of the out-of-loop events' controls. Quoted from
 * `mockups/ui-04-layout-d.html`'s manual knob where it draws them ("Add answer", its
 * placeholder, "Add requirement", "Name", "Add", "Add a view", the Components note); the rest
 * are marked "chosen" and listed in the task's report, in the voice of ui-09 scenarios D to K.
 */

export const ADD = {
  add: "Add",
  cancel: "Cancel",
  answerTitle: "Add answer",
  /** Chosen: the box's label for a screen reader (ui-04 draws the title and the placeholder). */
  answerLabel: "Answer",
  answerPlaceholder: "What should the app let you do?",
  requirementTitle: "Add requirement",
  /** Chosen. */
  requirementLabel: "Requirement",
  requirementPlaceholder: "Name",
  kind: "Kind",
  /** Chosen. */
  typeTitle: "Add data type",
  componentTitle: "Add component",
  forRequirement: "For",
  noRequirement: "no requirement yet",
  name: "Name",
  viewTitle: "Add a view",
  tilesNote: "drag a tile into the App Preview to place it",
};

/** Chosen, all of them (gap 13): the out-of-loop events' controls. */
export const EVENTS = {
  newThought: "Tell the wizard something new",
  newThoughtTitle: "The wizard asks what else the app should do",
  againTitle: "Ask the wizard again",
  againLabel: "About",
  againFields: (type: string): string => `more fields for “${type}”`,
  againRead: (read: string): string => `what “${read}” shows`,
  ask: "Ask",
  combine: "Combine with…",
  combineTitle: "Combine two components",
  combineWith: "Combine with",
  combineButton: "Combine",
};
