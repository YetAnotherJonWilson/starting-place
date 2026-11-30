/**
 * The browser session: the UI's wrapper around the engine (`builder/ui-spec.md` § 3 items 2
 * and 4, in appspec-design).
 *
 * The engine cannot undo a write, so an answer it refuses partway can leave the document
 * changed. The session copies the engine's state before each answer and puts the copy back
 * when the answer is refused or throws; the same few lines as the headless driver's guard,
 * copied, with nothing else shared. The engine's snapshot is the only source: the session
 * keeps no copy of the document and no transcript, and hands out a fresh snapshot on every
 * call. It never closes; after a refusal the same question is still asked.
 *
 * It also keeps the Back stack (`./back-stack.ts`): each step the engine takes from a card, an
 * answer or a skip, goes on it with the engine as it stood before, and `back` loads that again.
 */

import { askedQuestionFor, incomplete, pendingQuestionFor, type Incomplete } from "../engine/door";
import { Engine, Refusal, type AskedQuestion, type EngineSnapshot, type Problem } from "../engine/engine";
import type { Generated } from "../engine/record";
import type { AppSpec } from "../types/appspec";
import type { CardAnswer } from "../templates";
import { BackStack, type BackLanding } from "./back-stack";

/** An answer's result: accepted, or refused with the refusal's records. */
export type StepResult = { accepted: true } | { accepted: false; problems: Problem[] };

export class BrowserSession {
  private engine: Engine;
  /** The last build, kept beside the engine for the saved record (`../engine/record.ts`). */
  private generated: Generated | undefined;
  /** The app's placeholder segment once it had one, kept so Back past it draws no new one. */
  private segment: string | undefined;
  private readonly stack = new BackStack();
  private readonly listeners = new Set<() => void>();

  private constructor(engine: Engine) {
    this.engine = engine;
  }

  /**
   * Calls `fn` after every change the session makes to the app: an answer or a skip taken, Back,
   * and each change made outside a card (`endRun`). Opening another app is not a change.
   */
  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private changed(): void {
    for (const fn of this.listeners) fn();
  }

  /** A session on a new, empty app, on the real engine. */
  static start(): BrowserSession {
    return new BrowserSession(Engine.start());
  }

  /** A session that goes on from a saved engine snapshot, on the real engine. */
  static resume(snapshot: EngineSnapshot): BrowserSession {
    return new BrowserSession(Engine.load(snapshot));
  }

  /** The question now asked, as the engine presents it, or `undefined` when it has none. */
  question(): AskedQuestion | undefined {
    return this.engine.nextQuestion();
  }

  /**
   * Hand an answer to the engine. The engine's state is copied first; when the engine
   * refuses or throws, on taking the answer or on finding the question after it, the copy is
   * put back and the records are returned. A throw that carries no records becomes one record
   * holding the error's message. Once accepted, the step goes on the Back stack with `given`,
   * the card answers the person gave on the question's cards (none for a question that ran
   * silent).
   */
  answer(answer: unknown, given: readonly CardAnswer[] = []): StepResult {
    return this.step(given, false, (engine) => engine.answer(answer));
  }

  /**
   * Skip the question now asked (§ 1 item 5): one step of its own, the same from every card.
   * Guarded and put on the Back stack as an answer is, so Back lands on the card the skip was
   * sent from, with `given` the answers on the question's earlier cards.
   */
  skip(given: readonly CardAnswer[] = []): StepResult {
    return this.step(given, true, (engine) => engine.skip());
  }

  private step(given: readonly CardAnswer[], skipped: boolean, take: (engine: Engine) => void): StepResult {
    const before = this.engine.save();
    try {
      this.engine.nextQuestion();
      take(this.engine);
      this.engine.nextQuestion();
    } catch (e) {
      this.engine = Engine.load(before);
      return { accepted: false, problems: problemsOf(e) };
    }
    this.stack.push({ before, given: [...given], skipped });
    this.changed();
    return { accepted: true };
  }

  /** Whether the question now asked takes a skip: false on the three the engine refuses one for. */
  canSkip(): boolean {
    try {
      this.engine.nextQuestion();
      return this.engine.canSkip();
    } catch {
      return false;
    }
  }

  /** Whether Back can go to an earlier question: a step taken in this run showed a card. */
  canGoBack(): boolean {
    return this.stack.canGoBack();
  }

  /**
   * Back to the last question whose card was shown, over any that ran silent: the engine is
   * put back as it stood before that step, and the landing says which card answers to show
   * again. `undefined`, with nothing changed, when no step of this run showed a card.
   */
  back(): BackLanding | undefined {
    const landing = this.stack.back();
    if (landing !== undefined) {
      this.engine = Engine.load(landing.before);
      this.changed();
    }
    return landing;
  }

  /**
   * Ends the run of cards (§ 3 item 2): called for anything done outside a card, an edit, a
   * deletion, an event raised from the map. Back reaches nothing before it. A change, so the
   * session's change listeners are called.
   */
  endRun(): void {
    this.stack.clear();
    this.changed();
  }

