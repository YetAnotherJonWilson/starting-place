/**
 * Opening the builder (`builder/ui-spec.md` § 3 item 9, in appspec-design). The workspace is
 * started once per page load, the first time a route or a card opens the builder; opening it
 * again on another app replaces the app, as a file opened from ☰ does. Opening the builder
 * pushes one history entry when it is given an address to push; nothing inside the builder
 * touches history, but for the address taking a new record's key once the repo gives it
 * (`./saving.ts`).
 *
 * Each app opened starts its own saving (`./saving.ts`): the repo's for a person signed in,
 * the browser's otherwise. An app opened behind a card starts saving only when the builder
 * comes forward, so an app looked at and turned away from is never kept.
 */

import { Engine, type EngineSnapshot } from "../engine/engine";
import type { Generated } from "../engine/record";
import { wireIncomplete } from "./incomplete";
import { wireFiles } from "./files";
import { BrowserSession } from "./session";
import { wireTextPanel } from "./text-panel";
import { wireSlotTaps } from "./layout/slot-taps";
import { startWorkspace, type Frame } from "./workspace";
import { hideSheet } from "./sheet";
import { pageAccount } from "./account";
import { wireHeaderAccount } from "./header-account";
import { wirePlaceholder } from "./placeholder";
import { openedGenerated } from "./generated";
import { beginSaving, sessionChanged, stopSaving, type SaveAt, type SaveStart } from "./saving";

/** The app the builder opens on: a new one, a saved state, or an engine read from a record or a file. */
export interface BuilderStart {
  snapshot?: EngineSnapshot;
  engine?: Engine;
  /** The app's last build, from its saved record. */
  generated?: Generated;
  /** The landing's text card's answer, taken as the first answer once the framing and name cards are answered. */
  firstAnswer?: string;
  /** Where the app is saved: by default the repo's new record for a person signed in, the browser otherwise. */
  save?: SaveAt;
  /** Save at once (an app from a file), not on the first change. */
  saveNow?: boolean;
}

let opened: { session: BrowserSession; frame: Frame } | undefined;
/** The answer the workspace takes once its first sentence is asked; it clears it then. */
const opening: { firstAnswer?: string } = {};
/** The saving of an app opened behind a card, begun when the builder comes forward. */
let heldSave: SaveStart | undefined;

/** The open builder's session, or `undefined` before the builder opens. */
export function builderSession(): BrowserSession | undefined {
  return opened?.session;
}

/**
 * Opens the builder on an app: draws the workspace behind whatever card is shown, or, with
 * `show`, takes the card away. `push` is the address to push, when opening changes the address.
 */
export function openBuilder(start: BuilderStart, push?: string, show = true): void {
  if (start.firstAnswer !== undefined) opening.firstAnswer = start.firstAnswer;
  else delete opening.firstAnswer;
  const engine = start.engine ?? (start.snapshot !== undefined ? Engine.load(start.snapshot) : Engine.start());
  // The app open now stops saving before another replaces it.
  stopSaving();
  if (opened === undefined) {
    const session = BrowserSession.start();
    session.onChange(sessionChanged);
    wirePlaceholder(session);
    session.open(engine, start.generated);
    openedGenerated(session);
    document.getElementById("workspace")!.hidden = false;
    const frame = startWorkspace(session, opening);
    wireIncomplete(session, frame);
    wireTextPanel(session, frame);
    wireFiles(frame, session, (file) => fileOpened(file));
    wireSlotTaps(document.getElementById("workspace")!);
    wireHeaderAccount(frame, session);
    opened = { session, frame };
  } else {
    opened.session.open(engine, start.generated);
    openedGenerated(opened.session);
    opened.frame.redraw();
  }
  const save: SaveStart = {
    at: start.save ?? (pageAccount() !== undefined ? { to: "repo" } : { to: "browser" }),
    ...(start.saveNow === true ? { now: true } : {}),
  };
  if (push !== undefined && location.pathname !== push) history.pushState(null, "", push);
  if (show) {
    heldSave = undefined;
    beginSaving(opened.session, save);
    hideSheet();
    focusBuilder();
  } else heldSave = save;
}

/** An app opened from a file in ☰: a new record, or the browser's one app, saved at once (§ 1 item 9). */
function fileOpened(engine: Engine): void {
  if (opened === undefined) return;
  stopSaving();
  opened.session.open(engine);
  openedGenerated(opened.session);
  opened.frame.redraw();
  beginSaving(opened.session, {
    at: pageAccount() !== undefined ? { to: "repo" } : { to: "browser" },
    now: true,
    address: "replace",
  });
}

/** The builder already open behind a card comes forward, the address pushed. */
export function revealBuilder(push: string): void {
  if (location.pathname !== push) history.pushState(null, "", push);
  if (opened !== undefined && heldSave !== undefined) beginSaving(opened.session, heldSave);
  heldSave = undefined;
  hideSheet();
  focusBuilder();
}

/** Focus where the builder wants it: its open card, or the page's top. */
function focusBuilder(): void {
  const card = document.getElementById("card");
  if (card !== null && !card.hidden) card.focus();
}
