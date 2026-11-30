/**
 * The words every card shares and the words of the page around the cards: the card's bottom
 * row and links (`builder/ui-spec.md` § 1 item 5, in appspec-design; `mockups/ui-09-question-cards.html`
 * line 256, `mockups/ui-04-layout-d.html` line 439), the failure strip (§ 1 item 13;
 * `mockups/ui-11-notices.html` scenario A step 2), the header (§ 1 item 16; ui-04 lines 305-316),
 * the banner (ui-11 scenario C) and Generate before stage 4 (`notes/experiment-log.md` entry 16).
 * Like a run's words, they are the engine side's; the UI types none of them.
 *
 * Words the drawings give are theirs. The others were chosen for stage 2 and listed in its report:
 * "Untitled app", the menu's entries, the menu button's name, the switch to the manual workflow,
 * and Generate's line. The banner's second sentences are mockup 11's, now that saving is built.
 */

/** The card's bottom row and links, and the failure strip that shows when a step is refused. */
export const CARD_WORDS = {
  back: "Back",
  skip: "Skip for now",
  retry: "Retry",
  pause: "Pause",
  exitToManual: "Exit to manual",
  failureHeading: "The wizard couldn’t take this answer",
  failureSentence: "Nothing has changed in your app. Retry sends it again; Back returns to the previous question.",
} as const;

/** The header: the app's name, the workflow it is in, Resume, the switch, and the ☰ menu. */
export const HEADER_WORDS = {
  untitled: "Untitled app",
  workflow: "workflow:",
  dialog: "dialog",
  paused: "paused",
  manual: "manual",
  resume: "Resume",
  resumeTitle: "Return to the dialog exactly where it was",
  toDialog: "Switch to dialog workflow",
  toDialogTitle: "Let the wizard pick up from the app as it stands",
  toManual: "Switch to manual workflow",
  menu: "Menu",
  export: "Export",
  openFile: "Open a file",
  editAsText: "Edit as text",
  saveToPds: "Save to PDS",
  saveNeedsSignIn: "Needs a sign-in to save to your repo.",
} as const;

/**
 * The saved mark beside the app's name and its popover (§ 1 item 10; `mockups/ui-11-notices.html`
 * `#mark`, `#pop`), the way back to the dashboard (§ 7 item 1 point 3; ui-04 `.back`) and the
 * handle's menu (§ 1 *Across every screen*). The mark's five words and the network line are the
 * spec's and the mockup's; the other popover lines were chosen for stage 3.
 */
export const SAVE_WORDS = {
  mark: {
    saving: "Saving…",
    saved: "Saved",
    unable: "Unable to save",
    "changed-elsewhere": "Changed elsewhere",
    "saved-in-browser": "Saved in this browser",
  },
  saving: "Your latest change is on its way to your repo.",
  saved: "Every change is saved to your repo a moment after you make it.",
  savedInBrowser: "Your app is kept in this browser’s storage. Sign in to save it in your own repo.",
  unable: "Your last change is not saved yet. Keep working; the mark stays until a save goes through.",
  network:
    "Can’t reach the server, so the last change is not saved yet. Your work is kept in this browser and saving picks up when the connection is back.",
  changedElsewhere: "Reload to work on the repo’s copy, or Overwrite to save this session’s copy over it.",
  reloadMissing: "This app is no longer in your repo.",
  retry: "Retry",
  reload: "Reload",
  overwrite: "Overwrite",
  dashboard: "Dashboard",
  accountMenu: "Account",
  signOut: "Sign out",
} as const;

/** One banner: its sentence, the smaller sentence after it, and its button. */
export interface BannerWords {
  tone: "error" | "warn";
  mark: string;
  sentence: string;
  detail: string;
  action: string;
}

/** The banner under the header (ui-11 scenario C), for a failure the page did not expect and for the network gone. */
export const BANNER_WORDS: { unexpected: BannerWords; offline: BannerWords } = {
  unexpected: {
    tone: "error",
    mark: "×",
    sentence: "Something went wrong on this page.",
    detail: "Your app was saved a moment ago and is safe; reloading brings it back.",
    action: "Reload",
  },
  offline: {
    tone: "warn",
    mark: "!",
    sentence: "Can’t reach the server.",
    detail: "Your work is kept in this browser; saving picks up when the connection is back.",
    action: "Try now",
  },
};

/** Generate before stage 4 (entry 16): the button, and the line after it downloads the AppSpec. */
export const GENERATE_WORDS = {
  button: "Generate",
  /** Once the app is built (§ 1 item 11). */
  update: "Update",
} as const;
