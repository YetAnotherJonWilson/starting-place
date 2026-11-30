/**
 * The finished card's words (`builder/ui-spec.md` § 1 item 7, in appspec-design; drawn in
 * `mockups/ui-28-finished-card.html` scene 1 and its words ruled there 2026-11-23). The card
 * shows when no question is left, the document has no holes and the generation gate would
 * find nothing (`notes/experiment-log.md` entry 5). Like every card's words, these are the
 * engine side's; the UI types none of them.
 *
 * Back, "Change something" and Generate as buttons, Close as a link (ruled 2026-11-22). Back's
 * label is every card's (`./page-words.ts`).
 */

import type { WorkingAppSpec } from "./support";

/** The finished card, as the UI draws it. */
export interface FinishedCard {
  heading: string;
  sentence: string;
  /** The label of the link that takes the card away and leaves the map as it is: the pause. */
  close: string;
  /** The label of the button that leaves the questions for the manual workflow. */
  changeSomething: string;
  /** The label of the main button. */
  generate: string;
}

/** The finished card for the app as it stands: scene 1, the description complete, the app not yet built. */
export function finishedCard(doc: WorkingAppSpec): FinishedCard {
  return {
    heading: `${doc.app?.name ?? "The app"} is ready to generate.`,
    sentence:
      "Every question is answered and nothing on the map is left incomplete. Generate builds the app and puts it on your dashboard.",
    close: "Close",
    changeSomething: "Change something",
    generate: "Generate",
  };
}

/**
 * The card once the app is built (§ 1 item 7, ui-28 scene 2), as stage 4 draws it
 * (`notes/experiment-log.md` entry 40 point 1): the dashboard is left out, so the heading drops
 * "and on your dashboard", the result is the address alone, and the card has no "Open the
 * dashboard"; its main button is Update only when the app has changed since it was built.
 */
export interface BuiltCard {
  heading: string;
  /** Only when the app has changed since it was built. */
  sentence?: string;
  /** The address row, when the app has an address. */
  atAddress: string;
  openApp: string;
  close: string;
  changeSomething: string;
  /** The main button, only when the app has changed since it was built. */
  update?: string;
}

export function builtCard(doc: WorkingAppSpec, changed: boolean, hasAddress: boolean): BuiltCard {
  const name = doc.app?.name ?? "The app";
  return {
    heading: changed ? `${name} has changed since it was built.` : `${name} is built.`,
    ...(changed
      ? {
          sentence: hasAddress
            ? "The version at its address is the one you built before. Update builds the app again and replaces it."
            : "Update builds the app again.",
          update: "Update",
        }
      : {}),
    atAddress: "At its address",
    openApp: "Open the app",
    close: "Close",
    changeSomething: "Change something",
  };
}
