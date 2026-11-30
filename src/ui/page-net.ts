/**
 * Which sign-in the page uses: the real one over the person's PDS (`../net/auth.ts`, its repo
 * `../net/repo.ts`), or the in-memory fakes of `../net/fake.ts` when a test set
 * `window.__wizardFakeRepo` before load.
 */

import { createAuth, type Auth } from "../net/auth";
import { fakeAuth, fakeInstalled } from "../net/fake";
import { createRepo } from "../net/repo";

export function pageAuth(): Auth {
  return fakeInstalled() ? fakeAuth() : createAuth((agent, did) => createRepo(agent, did));
}
