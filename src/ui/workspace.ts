/**
 * The workspace (`builder/ui-spec.md` § 1 item 4, in appspec-design): the left box, with its
 * answer and requirement cards, the app diagram's region beside it, and the dialog card
 * over them.
 *
 * The page is drawn from the session's snapshot after every step (§ 3 item 4): the text
 * cards from the document, the dialog card from the question now asked and its run. Nothing
 * of the document is kept here; only which text cards are already drawn, so a new one
 * slides in and the others stay still, and the card answers given so far on the open
 * question's cards, so Back can show the previous card with its answer (§ 1 item 15).
 *
 * Back reaches past the open question's first card to the questions before it through the
 * session's Back stack (§ 3 item 2). Pause and Exit to manual close the card and keep it, the
 * header naming the workflow; Resume shows the same card again (§ 1 items 5 and 16). A refused
 * step keeps its card, with the failure strip and Retry (§ 1 item 13).
 */

import { builtCard, finishedCard, type CardAnswer, type Place, type Region } from "../templates";
import { joinSentences, type AskedQuestion, type EngineSnapshot, type Problem } from "../engine/engine";
import { fillCard, holdFocus, placeCard } from "./card";
import { GenerateButton } from "./generate";
import { Header, type Workflow } from "./header";
import { ArrowsLayer } from "./map/arrows";
import { ComponentsRegion } from "./map/components";
import { DataMap } from "./map/data";
import { fillBuiltCard, fillFinishedCard } from "./finished-card";
import { changedSince, lastGenerated } from "./generated";
import { currentAddress } from "../net/app-address";
import { ViewsLane } from "./map/views";
import type { BrowserSession } from "./session";
import { startChanging } from "./changing";
import { startManual } from "./manual";
import { PhoneLayout } from "./phone";
import { itemElement, type MapItem } from "./selection";
import { answerLine, requirementLine, type TextCard } from "./text-cards";

function byId(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (el === null) throw new Error(`the page has no #${id}`);
  return el;
}

/** Draws a list of text cards in the document's order; a card new since the last draw slides in. */
class TextCardList {
  private readonly drawn = new Map<string, HTMLElement>();

  constructor(private readonly list: HTMLElement) {}

  draw(cards: TextCard[], animate: boolean): void {
    const now = new Set(cards.map((card) => card.id));
    for (const [id, item] of this.drawn) {
      if (!now.has(id)) {
        item.remove();
        this.drawn.delete(id);
      }
    }
    // A card already drawn is not moved, so it neither slides in again nor is read out again.
    let before: HTMLElement | null = null;
    for (const card of [...cards].reverse()) {
      let item = this.drawn.get(card.id);
      if (item === undefined) {
        item = document.createElement("li");
        item.className = animate ? "text-card is-new" : "text-card";
        item.dataset.id = card.id;
        const text = document.createElement("span");
        text.className = "text-card-text";
        const line = document.createElement("span");
        line.className = "text-card-line";
        item.append(text, line);
        this.drawn.set(card.id, item);
        this.list.insertBefore(item, before);
      }
      const [text, line] = item.children as unknown as [HTMLElement, HTMLElement];
      if (text.textContent !== card.text) text.textContent = card.text;
      if (line.textContent !== card.line) line.textContent = card.line;
      before = item;
    }
  }

  item(id: string | undefined): HTMLElement | undefined {
    return id === undefined ? undefined : this.drawn.get(id);
  }
}

/** The parts of the page around the workspace that other parts of the builder wire. */
export interface Frame {
  header: Header;
  generate: GenerateButton;
  /**
   * Called after an answer the engine took; a function returned is a hand-over to the manual
   * workflow (T19's "Fix it by hand"): the card closes, the workflow turns manual, and the
   * function runs once the map can be used.
   */
  onAnswered(fn: (question: AskedQuestion, answer: unknown) => (() => void) | undefined): void;
  /** The dialog workflow again, from the app as it stands. */
  continueDialog(): void;
  /** Into the manual workflow, a card open put away for Resume. */
  toManual(): void;
  /**
   * Redraws after a change made outside a card (an Apply): the dialog goes on from the app as
   * it stands; paused or manual, a card put away is dropped, and Resume asks afresh.
   */
  refresh(): void;
  /** Selects an item on the map, opening its form where a click on it would (`./changing.ts`). */
  choose(item: MapItem): void;
  /** Draws the workspace afresh after the session's engine was replaced (a file opened). */
  redraw(): void;
  /**
   * What happens when the dialog has no question left and the app is not finished: the
   * workspace is paused, and `fn` runs (the incomplete list opens).
   */
  onRanOut(fn: () => void): void;
}

