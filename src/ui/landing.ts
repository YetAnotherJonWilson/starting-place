/**
 * The landing's cards and the sign-in card (`builder/ui-spec.md` § 1 items 1 and 2, § 3 item 9,
 * § 7 item 1, in appspec-design; drawn in `mockups/ui-17-tour-owner-header.html` scene 9, the
 * failures and the returning visitor's hint in `mockups/ui-08-landing-tour.html` scene 9).
 *
 * The opening card's two doors: the page door opens the page door's sign-in card; the app door
 * opens the text card, Question 1, then the app door's sign-in card, whose ← goes back to the
 * text card with the answer still in it and whose "Continue without signing in" opens the
 * builder at `/build` with that answer held as the first answer. The fine print's and the
 * header's Sign in open the page door's words (entry 31), with ← back to where it came from.
 * "Open it here" reads a file; its app opens behind the sign-in card with the returning
 * visitor's hint. The returning visitor's card has no ←. The standalone card at `/build/<key>`
 * reads "Sign in to open this app." with Sign in its one button.
 *
 * Sign in keeps what the sign-in was for (`./pending-sign-in.ts`) and hands the handle to the
 * Auth, which leaves for the PDS; a handle that does not resolve brings the card back with its
 * sentence at once, and a refused approval or a failed return bring it back when the page
 * loads again (`./page.ts`), the handle in the box each time.
 */

import { FILE_WORDS } from "../templates/file-words";
import { LANDING_WORDS as W } from "../templates/landing-words";
import type { Auth } from "../net/auth";
import { element, newId } from "./controls/dom";
import { withSuggestions } from "./handle-suggest";
import { setSigningIn } from "./account";
import { openBuilder, revealBuilder } from "./builder";
import { openFileText } from "./open-file";
import { keepPending, type SignInKind } from "./pending-sign-in";
import { privacyLine } from "./privacy-link";
import { buildPath, ROOT } from "./routes";
import { onHeaderSignIn, showSheet } from "./sheet";
import type { Engine } from "../engine/engine";

/** Why a sign-in came back to its card. */
export type SignInFailure = "not-found" | "refused" | "return-failed";

const FAILURE_WORDS: Record<SignInFailure, string> = {
  "not-found": W.notFound,
  refused: W.refused,
  "return-failed": W.returnFailed,
};

/** How often the text card's placeholder changes, as the mockup's rotation has it. */
const ROTATE_MS = 3000;

function button(label: string, className: string, act: () => void): HTMLButtonElement {
  const el = element("button", className, label);
  el.type = "button";
  el.addEventListener("click", act);
  return el;
}

/** A card: a section named by its heading, which takes focus when nothing else should. */
function card(headingText: string, label?: string): { section: HTMLElement; heading: HTMLElement } {
  const section = element("section", "sheet-card");
  if (label !== undefined) section.append(element("p", "sheet-label", label));
  const heading = section.appendChild(element("h2", "sheet-heading", headingText));
  heading.id = newId("sheet-heading");
  heading.tabIndex = -1;
  section.setAttribute("aria-labelledby", heading.id);
  return { section, heading };
}

function backButton(title: string, act: () => void): HTMLButtonElement {
  const el = button("←", "sheet-back", act);
  el.title = title;
  el.setAttribute("aria-label", title);
  return el;
}

/** The sign-in card's options: what it says, what is behind it, and where ← and Continue go. */
interface SignInCard {
  kind: SignInKind;
  handle?: string;
  failure?: SignInFailure;
  back?: { title: string; act: () => void };
  continueWithout?: () => void;
  /** Kept with the pending sign-in. */
  held?: string;
  fileText?: string;
}

export class Landing {
  /** The text card's answer, held from the text card to the sign-in card and the builder. */
  private held = "";
  private rotation: ReturnType<typeof setInterval> | undefined;
  /** The card to come back to from the header's Sign in. */
  private current: () => void = () => this.doors();

  constructor(private readonly auth: Auth) {
    onHeaderSignIn(() => {
      const back = this.current;
      this.signIn({ kind: "header", back: { title: W.back, act: back } });
    });
  }