  /**
   * Goes on from another engine, one started from a file (§ 1 item 9): the app open now is
   * replaced whole, and the run of cards ends, so Back reaches nothing of the app before.
   */
  open(engine: Engine, generated?: Generated): void {
    this.engine = engine;
    this.generated = generated === undefined ? undefined : structuredClone(generated);
    this.segment = engine.doc.app?.unpublishedSegment;
    this.stack.clear();
  }

  /** The last build (§ 3 item 7 *The comparison*), or `undefined` for an app never generated. */
  lastGenerated(): Generated | undefined {
    return this.generated === undefined ? undefined : structuredClone(this.generated);
  }

  /**
   * A build succeeded: `generated` becomes the app's last build, saved with the app as any
   * change is. It leaves the run of cards as it is.
   */
  recordGenerated(generated: Generated): void {
    this.generated = structuredClone(generated);
    this.changed();
  }

  /**
   * For a person not signed in (§ 1 item 11): once the app has a new data type, it keeps a
   * placeholder segment, `draw`n once for the app. "drawn" when this call drew it, the moment
   * for the notice; "kept" when the app has one already; `undefined` while it needs none.
   */
  keepPlaceholder(draw: () => string): "drawn" | "kept" | undefined {
    const doc = this.engine.doc;
    if (!(doc.dataTypes ?? []).some((t) => t.source === "new")) return undefined;
    const had = doc.app?.unpublishedSegment ?? this.segment;
    const kept = this.engine.keepUnpublishedSegment(had ?? draw());
    if (kept === undefined) return undefined;
    this.segment = kept;
    return had === undefined ? "drawn" : "kept";
  }

  /** The one incomplete list (`../engine/door.ts`): each record its item, sentence and fix line. */
  incomplete(): Incomplete[] {
    return incomplete(this.engine);
  }

  /**
   * Whether the dialog will ask a question that fixes an item, and if so asks it next
   * (`notes/experiment-log.md` entry 36: a record's "go to it" in the dialog workflow). True
   * when there is one; the dialog then shows it, or the question its order puts first. A
   * question already asked, skipped or its answer undone, is asked again when the document
   * still calls for it (entry 38): the person asked for it. `again: false` leaves those out,
   * for T19's "Fix it by hand", where the person chose to fix it themselves.
   */
  askAbout(item: Incomplete["item"], recordCase?: Incomplete["case"], again = true): boolean {
    const pending = pendingQuestionFor(this.engine, item);
    if (pending !== undefined) {
      this.engine.askFirst(pending.templateId, pending.target);
      return true;
    }
    if (!again) return false;
    const asked = askedQuestionFor(this.engine, item, recordCase);
    if (asked === undefined || !this.engine.reask(asked.templateId, asked.target)) return false;
    this.changed();
    return true;
  }

  /** Whether the dialog will ask, or ask again, a question that fixes an item (see `askAbout`). */
  willAskAbout(item: Incomplete["item"], recordCase?: Incomplete["case"]): boolean {
    return pendingQuestionFor(this.engine, item) !== undefined || askedQuestionFor(this.engine, item, recordCase) !== undefined;
  }

  /**
   * Continue in the dialog, or Resume, with no question left (entry 38): the question that
   * fixes the first record of the incomplete list that has one is asked again. True when one is.
   */
  askAboutFirst(): boolean {
    return this.incomplete().some((r) => r.case !== "no-answers" && this.askAbout(r.item, r.case));
  }

  /**
   * Ask to generate (the incomplete list's "Continue in dialog workflow"): arms the generation
   * gate, so the dialog asks about each item still incomplete. An event raised outside a card,
   * so it ends the run of cards.
   */
  requestGeneration(): StepResult {
    return this.outside((engine) => engine.requestGeneration());
  }

  /** A change made outside a card: guarded as a step is, and ending the run once taken. */
  private outside(take: (engine: Engine) => void): StepResult {
    const before = this.engine.save();
    try {
      take(this.engine);
      this.engine.nextQuestion();
    } catch (e) {
      this.engine = Engine.load(before);
      return { accepted: false, problems: problemsOf(e) };
    }
    this.endRun();
    return { accepted: true };
  }

  /** The finished AppSpec, with the generate dialog's author and description; refused while the document has holes. */
  emit(author?: string, description?: string): AppSpec {
    return this.engine.emit(author, description);
  }

  /**
   * The description is finished: no question is left and the one incomplete list is empty
   * (`notes/experiment-log.md` entry 5, in appspec-design).
   */
  finished(): boolean {
    return this.engine.nextQuestion() === undefined && incomplete(this.engine).length === 0;
  }

  /**
   * Runs one of the engine's door calls (`../engine/door.ts`) on the engine: a change made
   * outside a card (`./changes.ts`). Each door call checks before it writes, so a refusal
   * leaves the engine as it was and needs no copy put back.
   */
  throughDoor<T>(call: (engine: Engine) => T): T {
    return call(this.engine);
  }

  /** The engine's snapshot, a fresh copy each call: changing it never changes the session. */
  snapshot(): EngineSnapshot {
    return this.engine.save();
  }
}

function problemsOf(e: unknown): Problem[] {
  if (e instanceof Refusal && e.problems.length > 0) return e.problems;
  const sentence = e instanceof Error ? e.message : String(e);
  return [{ where: "engine", path: [], sentence }];
}