/**
 * Starts the workspace on the session: draws it, and redraws it after every answer.
 * `opening.firstAnswer`, the landing's text card's answer (§ 1 item 2), is taken as the answer
 * to the first sentence the dialog asks for (T2), so that card is not shown; it is cleared
 * once taken.
 */
export function startWorkspace(session: BrowserSession, opening: { firstAnswer?: string } = {}): Frame {
  const workspace = byId("workspace");
  const leftBox = byId("left-box");
  const diagram = byId("diagram");
  const components = new ComponentsRegion(diagram);
  const views = new ViewsLane(diagram);
  const arrows = new ArrowsLayer(diagram);
  const regions: Record<Region, HTMLElement> = {
    answers: byId("answers"),
    requirements: byId("requirements"),
    data: byId("data"),
    components: components.element,
    views: views.element,
  };
  const answers = new TextCardList(byId("answers-list"));
  const requirements = new TextCardList(byId("requirements-list"));
  const data = new DataMap(byId("data"));
  const card = byId("card");
  holdFocus(card);
  const generate = new GenerateButton(byId("generate"), session);
  const header = new Header(byId("page-header"), {
    resume: () => resume(),
    toDialog: () => {
      header.setWorkflow("dialog");
      draw();
    },
    toManual: () => pause("manual"),
  });
  // Below 1024px, the accordion of three panels (`./phone.ts`).
  const phone = new PhoneLayout(workspace, card, generate.corner);
  /** What stays out of reach while a card is open (§ 1 item 5): all but the card and the banner. */
  const behind = [leftBox, diagram, generate.corner, header.root];
  // Selecting, changing and deleting items on the map (`./changing.ts`).
  const changing = startChanging({ session, workspace, leftBox, behind, redraw: () => afterChange() });
  // The manual workflow: adding by hand, layout editing, the events' controls (`./manual.ts`).
  const manual = startManual({
    session,
    workspace,
    header,
    views,
    changing,
    behind,
    lineHolder: generate.corner,
    toDialog: () => {
      afterChange();
      header.setWorkflow("dialog");
      draw();
    },
  });

  let first = true;
  let open: Place | undefined;
  let question: AskedQuestion | undefined;
  /** The card answers given so far on the open question's cards. */
  let given: CardAnswer[] = [];
  const answeredHooks: ((question: AskedQuestion, answer: unknown) => (() => void) | undefined)[] = [];
  /** Counts the cards drawn, so a wait begun for one is dropped when another is drawn. */
  let turns = 0;
  /** The records of the step just refused, for the card drawn next to show. */
  let failure: Problem[] | undefined;

  const besideOf = (place: Place): HTMLElement | undefined => {
    if ("centered" in place) return undefined;
    const list =
      place.beside === "answers"
        ? answers
        : place.beside === "requirements"
          ? requirements
          : place.beside === "data"
            ? data
            : place.beside === "components"
              ? components
              : undefined;
    return list?.item(place.item) ?? regions[place.beside];
  };

  // A card beside an item is placed again whenever the layout under it shifts: the
  // workspace, the card, the item or its region changing size (fonts arriving, a region
  // growing), and any slide or fade coming to rest.
  const follow = new ResizeObserver(() => placeOpen());
  let followed: HTMLElement | undefined;
  const placeOpen = (): void => {
    if (open === undefined || card.hidden) return;
    const beside = besideOf(open);
    if (beside !== followed) {
      follow.disconnect();
      for (const el of [workspace, leftBox, diagram, card]) follow.observe(el);
      if (beside !== undefined) follow.observe(beside);
      if (!("centered" in open)) follow.observe(regions[open.beside]);
      followed = beside;
    }
    if (phone.active) phone.place(open);
    else placeCard(card, "centered" in open, beside, workspace);
  };
  for (const event of ["animationend", "animationcancel", "transitionend"]) workspace.addEventListener(event, placeOpen);
  void document.fonts?.ready.then(placeOpen);

  /** Mutes the workspace behind an open card and puts all of it out of reach. */
  const mute = (): void => {
    workspace.dataset.card = "";
    for (const el of behind) el.inert = true;
    for (const region of new Set(Object.values(regions))) region.classList.remove("is-active");
  };

  /**
   * Lets the workspace be used again: the header at once, the rest once what the answer set
   * moving has come to rest, the regions' fade back from muted and a new text card's slide
   * (§ 1 item 14).
   */
  const release = (): void => {
    follow.disconnect();
    followed = undefined;
    for (const region of new Set(Object.values(regions))) region.classList.remove("is-active");
    const turn = ++turns;
    card.hidden = true;
    delete workspace.dataset.card;
    header.root.inert = false;
    const moving = [leftBox, diagram].flatMap((region) => region.getAnimations({ subtree: true }));
    void Promise.allSettled(moving.map((motion) => motion.finished)).then(() => {
      if (turn !== turns) return;
      for (const el of behind) el.inert = false;
    });
  };

  const close = (): void => {
    open = undefined;
    release();
    card.replaceChildren();
  };

  /** Pause, or Exit to manual: the card is put away as it stands, for Resume to bring back. */
  const pause = (to: Exclude<Workflow, "dialog">): void => {
    if (open !== undefined) release();
    header.setWorkflow(to);
    header.focusReturn();
  };

  /**
   * Resume: the dialog exactly where it was, the same card with what was on it; with no card
   * put away and no question left, the question that fixes the first incomplete record.
   */
  const resume = (): void => {
    header.setWorkflow("dialog");
    if (open === undefined) {
      // Nothing left to ask: the first incomplete record's question is asked again (entry 38).
      if (session.question() === undefined) session.askAboutFirst();
      draw();
      return;
    }
    ++turns;
    mute();
    if (!("centered" in open)) regions[open.beside].classList.add("is-active");
    card.hidden = false;
    placeOpen();
    card.focus();
  };

  /** Back past the open question's first card: the last question whose card was shown, its answer on it. */
  const goBack = (): void => {
    if (given.length > 0) {
      step(given.pop());
      return;
    }
    const landing = session.back();
    if (landing === undefined) return;
    drawLists(session.snapshot());
    question = session.question();
    given = landing.given;
    if (landing.skipped) step();
    else step(given.pop());
  };

  /** The finished card (§ 1 item 7), centered over the muted workspace. */
  const finish = (): void => {
    ++turns;
    open = { centered: true };
    mute();
    const built = lastGenerated();
    const handlers = {
      ...(session.canGoBack() ? { back: goBack } : {}),
      changeSomething: () => pause("manual"),
      close: () => pause("paused"),
    };
    if (built === undefined) fillFinishedCard(card, finishedCard(session.snapshot().doc), { ...handlers, generate: () => generate.generate() });
    else {
      // An address of the first kind (`starting.place/apps/…`) no longer serves the app, so it is not shown.
      const address = currentAddress(built.address);
      const words = builtCard(session.snapshot().doc, changedSince(session.emit(), built), address !== undefined);
      fillBuiltCard(card, words, address, { ...handlers, update: () => generate.generate() });
    }
    card.hidden = false;
    placeOpen();
    card.focus();
  };

  /** Run when the dialog runs out of questions before the app is finished; set by `onRanOut`. */
  let ranOutHook: (() => void) | undefined;
  /** The dialog ran out before `onRanOut` was wired (the first draw): the hook runs once wired. */
  let ranOutWaiting = false;

  /**
   * No question is left and the app is not finished: the workspace pauses, its items in reach,
   * and the incomplete list opens; Resume asks again, and opens the list again if nothing comes.
   */
  const ranOut = (): void => {
    close();
    header.setWorkflow("paused");
    header.focusReturn();
    if (ranOutHook === undefined) ranOutWaiting = true;
    else ranOutHook();
  };

  /** Shows the open question's next step: a card, or, when its run has finished, the answer handed in. */
  const step = (initial?: CardAnswer): void => {
    const run = question?.run;
    if (question === undefined) {
      if (session.finished()) finish();
      else ranOut();
      return;
    }
    if (run === undefined) {
      // A question this build has no cards for shows none.
      close();
      return;
    }
    if (opening.firstAnswer !== undefined && question.templateId === "T2" && given.length === 0) {
      const text = opening.firstAnswer;
      delete opening.firstAnswer;
      given.push({ text });
      step();
      return;
    }
    const next = run(given);
    if ("done" in next) {
      const result = session.answer(next.done, given);
      if (result.accepted) {
        const handOver = question === undefined ? undefined : answeredHooks.map((fn) => fn(question!, next.done)).find((f) => f !== undefined);
        if (handOver !== undefined) {
          drawLists(session.snapshot());
          close();
          question = undefined;
          given = [];
          header.setWorkflow("manual");
          handOver();
          return;
        }
        draw();
        return;
      }
      // A refusal keeps the last card, its answer in it, with the failure strip (§ 1 item 13).
      // A question that ran silent has no card to show it on: a failure the page did not
      // expect, for the banner.
      const last = given.pop();
      if (last === undefined) {
        close();
        throw new Error(joinSentences(result.problems));
      }
      failure = result.problems;
      step(last);
      return;
    }
    ++turns;
    open = next.card.place;
    mute();
    if (!("centered" in open)) regions[open.beside].classList.add("is-active");
    const shownFailure = failure;
    failure = undefined;
    fillCard(card, next.card, {
      ...(initial !== undefined ? { initial } : {}),
      ...(shownFailure !== undefined ? { failure: shownFailure } : {}),
      canGoBack: given.length > 0 || session.canGoBack(),
      next: (answer) => {
        given.push(answer);
        step();
      },
      back: goBack,
      ...(session.canSkip()
        ? {
            skip: () => {
              const result = session.skip(given);
              if (result.accepted) {
                draw();
                return;
              }
              failure = result.problems;
              step(initial);
            },
          }
        : {}),
      pause: () => pause("paused"),
      exitToManual: () => pause("manual"),
    });
    card.hidden = false;
    placeOpen();
    card.focus();
  };

  /**
   * A change made on the map went in through the engine's door: the card kept by a pause is
   * dropped, since the engine asks afresh about what changed; Resume shows what it asks next.
   */
  const afterChange = (): void => {
    open = undefined;
    card.hidden = true;
    card.replaceChildren();
    given = [];
    const workflow = header.root.dataset.workflow;
    if (workflow === "paused" || workflow === "manual") drawLists(session.snapshot());
    else draw();
  };

  const drawLists = (snapshot: EngineSnapshot): void => {
    const { doc, session: state } = snapshot;
    answers.draw(
      doc.answers.map((a) => ({ id: a.id, text: a.text, line: answerLine(doc, state, a.id) })),
      !first,
    );
    requirements.draw(
      doc.requirements.map((r) => ({ id: r.id, text: r.description, line: requirementLine(doc, r) })),
      !first,
    );
    data.draw(snapshot, !first);
    header.setName(doc.app?.name);
    generate.update();
    components.draw(doc, !first);
    views.draw(doc);
    arrows.draw(doc);
    changing.drawn();
    manual.drawn();
  };

  const draw = (): void => {
    drawLists(session.snapshot());
    first = false;
    question = session.question();
    given = [];
    step();
  };

  /** A file opened: whatever card was open or put away goes, and the dialog starts from the new app. */
  const redraw = (): void => {
    close();
    failure = undefined;
    first = true;
    header.setWorkflow("dialog");
    draw();
  };

  window.addEventListener("resize", placeOpen);
  // The generate dialog closed over the finished card: the card says what the run left (§ 1 item 7).
  generate.onDialogClosed(() => {
    if (open !== undefined && "centered" in open && !card.hidden && card.dataset.step === "finished") finish();
  });
  draw();
  return {
    header,
    generate,
    onAnswered: (fn) => answeredHooks.push(fn),
    continueDialog: () => {
      header.setWorkflow("dialog");
      draw();
    },
    toManual: () => pause("manual"),
    refresh: () => afterChange(),
    choose: (item) => {
      phone.reveal(itemElement(workspace, item));
      changing.choose(item);
    },
    redraw,
    onRanOut: (fn) => {
      ranOutHook = fn;
      if (ranOutWaiting) {
        ranOutWaiting = false;
        fn();
      }
    },
  };
}
