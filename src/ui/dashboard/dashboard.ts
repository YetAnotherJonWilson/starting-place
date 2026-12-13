/**
 * The dashboard, where a signed-in person lands (`builder/ui-spec.md` § 7 item 1 and § 1 item
 * 3, in appspec-design), as little as sign-in needs (`notes/build-log.md` entry 31,
 * appspec-design): nothing can run before stage 4, so it opens already arranging
 * (§ 7 item 1 point 5) and shows the shelf alone, under the header. No panes, no library, no
 * Arrange button, no page switch. Drawn as `mockups/ui-13-dashboard-modes.html` form A,
 * situation 4, the delete confirm as situation 6's `#a6-del`.
 *
 * The shelf holds New app first, Open a file second, then one tile per app, most recently
 * changed first, as the repo lists them. A tile, or its button, opens the builder at the app's
 * address; its × asks the inline confirm of § 7 item 14 point 5 in the tile's place, the app's
 * name typed to confirm. Delete first asks the server to take the app's deployed copy down, so
 * its address stops serving and its name is free (triage B10); only then is the design
 * deleted, and if the take-down fails nothing is. A record that will not open shows its reason in place with Download
 * as-is, and its × still deletes (§ 1 item 13).
 *
 * The header is the landing's (`../sheet.ts`), the tool's name where the app's name sits, with
 * the person's handle and its menu at the right.
 */

import { FILE_WORDS } from "../../templates/file-words";
import type { Account } from "../../net/auth";
import { fakeInstalled, fakeUndeployer } from "../../net/fake";
import { createUndeployer, GENERATE_WORDS, type Undeployer } from "../../net/generate";
import type { AppSummary } from "../../net/repo";
import { element, newId } from "../controls/dom";
import { openFileInRepo, openNewApp } from "../new-app";
import { openFileText } from "../open-file";
import { buildPath } from "../routes";
import { showSheet } from "../sheet";
import { openStoredApp } from "./open-app";
import { thumbnail } from "./thumbnail";
import { tileOf, type Tile } from "./tiles";
import { DASHBOARD_WORDS as W } from "./words";

function button(label: string, className: string, act: () => void): HTMLButtonElement {
  const el = element("button", className, label);
  el.type = "button";
  el.addEventListener("click", act);
  return el;
}

function download(name: string, value: unknown): void {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2) + "\n"], { type: "application/json" }));
  const link = element("a");
  link.href = url;
  link.download = name;
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

const reasonOf = (e: unknown): string => (e instanceof Error && e.message !== "" ? e.message : String(e));

/** The fake take-down in the browser tests; the worker's route on a real sign-in. */
function undeployerOf(account: Account): Undeployer {
  if (fakeInstalled()) return fakeUndeployer();
  if (account.tokens === undefined) return { undeploy: async () => ({ ok: false, reason: GENERATE_WORDS.notConfirmed }) };
  return createUndeployer(account.tokens, location.origin);
}

