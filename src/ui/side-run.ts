/**
 * A data type added by hand in the manual workflow (`notes/experiment-log.md` entry 16, in
 * appspec-design): T8's name card, then T9's field cards, with T9's own follow-ups (the
 * values of a choice, what each item of a list has, how a file is kept, which catalogs),
 * until "No more fields". Every word on the cards is the templates' own; the cards are the
 * dialog's, drawn beside the Data part.
 *
 * The cards run on a copy of the engine, off to the side: each finished answer passes the
 * template's checks and is written by the template on the copy, as the engine would, and
 * the document the copy ends with goes in through the engine's door at once, when the last
 * card is answered. Back goes to the card before, across the questions; Back on the first
 * card, and Esc, close it with nothing changed.
 */

import { Engine, type EngineSnapshot, type Problem } from "../engine/engine";
import { catalogById, type CardAnswer, type TemplateId } from "../templates";
import { fillCard, holdFocus, placeCard } from "./card";
import type { Changes } from "./changes";

interface Stage {
  templateId: TemplateId;
  target?: string;
}

interface Done {
  before: EngineSnapshot;
  stages: Stage[];
  given: CardAnswer[];
}

export interface SideRunOptions {
  root: HTMLElement;
  changes: Changes;
  snapshot(): EngineSnapshot;
  /** What the card puts out of reach while it is open. */
  behind: readonly HTMLElement[];
  /** A run finished and went in: the page is drawn again, the focus on the new type. */
  finished(dataTypeId: string): void;
}

/** The follow-ups of T9 a field's kind queues, each with its target. */
function routed(from: TemplateId, to: TemplateId, typeId: string, answer: Record<string, unknown>, trial: Engine): Stage | undefined {
  if (to === "T9") return { templateId: "T9", target: typeId };
  const field = typeof answer.fieldName === "string" ? answer.fieldName : undefined;
  if (from === "T9" && (to === "T9-enum" || to === "T9-object" || to === "T9-external-id") && field !== undefined) {
    return { templateId: to, target: `${typeId}.${field}` };
  }
  if (to === "T9-media") {
    const pending = trial.session.pendingField;
    return pending === undefined ? undefined : { templateId: to, target: pending.name };
  }
  return undefined;
}

export class AddTypeRun {
  private readonly card: HTMLElement;
  private trial: Engine | undefined;
  private stages: Stage[] = [];
  private given: CardAnswer[] = [];
  private done: Done[] = [];
  private typeId: string | undefined;
  private from: HTMLElement | undefined;

  constructor(private readonly o: SideRunOptions) {
    this.card = document.createElement("div");
    this.card.className = "card";
    this.card.id = "add-card";
    this.card.setAttribute("role", "dialog");
    this.card.setAttribute("aria-modal", "true");
    this.card.tabIndex = -1;
    this.card.hidden = true;
    o.root.append(this.card);
    holdFocus(this.card);
    this.card.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        this.close();
      }
    });
    window.addEventListener("resize", () => this.place());
  }

  /** Starts the run for a new data type kept for `requirementId` (or for none). */
  start(requirementId: string | undefined, from: HTMLElement): void {
    this.from = from;
    this.trial = Engine.load(this.o.snapshot());
    this.trial.session.draftDataType = { forRequirementId: requirementId ?? "" };
    this.stages = [{ templateId: "T8", ...(requirementId !== undefined ? { target: requirementId } : {}) }];
    this.given = [];
    this.done = [];
    this.typeId = undefined;
    this.o.root.dataset.card = "";
    for (const el of this.o.behind) el.inert = true;
    this.o.root.querySelector("#data")?.classList.add("is-active");
    this.step();
  }

  close(): void {
    this.card.hidden = true;
    this.card.replaceChildren();
    delete this.o.root.dataset.card;
    this.o.root.querySelector("#data")?.classList.remove("is-active");
    for (const el of this.o.behind) el.inert = false;
    this.trial = undefined;
    if (this.from?.isConnected === true) this.from.focus();
  }

  private step(initial?: CardAnswer, failure?: readonly Problem[]): void {
    const trial = this.trial;
    const stage = this.stages[0];
    if (trial === undefined) return;
    if (stage === undefined) {
      this.finish();
      return;
    }
    const template = catalogById.get(stage.templateId)!;
    const ctx = { doc: trial.doc, session: trial.session, ...(stage.target !== undefined ? { target: stage.target } : {}), asking: { routed: false } };
    const next = template.run!(ctx, this.given);
    if ("done" in next) {
      const answer = next.done;
      const unmet = template.checks(trial.doc, trial.session, answer, stage.target);
      if (unmet.length > 0) {
        const last = this.given.pop();
        this.step(last, unmet);
        return;
      }
      const before = trial.save();
      const had = new Set((trial.doc.dataTypes ?? []).map((t) => t.id));
      template.mutate(trial.doc, trial.session, answer, stage.target);
      if (stage.templateId === "T8") this.typeId = (trial.doc.dataTypes ?? []).find((t) => !had.has(t.id))?.id;
      this.done.push({ before, stages: [...this.stages], given: [...this.given] });
      const typeId = this.typeId;
      const follow =
        typeId === undefined
          ? []
          : template
              .queues(trial.doc, trial.session, answer, stage.target)
              .map((id) => routed(stage.templateId, id, typeId, answer as Record<string, unknown>, trial))
              .filter((s): s is Stage => s !== undefined);
      this.stages = [...follow, ...this.stages.slice(1)];
      this.given = [];
      this.step();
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
      back: () => this.back(),
    });
    this.card.hidden = false;
    this.place();
    this.card.focus();
  }

  private back(): void {
    if (this.given.length > 0) {
      this.step(this.given.pop());
      return;
    }
    const last = this.done.pop();
    if (last === undefined) {
      this.close();
      return;
    }
    this.trial = Engine.load(last.before);
    this.stages = last.stages;
    this.given = last.given;
    if (this.done.length === 0) this.typeId = undefined;
    this.step(this.given.pop());
  }

  private finish(): void {
    const trial = this.trial;
    const typeId = this.typeId;
    if (trial === undefined || typeId === undefined) {
      this.close();
      return;
    }
    const result = this.o.changes.handIn(trial.doc);
    if (!result.accepted) {
      // Shown on the last card, as a refused answer is in the dialog.
      const last = this.done.pop();
      if (last !== undefined) {
        this.trial = Engine.load(last.before);
        this.stages = last.stages;
        this.given = last.given;
      }
      this.step(this.given.pop(), result.problems);
      return;
    }
    this.from = undefined;
    this.close();
    this.o.finished(typeId);
  }

  private place(): void {
    if (this.card.hidden) return;
    const beside = this.o.root.querySelector<HTMLElement>("#data") ?? undefined;
    placeCard(this.card, false, beside, this.o.root);
  }
}
