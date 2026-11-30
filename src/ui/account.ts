/**
 * Who is signed in on this page, for the builder's header (`builder/ui-spec.md` § 1 *Across
 * every screen*, in appspec-design): the account `./page.ts` restored, what Sign out and the
 * header's Sign in do, and whether a sign-in is under way, so the header's Sign in reads
 * "Signing in" while the sign-in card's does.
 */

import type { Account } from "../net/auth";

interface State {
  account?: Account;
  signOut?: () => void;
  signIn?: () => void;
  signingIn: boolean;
}

const state: State = { signingIn: false };
const listeners = new Set<() => void>();

function changed(): void {
  for (const fn of listeners) fn();
}

/** The page's account, and what its Sign out does; `undefined` for a person not signed in. */
export function setPageAccount(account: Account | undefined, signOut?: () => void): void {
  if (account === undefined) delete state.account;
  else state.account = account;
  if (signOut === undefined) delete state.signOut;
  else state.signOut = signOut;
  changed();
}

/** What the builder header's Sign in does, for a person not signed in. */
export function setBuilderSignIn(fn: () => void): void {
  state.signIn = fn;
  changed();
}

/** A sign-in started (the page is about to leave) or came back to its card. */
export function setSigningIn(on: boolean): void {
  if (state.signingIn === on) return;
  state.signingIn = on;
  changed();
}

export function pageAccount(): Account | undefined {
  return state.account;
}

export function accountState(): Readonly<State> {
  return state;
}

/** Calls `fn` on each change of the account, the handlers or the signing-in state. */
export function onAccountChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
