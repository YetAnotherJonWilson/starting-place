/**
 * The generate dialog's words (`builder/ui-spec.md` § 1 items 11 and 13, § 6 item 15, in
 * appspec-design; drawn in `mockups/ui-22-library-contents.html` scene 4,
 * `mockups/ui-27-generate-dialog.html` scenes 1 to 4, 6 and 8, and the Update form and the
 * breaking-records warning in `mockups/ui-02-incomplete.html`, each ruled as drawn with its
 * words). Stage 4 runs publish, build, deploy and download only (`notes/experiment-log.md`
 * entry 40 point 1): the dashboard, permission and listing lines are left out, and the build's
 * words drop the dashboard, "The app will be built." and "Build the app". Words no drawing
 * gives are marked "not drawn"; the UI types none of these.
 */

/** "2 lexicons", "1 lexicon". */
const lexicons = (n: number): string => `${n} ${n === 1 ? "lexicon" : "lexicons"}`;

const NUMBER = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
/** A count in a sentence, "two" (scene 8's note), digits past ten. */
const said = (n: number): string => NUMBER[n] ?? String(n);

/** Not drawn: what the step before has left standing, in a failure block or a stopped note. */
function standing(published: number, inStep: boolean): string {
  if (published === 0) return "";
  if (inStep) {
    return published === 1
      ? "The first lexicon is published and stays published. "
      : `The first ${said(published)} lexicons are published and stay published. `;
  }
  return published === 1
    ? "The lexicon is published and stays published. "
    : `The ${said(published)} lexicons are published and stay published. `;
}

export const GENERATE_DIALOG_WORDS = {
  // ---- the first screen (ui-22 scene 4; ui-02's Update form) ----
  title: (name: string, update: boolean) => `${update ? "Update" : "Generate"} ${name}`,
  description: "Description",
  author: "Author",
  deploy: "Deploy to an address",
  download: "Download the source",
  /** Scene 3: the download is all Generate makes for a person not signed in. */
  downloadFixed: "what Generate makes without a sign-in",
  needsSignIn: "Needs a sign-in: a running app runs as its author",
  whatWillHappen: "What will happen",
  willPublish: (n: number) => `${lexicons(n)} will be published: `,
  alreadyPublished: "Already published: ",
  /** Scene 3: in place of the published names. Singular not drawn. */
  notPublished: (n: number) =>
    n === 1
      ? "Not published: your new data type, since you are not signed in. Its name is a placeholder:"
      : `Not published: your ${n} new data types, since you are not signed in. Their names are placeholders:`,
  notPublishedMore:
    "Sign in and they are published under your own handle at the next Generate. Records this download has written under the placeholder names are left behind then.",
  willBuild: "The app will be built.",
  willDeploy: (replacing: boolean) => `The app will be deployed to its address${replacing ? ", replacing the version there now" : ""}.`,
  willDownload: "The source will download as ",
  cancel: "Cancel",
  start: (update: boolean) => (update ? "Update" : "Generate"),
  /** ui-02's warning; the two ways out not drawn for any change but its own. */
  breakingTitle: "This change breaks existing records",
  breakingBack: "Go back and undo this change, or",
  breakingAnyway: "update anyway and fix those records by hand.",

  // ---- the steps (scene 1); the build's and the download's labels not drawn ----
  publishStep: (n: number) => `Publish ${lexicons(n)}`,
  buildStep: "Build the app",
  deployStep: (replacing: boolean) => `Deploy it to its address${replacing ? ", replacing the version there now" : ""}`,
  downloadStep: "Download the source",
  lexiconState: { done: "published", run: "publishing", fail: "not published", stop: "not published", todo: "" },
  /** Not drawn: each step's state, for a screen reader, the marks standing for it on screen. */
  stepState: { todo: "not started", run: "running", done: "done", fail: "failed", stop: "stopped" },

  // ---- running, done, failed, stopped (scenes 1, 2, 4, 7, 8) ----
  running: (name: string, update: boolean) => `${update ? "Updating" : "Generating"} ${name}`,
  runningLead: "This can take a minute.",
  stop: (update: boolean) => (update ? "Stop updating" : "Stop generating"),
  done: (name: string, update: boolean) => `${name} is ${update ? "updated" : "built"}`,
  atAddress: "At its address",
  openApp: "Open the app",
  close: "Close",
  retry: "Retry",
  failed: (name: string, update: boolean) => `${update ? "Updating" : "Generating"} ${name} failed`,
  /** Scene 7, the dashboard left out; "updated" not drawn. */
  builtNotDeployed: (name: string, update: boolean) => `${name} is ${update ? "updated" : "built"}, but not deployed`,
  stopped: (name: string, update: boolean) => `You stopped ${update ? "updating" : "generating"} ${name}`,
  continue: (update: boolean) => (update ? "Continue updating" : "Continue generating"),

  /** The failure block's heading: by an error, or by the time limit (scene 4); build and download not drawn. */
  failHead: {
    publish: (nsid: string, slow: boolean) => (slow ? `Publishing ${nsid} took too long` : `Couldn't publish ${nsid}`),
    build: (name: string, slow: boolean) => (slow ? `Building ${name} took too long` : `Couldn't build ${name}`),
    deploy: (name: string, slow: boolean) => (slow ? `Deploying ${name} took too long` : `Couldn't deploy ${name} to its address`),
    download: (_name: string, slow: boolean) => (slow ? "Making the download took too long" : "Couldn't make the download"),
  },
  /** What stands, then what is missing, then what Retry does (scenes 4 and 7, the dashboard and the listing left out). */
  failBody: {
    beforeBuild: (published: number, inStep: boolean) =>
      `${standing(published, inStep)}Nothing after this step has run, and your app is as it was. Retry picks up from here.`,
    deploy: (downloadAfter: boolean) =>
      `The app is built. It is not at its address${downloadAfter ? ", and the source has not downloaded" : ""}. Retry picks up at the deploy.`,
    download: "The app is built. The source has not downloaded. Retry picks up from here.",
  },
  /** The reason as returned, after the call's name (scene 4). */
  reason: (call: string, why: string) => `${call}: ${why}`,
  /** Scene 4's slow reason; for the build and the download, not drawn. */
  noAnswer: "no answer within the time limit",
  notFinished: "not finished within the time limit",
  /** Scene 8's note, generalized. */
  stoppedNote: (published: number, inStep: boolean) => `Stopped here. ${standing(published, inStep)}Nothing after this step has run.`,
} as const;
