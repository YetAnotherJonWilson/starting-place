/**
 * An in-memory D1 database with the calls `count.ts` makes, for the worker's unit tests. It runs
 * the real SQL, in Node's own SQLite.
 */

// @ts-expect-error The worker's types leave Node's out.
import { DatabaseSync } from "node:sqlite";

interface Bound { sql: string; values: unknown[] }

/** An in-memory D1 database; `rows` reads it. */
export function fakeCounts(): D1Database & { rows: (sql: string) => Record<string, unknown>[] } {
  const db = new DatabaseSync(":memory:");
  const statement = (sql: string, values: unknown[] = []) => ({ sql, values, bind: (...v: unknown[]) => statement(sql, v) });
  const counts = {
    prepare: (sql: string) => statement(sql),
    async batch(all: Bound[]) {
      return all.map((s) => db.prepare(s.sql).run(...s.values));
    },
    // Plain objects: Node's have no prototype, which `toEqual` tells apart.
    rows: (sql: string) => (db.prepare(sql).all() as Record<string, unknown>[]).map((r) => ({ ...r })),
  };
  return counts as never;
}
