/**
 * The page at load (`builder/ui-spec.md` § 3 item 9 and § 1 item 2, in appspec-design): asks
 * the Auth for a session, finishes a sign-in that just came back, then shows what the address
 * names (`./routes.ts`). The browser's back and forward load the address they reach afresh, so
 * the builder's one history entry leads back to the landing, the dashboard or the
 * returning visitor's card as the root shows it then.
 *
 * Signing in leaves nothing of the signed-out person behind: at a signed-in load an app still
 * kept in the browser is moved to the repo and the browser's copy cleared. Sign out goes to the
 * root, loaded afresh.
 */

import { loadRecord, saveRecord, type Generated, type SavedRecord } from "../engine/record";
import type { Engine } from "../engine/engine";
import type { Account, Auth } from "../net/auth";
import { setBuilderSignIn, setPageAccount } from "./account";
import { browserApp } from "./browser-app";
import { openBuilder } from "./builder";
import { openDashboard } from "./dashboard-entry";
import { openStoredApp } from "./dashboard/open-app";
import { Landing, notFoundPage } from "./landing";
import { moveToRepo, openNewApp } from "./new-app";
import { openFileText } from "./open-file";
import { pageAuth } from "./page-net";
import { forgetHandles } from "./handle-suggest";
import { privacyPage } from "./privacy";
import { takePending, type PendingSignIn } from "./pending-sign-in";
import { ROOT, routeOf } from "./routes";
import { flushBrowser } from "./saving";

export async function startPage(): Promise<void> {
  window.addEventListener("popstate", () => location.reload());
  forgetHandles();
  // The same for everyone, so shown without asking who is signed in.
  if (routeOf(location.pathname, false).page === "privacy") return privacyPage();
  const auth = pageAuth();
  const landing = new Landing(auth);
  const { account, failed } = await auth.restore();
  const pending = takePending();
  if (account !== undefined) {
    setPageAccount(account, () => void signOut(auth));
    const kept = browserApp();
    if (kept !== undefined) await moveToRepo(account, kept, "browser");
  } else {
    // The builder header's Sign in: the returning visitor's card over the app, its copy brought up to date first.
    setBuilderSignIn(() => {
      flushBrowser();
      landing.returning();
    });
  }

  if (failed !== undefined) {
    if (pending === undefined) landing.failed("header", "", failed, {});
    else {
      // The returning visitor's card comes back over the browser's app, as it was.
      const app = pending.kind === "returning" ? browserEngine() : undefined;
      if (app !== undefined) openBuilder(app, undefined, false);
      landing.failed(pending.kind, pending.handle, failed, pending);
    }
    return;
  }
  if (account !== undefined && pending !== undefined && (await signedIn(account, pending))) return;
  await show(location.pathname, account, landing);
}

/** Sign out, then the root afresh, so nothing of the signed-in person stays on the page. */
async function signOut(auth: Auth): Promise<void> {
  try {
    await auth.signOut();
  } catch {
    // Signed out on this page whatever the PDS said.
  }
  location.assign(ROOT);
}

/** A sign-in just came back for what it was started for; false when the address decides. */
async function signedIn(account: Account, pending: PendingSignIn): Promise<boolean> {
  switch (pending.kind) {
    case "app":
      openNewApp(account, pending.held);
      return true;
    case "returning":
      // The browser's app was moved as the page loaded (`startPage`).
      if (location.pathname !== ROOT) history.replaceState(null, "", ROOT);
      openDashboard(account);
      return true;
    case "file": {
      const result = pending.fileText === undefined ? undefined : openFileText(pending.fileText);
      if (result?.opened) await moveToRepo(account, saveRecord(result.engine), "file");
      openDashboard(account);
      return true;
    }
    case "page":
    case "header":
      if (location.pathname !== ROOT) history.replaceState(null, "", ROOT);
      openDashboard(account);
      return true;
    case "open":
      return false;
  }
}

/** The browser's one app, when it reads, with its last build. */
function browserEngine(): { engine: Engine; generated?: Generated } | undefined {
  const record: SavedRecord | undefined = browserApp();
  if (record === undefined) return undefined;
  const result = loadRecord(record);
  if (!result.opened) return undefined;
  return { engine: result.engine, ...(result.generated !== undefined ? { generated: result.generated } : {}) };
}

async function show(path: string, account: Account | undefined, landing: Landing): Promise<void> {
  const route = routeOf(path, account !== undefined);
  switch (route.page) {
    case "landing": {
      const app = browserEngine();
      if (app === undefined) landing.doors();
      else {
        openBuilder(app, undefined, false);
        landing.returning();
      }
      return;
    }
    case "dashboard":
      if (path !== ROOT) history.replaceState(null, "", ROOT);
      openDashboard(account!);
      return;
    case "browser-app": {
      openBuilder({ ...browserEngine(), save: { to: "browser" } });
      return;
    }
    case "app":
      await openStoredApp(account!, route.key);
      return;
    case "sign-in-to-open":
      landing.openThisApp();
      return;
    case "not-found":
      notFoundPage(account !== undefined);
  }
}