  private show(section: HTMLElement, focus: HTMLElement, header: "sign-in" | "name" = "sign-in"): void {
    this.stopRotation();
    showSheet(section, { behind: "backdrop", header });
    focus.focus();
  }

  /** The opening card: the two doors and the fine print. */
  doors(fileReasons?: string[]): void {
    this.current = () => this.doors();
    const { section, heading } = card(W.doorsHeading);
    const pageDoor = button(W.pageDoor, "sheet-door", () =>
      this.signIn({ kind: "page", back: { title: W.backToDoors, act: () => this.doors() } }),
    );
    const appDoor = button(W.appDoor, "sheet-door", () => this.textCard());
    appDoor.append(element("span", "sheet-door-hint", W.appDoorHint));
    const fine = element("p", "sheet-fine is-large");
    fine.append(
      W.finePrintSignInBefore,
      button(W.finePrintSignIn, "sheet-link is-accent", () =>
        this.signIn({ kind: "header", back: { title: W.backToDoors, act: () => this.doors() } }),
      ),
      W.finePrintOpenBefore,
      button(W.finePrintOpen, "sheet-link", () => this.pickFile()),
      W.finePrintAfter,
    );
    section.append(pageDoor, appDoor, fine, privacyLine());
    let focus: HTMLElement = heading;
    if (fileReasons !== undefined) {
      const failure = element("div", "sheet-failure");
      failure.id = newId("file-failure");
      failure.tabIndex = -1;
      failure.setAttribute("role", "alert");
      failure.append(element("p", "sheet-failure-heading", FILE_WORDS.refusedHeading));
      const list = failure.appendChild(element("ul", "sheet-failure-list"));
      list.append(...fileReasons.map((reason) => element("li", undefined, reason)));
      section.append(failure);
      focus = failure;
    }
    this.show(section, focus);
  }

  /** The text card behind the app door: Question 1, its placeholder rotating. */
  textCard(): void {
    this.current = () => this.textCard();
    const { section } = card(W.textHeading, W.questionLabel);
    const box = element("textarea", "sheet-text");
    // Named by its own label, not `aria-labelledby`: Firefox's page crashed reading such a
    // name after an axe scan (as `./controls/box.ts` found).
    box.setAttribute("aria-label", W.textHeading);
    box.value = this.held;
    let shown = 0;
    box.placeholder = W.placeholders[shown]!;
    const next = button(W.next, "button primary", () => {
      this.held = box.value.trim();
      this.appSignIn();
    });
    const ready = (): void => {
      next.disabled = box.value.trim() === "";
    };
    box.addEventListener("input", () => {
      this.held = box.value;
      ready();
    });
    ready();
    const row = element("div", "sheet-row");
    row.append(
      backButton(W.backToDoors, () => {
        this.held = box.value;
        this.doors();
      }),
      next,
    );
    section.append(box, row);
    this.show(section, box);
    this.rotation = setInterval(() => {
      // Nothing changes under typed words, where the placeholder is not shown.
      if (box.value !== "") return;
      shown = (shown + 1) % W.placeholders.length;
      box.placeholder = W.placeholders[shown]!;
    }, ROTATE_MS);
  }

  private appSignIn(handle?: string, failure?: SignInFailure): void {
    this.signIn({
      kind: "app",
      ...(handle !== undefined ? { handle } : {}),
      ...(failure !== undefined ? { failure } : {}),
      held: this.held,
      back: { title: W.backToQuestion, act: () => this.textCard() },
      continueWithout: () => openBuilder({ firstAnswer: this.held }, buildPath()),
    });
  }

  /** The sign-in card come back after a failure: the same card, the handle in the box, its sentence under it. */
  failed(kind: SignInKind, handle: string, failure: SignInFailure, extra: { held?: string; fileText?: string }): void {
    switch (kind) {
      case "app":
        this.held = extra.held ?? "";
        this.appSignIn(handle, failure);
        return;
      case "page":
        this.signIn({ kind, handle, failure, back: { title: W.backToDoors, act: () => this.doors() } });
        return;
      case "returning":
        this.returning(handle, failure);
        return;
      case "file": {
        const result = extra.fileText === undefined ? undefined : openFileText(extra.fileText);
        if (result?.opened) this.fileOpened(result.engine, extra.fileText!, handle, failure);
        else this.signIn({ kind: "header", handle, failure, back: { title: W.backToDoors, act: () => this.doors() } });
        return;
      }
      case "open":
        this.signIn({ kind, handle, failure });
        return;
      case "header":
        this.signIn({ kind, handle, failure, back: { title: W.backToDoors, act: () => this.doors() } });
    }
  }

