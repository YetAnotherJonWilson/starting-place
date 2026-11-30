/**
 * What the open app's last Generate left (`builder/ui-spec.md` § 3 item 7 *The comparison*, in
 * appspec-design): the record's `generated` field, the last generated AppSpec, the deployed
 * address, the time, the published names and the naming the build used. The session keeps it
 * and the saver writes it with the app (`./session.ts`, `../engine/record.ts`); this module
 * reads it from the open session, tells the finished card, the corner button and the dialog
 * when it changes, and keeps the lexicons published by a run that failed before its build,
 * for the page's life only, so the dialog opened again lists them as already published
 * (§ 1 item 13).
 */

import type { Generated } from "../engine/record";
import type { AppSpec } from "../types/appspec";
import type { BrowserSession } from "./session";

let session: BrowserSession | undefined;
/** Counts the apps opened, so what is kept for one app is not shown for the next. */
let opened = 0;
/** The lexicons published on this page since the app opened, each with the definition sent. */
let publishedHere = new Map<string, string>();
const listeners = new Set<() => void>();

/** The open app's `generated` field, or `undefined` for an app never built. */
export function lastGenerated(): Generated | undefined {
  return session?.lastGenerated();
}

/** Another app opened in `s` (called after `s.open`): nothing published here yet. */
export function openedGenerated(s: BrowserSession): void {
  session = s;
  opened += 1;
  publishedHere = new Map();
  for (const fn of listeners) fn();
}

/** Which app is open: a number that changes each time another opens. */
export function appOpenedCount(): number {
  return opened;
}

/** A build succeeded, or a deploy after it: the session keeps the field, and the next save carries it. */
export function setGenerated(g: Generated): void {
  session?.recordGenerated(g);
  for (const fn of listeners) fn();
}

/** A lexicon went up during a run. */
export function notePublished(nsid: string, doc: object): void {
  publishedHere.set(nsid, sameText(doc));
}

/** Whether this definition of `nsid` was published already, by this page or by the last build's. */
export function alreadyPublished(nsid: string, doc: object, lastDocs: ReadonlyMap<string, string>): boolean {
  const text = sameText(doc);
  if (publishedHere.get(nsid) === text) return true;
  return (lastGenerated()?.published ?? []).includes(nsid) && lastDocs.get(nsid) === text;
}

/** Calls `fn` whenever the field changes or another app opens. */
export function onGenerated(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/**
 * Whether the app has changed since it was built (§ 1 item 7): the AppSpec now differs from the
 * last generated one, the description and author typed in the dialog aside.
 */
export function changedSince(now: AppSpec, g: Generated): boolean {
  const bare = (spec: AppSpec): string => sameText({ ...spec, app: { name: spec.app.name } });
  return bare(now) !== bare(g.spec);
}

/**
 * JSON text with every object's keys sorted, so two copies of the same value compare equal
 * whatever order their keys came in. A PDS stores records with sorted keys, so the last build
 * read back from the repo has a different order from the one the page emits (experiment-log
 * entry 53). Arrays keep their order, which means something.
 */
export function sameText(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    v !== null && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : v,
  );
}
