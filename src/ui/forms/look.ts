/**
 * Changing a component's look (`notes/experiment-log.md` entry 16, in appspec-design): the
 * component's realization card (T12's run, scenario B of `mockups/ui-09-question-cards.html`)
 * opens again beside the Components column, on the component as if its look were not chosen
 * yet. Every word on it is the run's. When the run finishes, T12's own checks and its own
 * writing make the new look on a copy of the document, and the copy goes in through the
 * engine's door, so the questions asked about the component's look are forgotten and asked
 * again where they need to be (experiment-log entry 17: the detail-page question).
 *
 * The card's Back on its first card, and Esc, close it with nothing changed (chosen: the card
 * is opened from the map, so there is no earlier card to go back to).
 */

import { Engine, type EngineSnapshot, type Problem } from "../../engine/engine";
import { catalogById, type CardAnswer, type WorkingAppSpec } from "../../templates";
import { fillCard, holdFocus, placeCard } from "../card";
import type { ChangeContext } from "../changing";

/** The keys of a component that say how it looks: T12 writes them, and the reopened card starts without them. */
const LOOK_KEYS = ["componentType", "componentConfig", "inlayComponentRef", "contentNodes", "openDescription", "acceptedAsTerminal", "origin"] as const;

/** The document with the component's look taken away, as T12's card sees a component with none. */
export function withoutLook(doc: WorkingAppSpec, componentId: string): WorkingAppSpec {
  const next = JSON.parse(JSON.stringify(doc)) as WorkingAppSpec;
  const c = next.components.find((x) => x.id === componentId);
  if (c !== undefined) {
    for (const key of LOOK_KEYS) delete (c as unknown as Record<string, unknown>)[key];
    delete c.bindings.union;
  }
  return next;
}

/**
 * The document with the component's new look, written by T12 from its finished answer on a
 * copy; or the records of T12's checks when they refuse the answer.
 */
export function withLook(snapshot: EngineSnapshot, componentId: string, answer: unknown): { doc: WorkingAppSpec } | { problems: Problem[] } {
  const t12 = catalogById.get("T12")!;
  const trial = Engine.load(snapshot);
  const doc = withoutLook(trial.doc, componentId);
  const unmet = t12.checks(doc, trial.session, answer, componentId);
  if (unmet.length > 0) return { problems: unmet };
  t12.mutate(doc, trial.session, answer, componentId);
  return { doc };
}

/** The realization card, opened again from a component's "Change its look". */
export class LookCard {
  private readonly card: HTMLElement;
  private given: CardAnswer[] = [];
  private from: HTMLElement | undefined;
  private componentId = "";
  private snapshot: EngineSnapshot | undefined;

  constructor(
    private readonly ctx: ChangeContext,
    private readonly behind: readonly HTMLElement[],
  ) {
    this.card = document.createElement("div");
    this.card.className = "card";
    this.card.id = "look-card";
    this.card.setAttribute("role", "dialog");
    this.card.setAttribute("aria-modal", "true");
    this.card.tabIndex = -1;
    this.card.hidden = true;
    ctx.root.append(this.card);
    holdFocus(this.card);
    this.card.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        this.close();
      }
    });
    window.addEventListener("resize", () => this.place());
  }

  get open(): boolean {
    return !this.card.hidden;
  }

  start(componentId: string, from: HTMLElement): void {
    this.componentId = componentId;
    this.from = from;
    this.given = [];
    this.snapshot = this.ctx.snapshot();
    this.ctx.root.dataset.card = "";
    for (const el of this.behind) el.inert = true;
    this.ctx.root.querySelector("#components")?.classList.add("is-active");
    this.step();
  }

  close(): void {
    this.card.hidden = true;
    this.card.replaceChildren();
    delete this.ctx.root.dataset.card;
    this.ctx.root.querySelector("#components")?.classList.remove("is-active");
    for (const el of this.behind) el.inert = false;
    if (this.from?.isConnected === true) this.from.focus();
  }

  private step(initial?: CardAnswer, failure?: readonly Problem[]): void {
    const snapshot = this.snapshot!;
    const t12 = catalogById.get("T12")!;
    const moment = Engine.load(snapshot);
    const ctx = { doc: withoutLook(moment.doc, this.componentId), session: moment.session, target: this.componentId, asking: { routed: false } };
    const next = t12.run!(ctx, this.given);
    if ("done" in next) {
      const made = withLook(snapshot, this.componentId, next.done);
      const result = "problems" in made ? { accepted: false as const, problems: made.problems } : this.ctx.changes.handIn(made.doc);
      if (result.accepted) {
        this.from = undefined;
        this.close();
        this.ctx.changed({ kind: "component", id: this.componentId });
        return;
      }
      const last = this.given.pop();
      this.step(last, result.problems);
      return;
    }
    fillCard(this.card, next.card, {
      ...(initial !== undefined ? { initial } : {}),
      ...(failure !== undefined ? { failure } : {}),
      canGoBack: true,
      next: (answer) => {
        this.given.push(answer);
        this.step();
      },
      back: () => {
        if (this.given.length === 0) this.close();
        else this.step(this.given.pop());
      },
    });
    this.card.hidden = false;
    this.place();
    this.card.focus();
  }

  private place(): void {
    if (this.card.hidden) return;
    const tile = this.ctx.root.querySelector<HTMLElement>(`#components [data-component-id="${CSS.escape(this.componentId)}"]`) ?? undefined;
    placeCard(this.card, false, tile, this.ctx.root);
  }
}
