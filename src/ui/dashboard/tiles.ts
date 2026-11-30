/**
 * What one tile on the shelf says, worked out from the repo's summary of an app
 * (`builder/ui-spec.md` § 1 item 3, § 7 item 1 point 5, § 1 item 13, in appspec-design): its
 * name, whether it is finished and what is left, "Last saved …", and the three columns of its
 * diagram for the thumbnail. Apart from the page so it can be tested without one.
 *
 * Finished is the builder's own test (`../session.ts`): no question left and the one
 * incomplete list empty. What is left is the count of that list's records.
 */

import { incomplete } from "../../engine/door";
import { loadRecord } from "../../engine/record";
import type { AppSummary } from "../../net/repo";
import type { WorkingAppSpec } from "../../templates";
import { DASHBOARD_WORDS as W } from "./words";

/** The names in the three columns of the map: data types, components and pages. */
export interface Miniature {
  data: string[];
  components: string[];
  pages: string[];
}

export type Tile =
  | { kind: "app"; key: string; name: string; finished: boolean; left: string[]; saved?: string; miniature: Miniature }
  | { kind: "unreadable"; key: string; name: string; reason: string; saved?: string };

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

const sameDay = (a: Date, b: Date): boolean =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/** "Last saved …" for a time, as of now; undefined when the time does not read. */
export function lastSaved(at: string, now: Date = new Date()): string | undefined {
  const then = new Date(at);
  if (at === "" || Number.isNaN(then.getTime())) return undefined;
  const ago = now.getTime() - then.getTime();
  if (ago < MINUTE) return W.savedJustNow;
  if (ago < HOUR) return W.savedMinutes(Math.floor(ago / MINUTE));
  if (sameDay(then, now)) return W.savedHours(Math.floor(ago / HOUR));
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(then, yesterday)) return W.savedYesterday;
  const date = then.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    ...(then.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}),
  });
  return W.savedOn(date);
}

const nameOf = (doc: WorkingAppSpec | undefined): string => {
  const name = doc?.app?.name;
  return name === undefined || name.trim() === "" ? W.untitled : name;
};

function miniatureOf(doc: WorkingAppSpec): Miniature {
  return {
    data: (doc.dataTypes ?? []).map((t) => t.name),
    components: doc.components.map((c) => c.name),
    pages: doc.views.map((v) => v.name),
  };
}

/** The tile for one summary. */
export function tileOf(summary: AppSummary, now: Date = new Date()): Tile {
  const saved = lastSaved(summary.updatedAt, now);
  const at = saved !== undefined ? { saved } : {};
  const record = summary.record;
  if (record === undefined) {
    return { kind: "unreadable", key: summary.key, name: W.untitled, reason: summary.unreadable ?? W.unreadable, ...at };
  }
  let result: ReturnType<typeof loadRecord>;
  try {
    result = loadRecord(record);
  } catch {
    return { kind: "unreadable", key: summary.key, name: nameOf(record.document), reason: W.unreadable, ...at };
  }
  if (!result.opened) {
    const reason = result.problems[0]?.sentence ?? W.unreadable;
    return { kind: "unreadable", key: summary.key, name: nameOf(record.document), reason, ...at };
  }
  const engine = result.engine;
  const records = incomplete(engine).length;
  const asking = engine.nextQuestion() !== undefined;
  const finished = records === 0 && !asking;
  const left = finished ? [] : [records > 0 ? W.left(records) : W.questionsLeft, W.leftLine];
  return { kind: "app", key: summary.key, name: nameOf(engine.doc), finished, left, ...at, miniature: miniatureOf(engine.doc) };
}
