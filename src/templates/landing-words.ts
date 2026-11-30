/**
 * The words of the landing's cards, the sign-in card and the not-found page
 * (`builder/ui-spec.md` § 1 items 1 and 2, § 3 item 9, § 7 items 1 and 4, in appspec-design).
 * The doors, the text card and the two sign-in cards are as `mockups/ui-17-tour-owner-header.html`
 * scene 9 draws them; the returning visitor's hint and the three failures as
 * `mockups/ui-08-landing-tour.html` scene 9 gives them; the tool's name is mockup 08's header
 * (`notes/experiment-log.md` entry 31). The not-found page, the unreadable record's page, the
 * "signing in" state's words and the dashboard's stand-in are undrawn and chosen for stage 3.
 */

export const LANDING_WORDS = {
  toolName: "AppSpec wizard",
  signIn: "Sign in",

  /** The opening card. */
  doorsHeading: "Where would you like to begin?",
  pageDoor: "Build my page from existing apps",
  appDoor: "Create an app",
  appDoorHint: "Put it on your page, or download it and deploy it elsewhere.",
  finePrintSignInBefore: "Already have a page or an app? ",
  finePrintSignIn: "Sign in",
  finePrintOpenBefore: ". Saved an app as a file? ",
  finePrintOpen: "Open it here",
  finePrintAfter: ".",

  /** The text card behind the app door. */
  questionLabel: "Question 1",
  textHeading: "What would you like to build?",
  placeholders: [
    "A list of my favorite bands I can add to",
    "A grocery list I share with my partner",
    "A reading log with stars",
    "A habit tracker only I can see",
    "Concerts I am going to",
    "A page that shows my Bluesky posts about food",
  ],
  next: "Next",
  backToDoors: "Back to the doors",
  backToQuestion: "Back to the question",
  back: "Back",

  /** The sign-in card. */
  appHeading: "Sign in to save your app in your own repo.",
  appHint: "Or continue without signing in, and your app is saved locally in this browser’s storage.",
  returningHint: "Or continue without signing in, and keep working on the app saved in this browser.",
  pageHeading: "Sign in to build your page.",
  pageLine: "Your page lives in your own repo, so it starts with a sign-in.",
  openHeading: "Sign in to open this app.",
  handleLabel: "Your handle",
  handlePlaceholder: "you.bsky.social",
  newBefore: "New to atproto? ",
  newLink: "Make an account first",
  newAfter: ".",
  newHref: "https://bsky.app",
  continueWithout: "Continue without signing in",
  signingIn: "Signing in",

  /** The three failures, each under the box with the handle kept. */
  notFound: "We could not find that handle. Check the spelling and try again.",
  refused: "You did not approve the wizard on your PDS, so nothing was saved. Try again, or continue without signing in.",
  returnFailed: "Something went wrong coming back from your PDS. Try again, or continue without signing in.",

  /** The not-found page. */
  noPage: "There is no page at this address.",
  toRoot: "Go to the front page",

  /** A record that is there and will not read. */
  unreadableHeading: "This app can’t be opened.",
  downloadAsIs: "Download as-is",
  toDashboard: "Go to the dashboard",
} as const;
