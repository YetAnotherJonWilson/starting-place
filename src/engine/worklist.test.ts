/**
 * Milestone-1 unit tests: the dispatcher on synthetic sessions — no catalog semantics, no
 * fixtures. Each test states which part of the ratified policy it exercises (DQ-50,
 * decisions.md 2026-07-31, + the 2026-08-01 addendum).
 */

import { describe, expect, it } from "vitest";
import { Worklist } from "./worklist";

/** Dispatch everything, returning `templateId:target` keys in dispatch order. */
function drain(wl: Worklist): string[] {
  const order: string[] = [];
  for (let item = wl.next(); item !== undefined; item = wl.next()) {
    order.push(`${item.templateId}:${item.target ?? ""}`);
  }
  return order;
}

describe("queued order (the addendum's baseline)", () => {
  it("with no chain in progress, items dispatch first queued, first asked", () => {
    const wl = new Worklist();
    wl.enqueue({ templateId: "T4", target: "r1", answerId: "a1" });
    wl.enqueue({ templateId: "T5", target: "r2", answerId: "a1" });
    wl.enqueue({ templateId: "T4", target: "r3", answerId: "a1" });
    expect(drain(wl)).toEqual(["T4:r1", "T5:r2", "T4:r3"]);
  });

  it("returns undefined when empty", () => {
    expect(new Worklist().next()).toBeUndefined();
  });
});

describe("depth-first per answer (DQ-50)", () => {
  it("prefers the chain in progress over an older item from another answer", () => {
    const wl = new Worklist();
    wl.enqueue({ templateId: "T3", target: "a1", answerId: "a1" });
    wl.enqueue({ templateId: "T3", target: "a2", answerId: "a2" });
    expect(wl.next()?.target).toBe("a1");
    // Answering a1's T3 queues follow-ups — enqueued AFTER a2's item, but same chain.
    wl.enqueue({ templateId: "T4", target: "r1", answerId: "a1" });
    expect(wl.next()?.target).toBe("r1"); // a1's chain continues; a2 waits
    expect(wl.next()?.target).toBe("a2"); // a1 drained — a2's chain starts
  });

  it("follows a chain through transitive enqueues (T4 → T6 → data modeling)", () => {
    const wl = new Worklist();
    wl.enqueue({ templateId: "T4", target: "r1", answerId: "a1" });
    wl.enqueue({ templateId: "T3", target: "a2", answerId: "a2" });
    expect(wl.next()?.templateId).toBe("T4");
    wl.enqueue({ templateId: "T6", target: "r1", answerId: "a1" });
    expect(wl.next()?.templateId).toBe("T6");
    wl.enqueue({ templateId: "T7", answerId: "a1" });
    expect(wl.next()?.templateId).toBe("T7");
    expect(wl.next()?.templateId).toBe("T3"); // only now does a2's chain begin
  });

  it("drained chains hand over in enqueue order — answers are worked in the order given", () => {
    const wl = new Worklist();
    wl.enqueue({ templateId: "T3", target: "a2", answerId: "a2" });
    wl.enqueue({ templateId: "T3", target: "a3", answerId: "a3" });
    wl.enqueue({ templateId: "T3", target: "a1", answerId: "a1" });
    expect(drain(wl)).toEqual(["T3:a2", "T3:a3", "T3:a1"]);
  });

  it("a global item (no tag) clears the chain; dispatch falls back to queued order", () => {
    const wl = new Worklist();
    wl.enqueue({ templateId: "T4", target: "r1", answerId: "a1" });
    expect(wl.next()?.target).toBe("r1");
    expect(wl.chainInProgress).toBe("a1");
    wl.enqueue({ templateId: "T19", note: "unbound-requirement" });
    expect(wl.next()?.templateId).toBe("T19");
    expect(wl.chainInProgress).toBeUndefined();
  });
});

describe("invariant 1 — T0 before T1", () => {
  it("a pending T0 defers T1, whatever the enqueue order", () => {
    const wl = new Worklist();
    wl.enqueue({ templateId: "T1" });
    wl.enqueue({ templateId: "T0" });
    expect(drain(wl)).toEqual(["T0:", "T1:"]);
  });
});

describe("invariant 2 — T7 then T8, sequential", () => {
  it("a pending T8 dispatches ahead of older items in the same chain", () => {
    const wl = new Worklist();
    wl.enqueue({ templateId: "T5", target: "r2", answerId: "a1" });
    wl.enqueue({ templateId: "T4", target: "r1", answerId: "a1" });
    expect(wl.next()?.templateId).toBe("T5"); // chain a1 in progress
    wl.enqueue({ templateId: "T8", answerId: "a1" }); // T7 just answered
    expect(wl.next()?.templateId).toBe("T8"); // jumps the older T4
    expect(wl.next()?.templateId).toBe("T4");
  });
});

