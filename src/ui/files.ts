/**
 * Export and Open a file, the header menu's two entries (`builder/ui-spec.md` § 1 items 9 and
 * 13, in appspec-design). Export downloads the working document alone, at any time, with no
 * dialog. Open a file reads one through the file picker; while an app is in progress, an
 * inline confirm under the header first says the file replaces it and offers Export. A file
 * that will not open shows the reasons in the same place, and the app open now is untouched.
 * A file that opens replaces the session's engine, ends the run of cards and draws the
 * workspace afresh. The reading itself is in `./open-file.ts`; the words in
 * `src/templates/file-words.ts`. Neither the confirm nor the reason is drawn (Appendix B): they
 * take the banner's look, warn and error.
 */

import { FILE_WORDS } from "../templates/file-words";
import { element, newId } from "./controls/dom";
import { exportName, exportText, inProgress, openFileText } from "./open-file";
import type { Engine } from "../engine/engine";
import type { BrowserSession } from "./session";
import type { Frame } from "./workspace";

/**
 * `opened` takes an app a file opened, in place of the app open now (the builder starts its
 * saving, `./builder.ts`); without it the session opens it and the workspace is drawn afresh.
 */
export function wireFiles(frame: Frame, session: BrowserSession, opened?: (engine: Engine) => void): void {
  const { header } = frame;

  const panel = element("section", "file-notice");
  panel.hidden = true;
  const heading = panel.appendChild(element("h2", "file-notice-heading"));
  heading.id = newId("file-notice");
  heading.tabIndex = -1;
  panel.setAttribute("aria-labelledby", heading.id);
  const sentence = panel.appendChild(element("p", "file-notice-sentence"));
  const reasons = panel.appendChild(element("ul", "file-notice-reasons"));
  const actions = panel.appendChild(element("div", "file-notice-actions"));
  header.root.after(panel);

  const button = (label: string, act: () => void, primary = false): HTMLButtonElement => {
    const el = element("button", primary ? "button primary" : "button", label);
    el.type = "button";
    el.addEventListener("click", act);
    return el;
  };

  const hide = (refocus: boolean): void => {
    if (panel.hidden) return;
    panel.hidden = true;
    if (refocus) header.root.querySelector<HTMLElement>(".header-burger")?.focus();
  };

  const show = (tone: "warn" | "error", words: { heading: string; sentence: string }, lines: string[], buttons: HTMLButtonElement[]): void => {
    panel.dataset.tone = tone;
    heading.textContent = words.heading;
    sentence.textContent = words.sentence;
    reasons.replaceChildren(...lines.map((line) => element("li", undefined, line)));
    reasons.hidden = lines.length === 0;
    actions.replaceChildren(...buttons);
    panel.hidden = false;
    heading.focus();
  };

  const exportFile = (): void => {
    const doc = session.snapshot().doc;
    const url = URL.createObjectURL(new Blob([exportText(doc)], { type: "application/json" }));
    const link = element("a");
    link.href = url;
    link.download = exportName(doc);
    link.hidden = true;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  };


  /** At most this many reasons are listed; the rest are counted. */
  const SHOWN = 3;
  const refuse = (all: string[]): void => {
    const lines = all.length > SHOWN ? [...all.slice(0, SHOWN), FILE_WORDS.more(all.length - SHOWN)] : all;
    show("error", { heading: FILE_WORDS.refusedHeading, sentence: FILE_WORDS.refusedSentence }, lines, [
      button(FILE_WORDS.chooseAnother, pick, true),
      button(FILE_WORDS.close, () => hide(true)),
    ]);
  };

  /**
   * The file picker: a fresh input each time, kept out of the focus order. Reusing one input
   * crashed Firefox's page now and then on the second pick, in the browser tests.
   */
  let picker: HTMLInputElement | undefined;
  const pick = (): void => {
    picker?.remove();
    const input = element("input");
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
          if (!result.opened) {
            refuse(result.reasons);
            return;
          }
          hide(false);
          if (opened !== undefined) opened(result.engine);
          else {
            session.open(result.engine);
            frame.redraw();
          }
        },
        () => refuse([FILE_WORDS.unreadable]),
      );
    });
    document.body.append(input);
    picker = input;
    input.click();
  };

  const openFile = (): void => {
    if (!inProgress(session.snapshot().doc)) {
      pick();
      return;
    }
    show("warn", { heading: FILE_WORDS.replaceHeading, sentence: FILE_WORDS.replaceSentence }, [], [
      button(FILE_WORDS.exportFirst, exportFile),
      button(FILE_WORDS.chooseFile, pick, true),
      button(FILE_WORDS.cancel, () => hide(true)),
    ]);
  };

  panel.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      hide(true);
    }
  });
  // A card opening over the workspace puts the header out of reach; the notice goes with it.
  new MutationObserver(() => {
    if (header.root.inert) hide(false);
  }).observe(header.root, { attributes: true, attributeFilter: ["inert"] });

  header.setMenuAction("export", exportFile);
  header.setMenuAction("open-file", openFile);
}
