/**
 * What a sign-in was for, kept across the trip to the PDS and back (`builder/ui-spec.md` § 1
 * item 2, in appspec-design): the page leaves, so the card it was started from, the handle
 * typed, the text card's held answer and an opened file's text are kept in the tab's
 * sessionStorage and read once when the page comes back. Storage that throws or is empty
 * keeps nothing, and the page comes back as for a sign-in from the header.
 */

/** Which sign-in card the sign-in was started from. */
export type SignInKind = "app" | "page" | "header" | "returning" | "file" | "open";

export interface PendingSignIn {
  kind: SignInKind;
  handle: string;
  /** The text card's answer, for the app door. */
  held?: string;
  /** The opened file's text, for a file opened at the opening card. */
  fileText?: string;
}

const KEY = "wizard-pending-sign-in";
const KINDS: readonly SignInKind[] = ["app", "page", "header", "returning", "file", "open"];

export function keepPending(pending: PendingSignIn): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(pending));
  } catch {
    // Nothing kept: the page comes back as for a sign-in from the header.
  }
}

/** The pending sign-in, read once: it is gone after this. */
export function takePending(): PendingSignIn | undefined {
  try {
    const text = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
    if (text === null) return undefined;
    const value: unknown = JSON.parse(text);
    return isPending(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

function isPending(value: unknown): value is PendingSignIn {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    KINDS.includes(v.kind as SignInKind) &&
    typeof v.handle === "string" &&
    (v.held === undefined || typeof v.held === "string") &&
    (v.fileText === undefined || typeof v.fileText === "string")
  );
}