describe("invariant 3 — retired (reads refactor: no T13-before-T9-enum ordering remains)", () => {
  it("a T9-enum invocation is not deferred by anything type-level anymore", () => {
    const wl = new Worklist();
    wl.enqueue({ templateId: "T9-enum", target: "dt-x.status", answerId: "a1" });
    wl.enqueue({ templateId: "T9", target: "dt-x", answerId: "a1" });
    // Plain queued order within the family — the tombstone gate reads the reads[] layer
    // at answer time, so no dispatch constraint exists.
    expect(drain(wl)).toEqual(["T9-enum:dt-x.status", "T9:dt-x"]);
  });
});

describe("invariant 4 — T15 after its requirements' T6 attachments", () => {
  it("any pending T6 defers T15; T15 dispatches once the T6s are done", () => {
    const wl = new Worklist();
    wl.enqueue({ templateId: "T15", target: "r1", answerId: "a1" });
    wl.enqueue({ templateId: "T6", target: "r2", answerId: "a1" });
    expect(drain(wl)).toEqual(["T6:r2", "T15:r1"]);
  });

  it("a chain whose items are all deferred yields to the blocking chain", () => {
    const wl = new Worklist();
    wl.enqueue({ templateId: "T5", target: "r1", answerId: "a1" });
    wl.enqueue({ templateId: "T6", target: "r9", answerId: "a2" });
    expect(wl.next()?.target).toBe("r1"); // chain a1 in progress
    wl.enqueue({ templateId: "T15", target: "r1", answerId: "a1" });
    // a1 has only the deferred T15 left — dispatch crosses to a2's T6 rather than stalling.
    expect(wl.next()?.target).toBe("r9");
    expect(wl.next()?.target).toBe("r1");
  });
});

describe("invariant 5 — the data-modeling sub-flow holds the floor within its chain", () => {
  it("a pending family item defers the chain's older non-family items (finding 19's faces)", () => {
    const wl = new Worklist();
    // Seats as after T3.5 + T6:r1 "new": the sibling T6 and both T15s hold older seats.
    wl.enqueue({ templateId: "T6", target: "r2", answerId: "a1" });
    wl.enqueue({ templateId: "T15", target: "r1", answerId: "a1" });
    wl.enqueue({ templateId: "T7", answerId: "a1" });
    // Queued order alone would resume with T6:r2 — the floor keeps the draft's T7 first,
    // and (invariant 4 aside) T15 waits out the whole window too.
    expect(wl.next()?.templateId).toBe("T7");
    expect(drain(wl)).toEqual(["T6:r2", "T15:r1"]); // floor lifted once the family drained
  });

  it("the family's interior keeps queued order (identity may land inside the field loop)", () => {
    const wl = new Worklist();
    wl.enqueue({ templateId: "T14", target: "dt-x", answerId: "a1" });
    wl.enqueue({ templateId: "T9", target: "dt-x", answerId: "a1" });
    expect(drain(wl)).toEqual(["T14:dt-x", "T9:dt-x"]);
  });

  it("the floor is chain-scoped: another chain's items are not deferred by it", () => {
    const wl = new Worklist();
    wl.enqueue({ templateId: "T5", target: "r9", answerId: "a2" });
    wl.enqueue({ templateId: "T9", target: "dt-x", answerId: "a1" });
    // No chain in progress: a2's T5 is eligible despite a1's pending family work.
    expect(wl.next()?.target).toBe("r9");
  });

  it("chainless items are untouched by the floor", () => {
    const wl = new Worklist();
    wl.enqueue({ templateId: "T20", target: "c1" });
    wl.enqueue({ templateId: "T9", target: "dt-x", answerId: "a1" });
    expect(wl.next()?.templateId).toBe("T20");
  });
});

