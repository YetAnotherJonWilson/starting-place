/**
 * The sign-in box's memory and suggestions (experiment-log entry 48; the spec draws neither).
 * The handles this browser signed in with are kept, the last one filling an empty box; while the
 * person types, a list under the box offers the kept handles that start with what is typed, then
 * the matches from Bluesky's public handle search, as other atproto sign-ins do. Picking one
 * fills the box; Sign in still starts the sign-in.
 *
 * The box is an ARIA combobox: arrows move through the list, Enter picks, Escape closes.
 */

import { element, newId } from "./controls/dom";

const KEPT_KEY = "wizard.signedInHandles";
const KEPT_MAX = 5;
const SEARCH_URL = "https://public.api.bsky.app/xrpc/app.bsky.actor.searchActorsTypeahead";
const SEARCH_LIMIT = 6;
const WAIT_MS = 150;

/** The handles this browser signed in with, the latest first. */
export function keptHandles(storage: () => Storage | undefined = () => globalThis.localStorage): string[] {
  try {
    const v: unknown = JSON.parse(storage()?.getItem(KEPT_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((h): h is string => typeof h === "string") : [];
  } catch {
    return [];
  }
}

/** Keeps `handle` as the latest signed-in handle. A DID (no handle found) is not kept. */
export function keepHandle(handle: string, storage: () => Storage | undefined = () => globalThis.localStorage): void {
  if (handle === "" || handle.startsWith("did:")) return;
  const h = handle.toLowerCase();
  try {
    const list = [h, ...keptHandles(storage).filter((k) => k !== h)].slice(0, KEPT_MAX);
    storage()?.setItem(KEPT_KEY, JSON.stringify(list));
  } catch {
    // Storage blocked: nothing is remembered.
  }
}

interface Suggestion { handle: string; name?: string; avatar?: string }

/** Matches from the public handle search; none when it cannot be reached. */
async function search(q: string, signal: AbortSignal): Promise<Suggestion[]> {
  const res = await fetch(`${SEARCH_URL}?q=${encodeURIComponent(q)}&limit=${SEARCH_LIMIT}`, { signal });
  if (!res.ok) return [];
  const data = (await res.json()) as { actors?: { handle?: string; displayName?: string; avatar?: string }[] };
  return (data.actors ?? [])
    .filter((a) => typeof a.handle === "string" && a.handle !== "handle.invalid")
    .map((a) => ({
      handle: a.handle!,
      ...(a.displayName ? { name: a.displayName } : {}),
      ...(a.avatar ? { avatar: a.avatar } : {}),
    }));
}

/**
 * Wraps `box` in a field with the suggestion list and returns the field to place where the box was.
 * `changed` is called after a pick, so the form's Sign in can enable.
 */
export function withSuggestions(box: HTMLInputElement, changed: () => void): HTMLElement {
  const field = element("div", "handle-field");
  const list = element("ul", "handle-list");
  list.id = newId("handle-list");
  list.setAttribute("role", "listbox");
  list.hidden = true;
  field.append(box, list);

  box.autocomplete = "off";
  box.setAttribute("role", "combobox");
  box.setAttribute("aria-autocomplete", "list");
  box.setAttribute("aria-controls", list.id);
  box.setAttribute("aria-expanded", "false");

  let shown: Suggestion[] = [];
  let active = -1;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let inFlight: AbortController | undefined;

  const close = (): void => {
    shown = [];
    active = -1;
    list.hidden = true;
    list.replaceChildren();
    box.setAttribute("aria-expanded", "false");
    box.removeAttribute("aria-activedescendant");
  };

  const pick = (s: Suggestion): void => {
    box.value = s.handle;
    close();
    changed();
  };

  const mark = (i: number): void => {
    active = i;
    [...list.children].forEach((li, n) => li.setAttribute("aria-selected", String(n === i)));
    const li = list.children[i];
    if (li !== undefined) {
      box.setAttribute("aria-activedescendant", li.id);
      li.scrollIntoView({ block: "nearest" });
    } else box.removeAttribute("aria-activedescendant");
  };

  const draw = (items: Suggestion[]): void => {
    shown = items;
    active = -1;
    list.replaceChildren(
      ...items.map((s) => {
        const li = element("li", "handle-option");
        li.id = newId("handle-option");
        li.setAttribute("role", "option");
        li.setAttribute("aria-selected", "false");
        if (s.avatar !== undefined) {
          const img = element("img", "handle-avatar");
          img.src = s.avatar;
          img.alt = "";
          li.append(img);
        } else li.append(element("span", "handle-avatar"));
        const words = element("span", "handle-words");
        if (s.name !== undefined) words.append(element("span", "handle-name", s.name));
        words.append(element("span", "handle-handle", `@${s.handle}`));
        li.append(words);
        // Keep the box's focus through the press.
        li.addEventListener("mousedown", (e) => e.preventDefault());
        li.addEventListener("click", () => pick(s));
        return li;
      }),
    );
    list.hidden = items.length === 0;
    box.setAttribute("aria-expanded", String(items.length > 0));
    box.removeAttribute("aria-activedescendant");
  };

  const update = (): void => {
    const q = box.value.trim().replace(/^@/, "").toLowerCase();
    clearTimeout(timer);
    inFlight?.abort();
    if (q === "") return close();
    const kept = keptHandles()
      .filter((h) => h.startsWith(q) && h !== q)
      .map((handle) => ({ handle }));
    draw(kept);
    timer = setTimeout(() => {
      const controller = new AbortController();
      inFlight = controller;
      search(q, controller.signal)
        .then((found) => {
          if (controller.signal.aborted || box.readOnly) return;
          const keptSet = new Set(kept.map((k) => k.handle));
          // A kept handle found again takes the search's name and picture, in its kept place.
          const merged = kept.map((k) => found.find((f) => f.handle === k.handle) ?? k);
          draw([...merged, ...found.filter((f) => !keptSet.has(f.handle) && f.handle !== q)]);
        })
        .catch(() => {
          // Offline or refused: the kept handles stay as they are.
        });
    }, WAIT_MS);
  };

  box.addEventListener("input", update);
  box.addEventListener("blur", () => {
    clearTimeout(timer);
    inFlight?.abort();
    close();
  });
  box.addEventListener("keydown", (e) => {
    if (list.hidden) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      mark((active + 1) % shown.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      mark(active <= 0 ? shown.length - 1 : active - 1);
    } else if (e.key === "Enter" && active >= 0) {
      e.preventDefault();
      pick(shown[active]!);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
    }
  });

  return field;
}
