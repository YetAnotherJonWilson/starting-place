/**
 * The words of the incomplete list and of "Edit as text": the map's marks and their hover
 * text, the count by Generate and the modal (`builder/ui-spec.md` § 1 items 4 and 6, in
 * appspec-design; `mockups/ui-02-incomplete.html` lines 237-280), and the text panel (§ 1
 * item 8; not drawn). Like a run's words, they are the engine side's; the UI types none of
 * them. Each record's sentence and fix line are the incomplete list's own
 * (`src/engine/incomplete.ts`).
 *
 * Words the drawing gives are its. The others were chosen for stage 2 (task G) and listed in
 * its report: the singular forms, the group for the app as a whole, the panel's every word.
 */

/** The marks on the map's items, and the count beside Generate. */
export const MARK_WORDS = {
  /** The first line of an item's hover text. */
  heading: "Incomplete",
  count: (n: number): string => (n === 1 ? "thing still incomplete" : "things still incomplete"),
  /** The dimmed Generate button's hover text. */
  generateTitle: "Show what is still incomplete",
} as const;

/** The incomplete list's modal (ui-02 lines 256-280). */
export const LIST_WORDS = {
  title: "Not ready to generate yet",
  sub: (n: number): string =>
    `${n} ${n === 1 ? "thing is" : "things are"} still incomplete. Each one is listed under the column it lives in.`,
  /** The group headings, in the map's order; "The app" holds what is about the app as a whole. */
  groups: {
    app: "The app",
    answers: "Answers",
    requirements: "Requirements",
    data: "Data",
    components: "Components",
    views: "Views",
  },
  goTo: "go to it →",
  hint: "Continuing in the dialog picks up at the first of these.",
  close: "Close",
  manual: "Continue in manual workflow",
  dialog: "Continue in dialog workflow",
  /**
   * The fix line as the list shows it: the list is the one asking, so "the Generate list will
   * ask" is left off (ui-02 line 266 against line 233).
   */
  fixInList: (fix: string): string => fix.replace(/; the Generate list will ask\.$/, "."),
} as const;

/** The "Edit as text" panel (§ 1 item 8; `notes/experiment-log.md` entry 16). */
export const TEXT_WORDS = {
  title: "Edit as text",
  sub: "Your app’s AppSpec document. Change it here and apply it as a whole.",
  box: "The AppSpec document",
  warning: "Apply replaces your app with this text. Change it only if you are sure what each change will do.",
  notJson: "This text isn’t JSON, so it can’t be applied; look for a missing comma, quote or bracket.",
  errorsHeading: "The wizard couldn’t apply this text",
  errorsSentence: "Nothing has changed in your app. Correct the text and apply it again.",
  /** The path of a record about the document as a whole. */
  wholeDocument: "the document",
  cancel: "Cancel",
  apply: "Apply",
} as const;