  /** A person not signed in whose browser holds an app: the card over that app, opened behind it. */
  returning(handle?: string, failure?: SignInFailure): void {
    this.signIn({
      kind: "returning",
      ...(handle !== undefined ? { handle } : {}),
      ...(failure !== undefined ? { failure } : {}),
      continueWithout: () => revealBuilder(buildPath()),
    });
  }

  /** The standalone card at `/build/<key>` for a person not signed in. */
  openThisApp(): void {
    this.signIn({ kind: "open" });
  }

  /** "Open it here": the file picker; a fresh input each time, as `./files.ts` does. */
  private pickFile(): void {
    document.getElementById("landing-picker")?.remove();
    const input = element("input");
    input.id = "landing-picker";
    input.type = "file";
    input.accept = ".json,application/json";
    input.hidden = true;
    input.tabIndex = -1;
    input.setAttribute("aria-hidden", "true");
    input.addEventListener("change", () => {
      const file = input.files?.[0];
      if (file === undefined) return;
      void file.text().then(
        (text) => {
          const result = openFileText(text);
          if (result.opened) this.fileOpened(result.engine, text);
          else this.doors(result.reasons);
        },
        () => this.doors([FILE_WORDS.unreadable]),
      );
    });
    document.body.append(input);
    input.click();
  }

  /** A file's app behind the sign-in card, with the returning visitor's hint and ← back to the doors. */
  private fileOpened(engine: Engine, fileText: string, handle?: string, failure?: SignInFailure): void {
    // Kept in the browser at once if the person continues (§ 1 item 10), and not if they turn back.
    openBuilder({ engine, saveNow: true }, undefined, false);
    this.signIn({
      kind: "file",
      ...(handle !== undefined ? { handle } : {}),
      ...(failure !== undefined ? { failure } : {}),
      fileText,
      back: { title: W.backToDoors, act: () => this.doors() },
      continueWithout: () => revealBuilder(buildPath()),
    });
  }

