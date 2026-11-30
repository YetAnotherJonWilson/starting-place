/**
 * The words of Export and Open a file (`builder/ui-spec.md` § 1 items 9 and 13, in
 * appspec-design): the replace confirm a person not signed in sees before a file replaces the
 * app open now, and the reason in place when a file will not open. Neither is drawn (Appendix B);
 * these were chosen for stage 2 in the voice of ui-09 scenarios D to K and ui-11's failure strip,
 * and listed in its report. The sentences of each reason come from the engine
 * (`src/engine/record.ts`, `src/engine/validate.ts`); the two here are for what never reaches it.
 */

export const FILE_WORDS = {
  /** The file's name when the app has none yet: "Untitled app" as a file name. */
  untitledFile: "untitled-app",
  /** The replace confirm. */
  replaceHeading: "Open a file in place of this app?",
  replaceSentence: "The file’s app replaces the one open now, which is not kept anywhere else. Export it first to keep a copy.",
  exportFirst: "Export first",
  chooseFile: "Choose a file",
  cancel: "Cancel",
  /** The reason in place. */
  refusedHeading: "This file couldn’t be opened",
  refusedSentence: "Your app is just as it was.",
  chooseAnother: "Choose another file",
  close: "Close",
  /** More reasons than are listed: "and 4 more". */
  more: (n: number): string => `…and ${n} more.`,
  /** Reasons for what never reaches the engine. */
  notJson: "This file is not an AppSpec: its text is not JSON.",
  notAppSpec: "This file holds JSON, but not an AppSpec.",
  damaged: "This file’s AppSpec is damaged, so the builder cannot read it.",
  unreadable: "The browser could not read this file.",
} as const;