export function openDashboard(account: Account): void {
  const undeployer = undeployerOf(account);
  const section = element("section", "dashboard");
  const head = section.appendChild(element("div", "shelf-head"));
  const heading = head.appendChild(element("h2", "shelf-heading", W.shelfHeading));
  heading.id = newId("shelf-heading");
  heading.tabIndex = -1;
  section.setAttribute("aria-labelledby", heading.id);
  head.append(element("p", "shelf-line", W.shelfLine));

  const failure = section.appendChild(element("div", "shelf-failure"));
  failure.hidden = true;
  failure.tabIndex = -1;
  failure.setAttribute("role", "alert");

  const list = section.appendChild(element("ul", "shelf-tiles"));
  list.setAttribute("role", "list");
  list.setAttribute("aria-labelledby", heading.id);
  const newApp = button(W.newApp, "shelf-tile is-new", () => openNewApp(account));
  const openFile = button(W.openFile, "shelf-tile is-new", () => pickFile());
  for (const first of [newApp, openFile]) list.appendChild(element("li", "shelf-slot")).append(first);

  const fail = (heading: string, reasons: readonly string[]): void => {
    failure.replaceChildren(element("p", "shelf-failure-heading", heading));
    if (reasons.length > 0) {
      const lines = failure.appendChild(element("ul", "shelf-failure-list"));
      lines.append(...reasons.map((reason) => element("li", undefined, reason)));
    }
    failure.hidden = false;
    failure.focus();
  };

  /** The file picker: a fresh input each time, as `../files.ts` does. */
  let picker: HTMLInputElement | undefined;
  const pickFile = (): void => {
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
          if (result.opened) openFileInRepo(result.engine);
          else fail(FILE_WORDS.refusedHeading, result.reasons);
        },
        () => fail(FILE_WORDS.refusedHeading, [FILE_WORDS.unreadable]),
      );
    });
    document.body.append(input);
    picker = input;
    input.click();
  };

  const open = (key: string): void => {
    history.pushState(null, "", buildPath(key));
    void openStoredApp(account, key);
  };

  /** Draws a tile at rest in its slot. */
  const drawTile = (slot: HTMLLIElement, tile: Tile): void => {
    const card = element("div", "shelf-tile");
    card.dataset.kind = tile.kind;
    card.dataset.key = tile.key;
    const x = button("×", "tile-x", () => confirmDelete(slot, tile));
    x.title = W.deleteTitle;
    x.setAttribute("aria-label", W.deleteLabel(tile.name));
    const actions = element("div", "tile-actions");
    if (tile.kind === "app") {
      card.append(thumbnail(tile.miniature));
      card.append(element("h3", "tile-name", tile.name));
      tile.left.forEach((line, i) => card.append(element("p", i === 0 ? "tile-meta is-warn" : "tile-meta", line)));
      if (tile.saved !== undefined) card.append(element("p", "tile-meta", tile.saved));
      const go = button(tile.finished ? W.edit : W.continueIn, "tile-link", () => open(tile.key));
      actions.append(go);
      // A press anywhere on the tile but its buttons opens it too.
      card.addEventListener("click", (event) => {
        if (!(event.target instanceof Element) || event.target.closest("button") === null) open(tile.key);
      });
      card.classList.add("is-openable");
    } else {
      card.append(element("h3", "tile-name", tile.name));
      card.append(element("p", "tile-meta is-error", W.unreadable));
      card.append(element("p", "tile-meta", tile.reason));
      if (tile.saved !== undefined) card.append(element("p", "tile-meta", tile.saved));
      // The record as stored.
      actions.append(button(W.downloadAsIs, "tile-link", () => download(`${tile.key}.json`, summaries.get(tile.key)?.raw ?? null)));
    }
    actions.append(x);
    card.append(actions);
    slot.replaceChildren(card);
  };

  /** The inline confirm in the tile's place (§ 7 item 14 point 5). */
  const confirmDelete = (slot: HTMLLIElement, tile: Tile): void => {
    const box = element("div", "shelf-tile is-confirm");
    box.setAttribute("role", "group");
    const sentence = box.appendChild(element("p", "tile-confirm-sentence"));
    sentence.id = newId("delete-confirm");
    box.setAttribute("aria-labelledby", sentence.id);
    sentence.append(W.deletes, element("b", undefined, tile.name), W.deletesAfter);
    const row = box.appendChild(element("div", "tile-actions"));
    const typed = row.appendChild(element("input", "tile-typed"));
    typed.type = "text";
    typed.autocomplete = "off";
    typed.spellcheck = false;
    typed.placeholder = W.typeToConfirm(tile.name);
    typed.setAttribute("aria-label", W.typeToConfirm(tile.name));
    const reason = element("p", "tile-meta is-error");
    reason.setAttribute("role", "alert");
    reason.hidden = true;

    const keep = (): void => {
      drawTile(slot, tile);
      slot.querySelector<HTMLElement>(".tile-x")?.focus();
    };
    const matches = (): boolean => typed.value.trim() === tile.name;
    const failed = (text: string): void => {
      reason.textContent = text;
      reason.hidden = false;
      for (const el of [typed, keepButton]) el.disabled = false;
      del.disabled = !matches();
      typed.focus();
    };
    const remove = async (): Promise<void> => {
      if (!matches() || del.disabled) return;
      for (const el of [typed, del, keepButton]) el.disabled = true;
      // The deployed copy first: with the design gone, nothing could free its address later.
      const down = await undeployer.undeploy(tile.key);
      if (!down.ok) return failed(W.notDeleted(down.reason));
      try {
        await account.repo.delete(tile.key);
      } catch (e) {
        return failed(reasonOf(e));
      }
      const next = slot.nextElementSibling ?? slot.previousElementSibling;
      slot.remove();
      summaries.delete(tile.key);
      (next?.querySelector<HTMLElement>(".tile-link, .shelf-tile.is-new") ?? newApp).focus();
    };
    const del = row.appendChild(button(W.delete, "button tile-delete", () => void remove()));
    del.disabled = true;
    const keepButton = row.appendChild(button(W.keep, "button", keep));
    typed.addEventListener("input", () => {
      del.disabled = !matches();
    });
    box.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        keep();
      } else if (event.key === "Enter" && event.target === typed) {
        event.preventDefault();
        void remove();
      }
    });
    box.append(reason);
    slot.replaceChildren(box);
    typed.focus();
  };

  const summaries = new Map<string, AppSummary>();

  showSheet(section, { behind: "backdrop", header: "name" });
  heading.focus();

  void account.repo.list().then(
    (apps) => {
      const now = new Date();
      for (const summary of apps) {
        summaries.set(summary.key, summary);
        drawTile(list.appendChild(element("li", "shelf-slot")), tileOf(summary, now));
      }
      section.dataset.listed = "";
    },
    (e: unknown) => {
      fail(reasonOf(e), []);
      section.dataset.listed = "";
    },
  );
}