describe("invariant 6 — T15 waits while any T2 is pending (DQ-58(a))", () => {
  it("a pending T2 defers T15; the intent question dispatches instead", () => {
    const wl = new Worklist();
    // The #21 seat: a1's chain has reached its T15 while the builder's next line of
    // thought sits as a pending T2 — grouping waits for the intent.
    wl.enqueue({ templateId: "T15", target: "r1", answerId: "a1" });
    wl.enqueue({ templateId: "T2" });
    expect(wl.next()?.templateId).toBe("T2");
  });

  it("the answered-T2 hand-off: the new chain holds the floor over the older deferred T15", () => {
    const wl = new Worklist();
    wl.enqueue({ templateId: "T15", target: "r1", answerId: "a1" });
    wl.enqueue({ templateId: "T2" });
    expect(wl.next()?.templateId).toBe("T2");
    // The engine answers T2 (creating a2) and hands the floor to a2's chain before its
    // first follow-up is even queued; the no-longer-deferred T15 cannot jump in.
    wl.beginChain("a2");
    wl.enqueue({ templateId: "T3", target: "a2", answerId: "a2" });
    expect(drain(wl)).toEqual(["T3:a2", "T15:r1"]);
  });

  it("dispatching a T2 leaves no chain in progress: after the exit, the held-back T15s go oldest answer first", () => {
    const wl = new Worklist();
    // a2's chain has drained to two deferred T15 seats (a1's older, a2's later) plus the
    // pending re-offer. Answered "that's everything" (no beginChain), the T2 leaves the
    // floor empty, so the grouping comes in the order the answers were given.
    wl.beginChain("a2");
    wl.enqueue({ templateId: "T2" });
    wl.enqueue({ templateId: "T15", target: "r1", answerId: "a1" });
    wl.enqueue({ templateId: "T15", target: "r2", answerId: "a2" });
    expect(wl.next()?.templateId).toBe("T2");
    expect(wl.chainInProgress).toBeUndefined();
    expect(drain(wl)).toEqual(["T15:r1", "T15:r2"]);
  });
});

describe("invariant 7 — T10 waits while any T20 is pending (DQ-66)", () => {
  it("a chain-tagged T10 defers behind chainless T20 placement items, whatever the enqueue order", () => {
    // #22's shape: six T20s (global, untagged) queued by the T12 realizations, then the
    // T11-queued T10 carrying the chain tag. Without the invariant the chain preference
    // dispatches T10 first.
    const wl = new Worklist();
    wl.enqueue({ templateId: "T11", target: "c1", answerId: "a1" });
    expect(wl.next()?.target).toBe("c1");
    wl.enqueue({ templateId: "T20", target: "c1", note: "unassigned" });
    wl.enqueue({ templateId: "T20", target: "c2", note: "unassigned" });
    wl.enqueue({ templateId: "T10", answerId: "a1" });
    expect(drain(wl)).toEqual(["T20:c1", "T20:c2", "T10:"]);
  });

  it("with no T20 pending, T10 dispatches in its ordinary place", () => {
    const wl = new Worklist();
    wl.enqueue({ templateId: "T10", answerId: "a1" });
    wl.enqueue({ templateId: "T11", target: "c2", answerId: "a1" });
    expect(drain(wl)).toEqual(["T10:", "T11:c2"]);
  });
});

describe("queue hygiene", () => {
  it("re-queueing a pending (template, target) neither duplicates nor loses its place", () => {
    const wl = new Worklist();
    wl.enqueue({ templateId: "T6", target: "r1", answerId: "a1" });
    wl.enqueue({ templateId: "T4", target: "r2", answerId: "a1" });
    const again = wl.enqueue({ templateId: "T6", target: "r1", answerId: "a1" });
    expect(wl.size).toBe(2);
    expect(again.seq).toBe(0); // the original item, original place in line
    expect(drain(wl)).toEqual(["T6:r1", "T4:r2"]);
  });

  it("the same template on different targets is distinct pending work", () => {
    const wl = new Worklist();
    wl.enqueue({ templateId: "T6", target: "r1", answerId: "a1" });
    wl.enqueue({ templateId: "T6", target: "r2", answerId: "a1" });
    expect(wl.size).toBe(2);
  });

  it("remove drops a pending invocation (engine sync: trigger no longer fires)", () => {
    const wl = new Worklist();
    wl.enqueue({ templateId: "T6", target: "r1", answerId: "a1" });
    expect(wl.remove("T6", "r1")).toBe(true);
    expect(wl.remove("T6", "r1")).toBe(false);
    expect(wl.next()).toBeUndefined();
  });

  it("whenever the list is nonempty, next() yields an item (deferrals cannot deadlock)", () => {
    const wl = new Worklist();
    wl.enqueue({ templateId: "T1" });
    wl.enqueue({ templateId: "T0" });
    wl.enqueue({ templateId: "T15", target: "r1", answerId: "a1" });
    wl.enqueue({ templateId: "T6", target: "r2", answerId: "a1" });
    wl.enqueue({ templateId: "T9-enum", target: "dt-x.status", answerId: "a1" });
    wl.enqueue({ templateId: "T13", target: "dt-x", answerId: "a1" });
    while (wl.size > 0) {
      expect(wl.next()).toBeDefined();
    }
  });
});