  /** The sign-in card in its variants. */
  signIn(options: SignInCard): void {
    const { kind } = options;
    const words =
      kind === "app" || kind === "returning" || kind === "file"
        ? { heading: W.appHeading, line: kind === "app" ? W.appHint : W.returningHint }
        : kind === "open"
          ? { heading: W.openHeading, line: undefined }
          : { heading: W.pageHeading, line: W.pageLine };
    const { section } = card(words.heading);
    if (words.line !== undefined) section.append(element("p", "sheet-fine is-large", words.line));

    // A div, not a form: Firefox takes a lone text box in a form with a submit button for a
    // sign-in form's username and lays its password menu over the suggestions, ignoring
    // autocomplete="off" there (build-log entry 50). Enter in the box and the button sign in.
    const form = element("div", "sheet-form");
    const boxId = newId("handle");
    const label = element("label", "sheet-box-label", W.handleLabel);
    label.htmlFor = boxId;
    const box = element("input", "sheet-box");
    box.id = boxId;
    box.type = "text";
    box.spellcheck = false;
    box.setAttribute("autocapitalize", "none");
    box.placeholder = W.handlePlaceholder;
    box.value = options.handle ?? "";
    form.append(label, withSuggestions(box, () => ready()));

    const failureLine = element("p", "sheet-failure");
    failureLine.id = newId("sign-in-failure");
    const showFailure = (failure: SignInFailure | undefined): void => {
      failureLine.textContent = failure === undefined ? "" : FAILURE_WORDS[failure];
      failureLine.hidden = failure === undefined;
      if (failure === undefined) box.removeAttribute("aria-describedby");
      else box.setAttribute("aria-describedby", failureLine.id);
    };
    showFailure(options.failure);
    form.append(failureLine);

    const make = element("p", "sheet-fine");
    const link = element("a", undefined, W.newLink);
    link.href = W.newHref;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    make.append(W.newBefore, link, W.newAfter);
    form.append(make, privacyLine());

    const row = element("div", "sheet-row");
    const back = options.back !== undefined ? backButton(options.back.title, options.back.act) : undefined;
    const cont = options.continueWithout !== undefined ? button(W.continueWithout, "button", options.continueWithout) : undefined;
    const submit = element("button", "button primary", W.signIn);
    submit.type = "button";
    if (back !== undefined) row.append(back);
    else row.append(element("span", "sheet-row-spacer"));
    if (cont !== undefined) row.append(cont);
    row.append(submit);
    form.append(row);
    section.append(form);

    const ready = (): void => {
      submit.disabled = box.value.trim() === "";
    };
    box.addEventListener("input", ready);
    ready();

    let signingIn = false;
    const busy = (on: boolean): void => {
      signingIn = on;
      setSigningIn(on);
      box.readOnly = on;
      for (const el of [back, cont]) if (el !== undefined) el.disabled = on;
      submit.replaceChildren();
      if (on) {
        const spinner = element("span", "sheet-spinner");
        spinner.setAttribute("aria-hidden", "true");
        submit.append(spinner, W.signingIn);
        submit.setAttribute("aria-disabled", "true");
      } else {
        submit.textContent = W.signIn;
        submit.removeAttribute("aria-disabled");
      }
    };

    const start = (): void => {
      const handle = box.value.trim();
      if (signingIn || handle === "") return;
      showFailure(undefined);
      busy(true);
      keepPending({
        kind,
        handle,
        ...(options.held !== undefined ? { held: options.held } : {}),
        ...(options.fileText !== undefined ? { fileText: options.fileText } : {}),
      });
      const returnTo = kind === "open" ? location.pathname : ROOT;
      this.auth.signIn(handle, returnTo).catch((e: unknown) => {
        busy(false);
        const notFound = e === "not-found" || (e instanceof Error && e.message === "not-found");
        showFailure(notFound ? "not-found" : "return-failed");
        box.focus();
      });
    };
    submit.addEventListener("click", start);
    // Enter signs in, unless it just picked a suggestion (`./handle-suggest.ts` handles that first).
    box.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.defaultPrevented && !e.isComposing) {
        e.preventDefault();
        start();
      }
    });

    const behindBuilder = kind === "returning" || kind === "file";
    this.stopRotation();
    if (behindBuilder) showSheet(section, { behind: "builder" });
    else showSheet(section, { behind: "backdrop", header: "name" });
    box.focus();
  }

  private stopRotation(): void {
    if (this.rotation !== undefined) clearInterval(this.rotation);
    this.rotation = undefined;
  }
}

/** The not-found page: there is no page at this address, and a link to the root. */
export function notFoundPage(signedIn: boolean): void {
  const { section, heading } = card(W.noPage);
  const link = element("a", "sheet-link-out", W.toRoot);
  link.href = ROOT;
  section.append(link);
  showSheet(section, { behind: "backdrop", header: signedIn ? "name" : "sign-in" });
  heading.focus();
}

/**
 * A record that is there and will not read: a page of the not-found page's shape with the
 * reason, Download as-is (the record as it came, when the repo gave it) and a link to the
 * dashboard (§ 1 item 13).
 */
export function unreadablePage(key: string, reasons: readonly string[], raw: unknown): void {
  const { section, heading } = card(W.unreadableHeading);
  for (const reason of reasons) section.append(element("p", "sheet-reason", reason));
  const row = element("div", "sheet-row is-start");
  if (raw !== undefined) {
    row.append(
      button(W.downloadAsIs, "button", () => {
        const url = URL.createObjectURL(new Blob([JSON.stringify(raw, null, 2) + "\n"], { type: "application/json" }));
        const link = element("a");
        link.href = url;
        link.download = `${key}.json`;
        link.hidden = true;
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 0);
      }),
    );
  }
  const link = element("a", "sheet-link-out", W.toDashboard);
  link.href = ROOT;
  row.append(link);
  section.append(row);
  showSheet(section, { behind: "backdrop", header: "name" });
  heading.focus();
}
