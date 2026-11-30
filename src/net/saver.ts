/**
 * The save controller (`builder/ui-spec.md` § 1 items 10 and 13, § 3 item 5, appspec-design),
 * with no DOM of its own. Saving is automatic: a change is saved 1.5 seconds after the last
 * one, so a burst of edits is one write (`notes/experiment-log.md` entry 31). Every repo save
 * carries the content hash this session last loaded or saved; a refusal is "changed
 * elsewhere", answered by Reload or Overwrite. The state is what the header mark shows.
 */

import type { SavedRecord } from "../engine/record";
import type { BrowserStore } from "./browser-store";
import { RepoFailure, WORDS, type Repo, type StoredApp, type Unreadable } from "./repo";

/** The wait after the last change before saving (the old builder's figure). */
export const SAVE_DELAY_MS = 1500;

/** The mark's standing state: "Saving…", "Saved", "Unable to save", "Changed elsewhere", "Saved in this browser". */
export type SaveState =
  | { mark: "saving" }
  | { mark: "saved" }
  | { mark: "unable"; why: "too-large" | "network" | "refused"; reason: string }
  | { mark: "changed-elsewhere"; reason: string }
  | { mark: "saved-in-browser" };

/** Where the app is saved: a repo record (no key yet for a new app), or the browser. */
export type SaveTarget =
  | { kind: "repo"; repo: Repo; key?: string; cid?: string }
  | { kind: "browser"; store: BrowserStore };

/** The events the saver listens to; `online` re-runs a save that could not reach the server. */
type Events = Pick<EventTarget, "addEventListener" | "removeEventListener">;

export interface SaverOptions {
  target: SaveTarget;
  /** The app as it stands now. */
  current: () => SavedRecord;
  /** Where `online` fires; the window by default. */
  events?: Events;
  delayMs?: number;
}

/** The sentence when the browser will not keep the app (storage blocked or full). */
export const BROWSER_UNABLE = "This browser would not keep the app.";

export class Saver {
  private readonly target: SaveTarget;
  private readonly current: () => SavedRecord;
  private readonly delayMs: number;
  private readonly events: Events | undefined;
  private key: string | undefined;
  private cid: string | undefined;
  private now: SaveState;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private running: Promise<void> | undefined;
  private again = false;
  private readonly listeners = new Set<(state: SaveState) => void>();
  private readonly onOnline = (): void => {
    if (this.now.mark === "unable") void this.saveNow();
  };

  constructor(options: SaverOptions) {
    this.target = options.target;
    this.current = options.current;
    this.delayMs = options.delayMs ?? SAVE_DELAY_MS;
    if (options.target.kind === "repo") {
      this.key = options.target.key;
      this.cid = options.target.cid;
      this.now = { mark: "saved" };
    } else {
      this.now = { mark: "saved-in-browser" };
    }
    this.events = options.events ?? (typeof window !== "undefined" ? window : undefined);
    this.events?.addEventListener("online", this.onOnline);
  }

  /** The mark's state now. */
  get state(): SaveState {
    return this.now;
  }

  /** The record key, once the app has one (after `firstSave` for a new app). */
  get recordKey(): string | undefined {
    return this.key;
  }

  /** The content hash this session last loaded or saved. */
  get recordCid(): string | undefined {
    return this.cid;
  }

  /** Calls `listener` on each change of state; returns the way to stop. */
  subscribe(listener: (state: SaveState) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** The app changed: save it a moment after the last change. Held while changed elsewhere. */
  changed(): void {
    if (this.now.mark === "changed-elsewhere") return;
    if (this.now.mark === "saved") this.set({ mark: "saving" });
    this.clearTimer();
    this.timer = setTimeout(() => {
      this.timer = undefined;
      void this.run(true);
    }, this.delayMs);
  }

  /** Save now without waiting ("Save to PDS" in ☰). */
  saveNow(): Promise<void> {
    this.clearTimer();
    if (this.now.mark === "saved") this.set({ mark: "saving" });
    return this.run(true);
  }

  /** Retry, from the "Unable to save" popover. */
  retry(): Promise<void> {
    return this.saveNow();
  }

  /** The moment the builder opens: a new app's record is created; an app with a key is put. */
  firstSave(): Promise<void> {
    return this.saveNow();
  }

  /**
   * Reload, from the "Changed elsewhere" popover: fetches the repo's copy and hands it back
   * for the workspace to replace its own. A fetched copy becomes the one saves are checked
   * against. A request that fails throws the repo's `RepoFailure`.
   */
  async reload(): Promise<StoredApp | "missing" | Unreadable> {
    if (this.target.kind !== "repo" || this.key === undefined) throw new Error("Nothing to reload: this app has no record.");
    this.clearTimer();
    this.again = false;
    const got = await this.target.repo.get(this.key);
    if (typeof got === "object" && "record" in got) {
      this.cid = got.cid;
      this.set({ mark: "saved" });
    }
    return got;
  }

  /** Overwrite, from the "Changed elsewhere" popover: saves this session's copy without the hash. */
  overwrite(): Promise<void> {
    this.clearTimer();
    this.set({ mark: "saving" });
    return this.run(false);
  }

  /** True while leaving should ask: a repo save in flight, refused or changed elsewhere. */
  needsLeavePrompt(): boolean {
    if (this.target.kind !== "repo") return false;
    const m = this.now.mark;
    return m === "saving" || m === "unable" || m === "changed-elsewhere";
  }

  /** Stops the timer and the `online` listener. */
  dispose(): void {
    this.clearTimer();
    this.events?.removeEventListener("online", this.onOnline);
    this.listeners.clear();
  }

  private clearTimer(): void {
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = undefined;
  }

  private set(state: SaveState): void {
    this.now = state;
    for (const listener of this.listeners) listener(state);
  }

  /** One write at a time; a save asked for during one runs after it, with the newest copy. */
  private run(swap: boolean): Promise<void> {
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = (async () => {
      let useSwap = swap;
      do {
        this.again = false;
        await this.writeOnce(useSwap);
        useSwap = true;
      } while (this.again && this.now.mark !== "changed-elsewhere");
    })().finally(() => {
      this.running = undefined;
    });
    return this.running;
  }

  private async writeOnce(swap: boolean): Promise<void> {
    const record = this.current();
    if (this.target.kind === "browser") {
      const kept = this.target.store.write(record);
      this.set(kept ? { mark: "saved-in-browser" } : { mark: "unable", why: "refused", reason: BROWSER_UNABLE });
      return;
    }
    const repo = this.target.repo;
    if (this.key === undefined) {
      try {
        const made = await repo.create(record);
        this.key = made.key;
        this.cid = made.cid;
        this.settled();
      } catch (e) {
        if (e instanceof RepoFailure) this.set({ mark: "unable", why: e.why, reason: e.reason });
        else this.set({ mark: "unable", why: "refused", reason: e instanceof Error && e.message ? e.message : WORDS.refused });
      }
      return;
    }
    let result;
    try {
      result = await repo.put(this.key, record, swap ? this.cid : undefined);
    } catch {
      result = { ok: false as const, why: "network" as const, reason: WORDS.network };
    }
    if (result.ok) {
      this.cid = result.cid;
      this.settled();
    } else if (result.why === "changed-elsewhere") {
      this.clearTimer();
      this.set({ mark: "changed-elsewhere", reason: result.reason });
    } else {
      this.set({ mark: "unable", why: result.why, reason: result.reason });
    }
  }

  /** A save went through: "Saved", unless another change is already waiting. */
  private settled(): void {
    this.set(this.timer !== undefined || this.again ? { mark: "saving" } : { mark: "saved" });
  }
}
