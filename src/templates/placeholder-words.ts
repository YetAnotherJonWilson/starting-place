/**
 * The notice at a signed-out person's first new data type (`builder/ui-spec.md` § 1 item 11
 * and § 6 item 15, in appspec-design; not drawn, `notes/stage4-inventory.md` § 2 gap 1): the
 * banner's form, in the warning color, since it does not stop the work. The words follow the
 * ruling: the type will not be published and its name is a placeholder; signing in gives a
 * published type under the person's own handle; records an earlier download wrote under the
 * placeholder name are left behind.
 */

import type { BannerWords } from "./page-words";

/** The notice, naming the app's first new data type. */
export function placeholderNotice(typeName: string): BannerWords {
  return {
    tone: "warn",
    mark: "!",
    sentence: `You’re not signed in, so ${typeName} will not be published, and the name its records are saved under is a placeholder.`,
    detail:
      "Signing in gives your new data types a published name under your own handle; records an earlier download wrote under the placeholder name are then left behind.",
    action: "Got it",
  };
}
