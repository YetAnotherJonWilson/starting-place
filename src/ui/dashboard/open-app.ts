/**
 * Opening one app of a signed-in person's repo at its address, `/build/<key>`
 * (`builder/ui-spec.md` § 3 item 9 and § 1 item 13, in appspec-design): the builder on it, the
 * not-found page when the record is gone, or the unreadable record's page with its reason. The
 * page's own route (`../page.ts`) and a tile on the shelf both open an app through this.
 */

import { loadRecord } from "../../engine/record";
import type { Account } from "../../net/auth";
import { openBuilder } from "../builder";
import { notFoundPage, unreadablePage } from "../landing";

export async function openStoredApp(account: Account, key: string): Promise<void> {
  const got = await account.repo.get(key);
  if (got === "missing") {
    notFoundPage(true);
    return;
  }
  if ("unreadable" in got) {
    unreadablePage(key, [got.unreadable], got.raw);
    return;
  }
  const result = loadRecord(got.record);
  if (result.opened) {
    const generated = result.generated !== undefined ? { generated: result.generated } : {};
    openBuilder({ engine: result.engine, ...generated, save: { to: "repo", key, cid: got.cid } });
  } else unreadablePage(key, [...new Set(result.problems.map((p) => p.sentence))], got.record);
}

