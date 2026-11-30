/**
 * A search over the network's published data types (`SearchControl`; scenario C of
 * `mockups/ui-09-question-cards.html`, the card in place of `mockups/ui-11-notices.html`
 * scenario B). The run gives every word; this module calls the lookups
 * (`../lookups/`), since the engine never calls the network (`builder/ui-spec.md` § 3
 * item 6), and gives the chosen result, its fields fetched, as a `FoundType`.
 *
 * Two tabs: Search (Lexicon Garden's suggestions and the LexiStats matches, merged, as the
 * person types) and Browse popular (the LexiStats catalog by category and sort). Under both,
 * an address typed directly. Picking a result fetches its definition; the card can go on once
 * it has come. A failure shows in place of what failed, with Retry (§ 1 item 13).
 */

import type { CardValue, FoundField, FoundType, SearchControl, SearchWords } from "../../templates";
import { LexiconGarden, type ResolvedLexicon } from "../lookups/lexicon-garden";
import { lexiconRecordFields } from "../lookups/lexicon-fields";
import { LexiconSearch } from "../lookups/lexicon-search";
import { filterRecords, findByNsid, LexiStats, type LexiStatEntry } from "../lookups/lexistats";
import { element, newId } from "./dom";
import type { Draw } from "./types";

/** The lookups, one of each for the page, so the catalog is fetched once a session. */
const garden = new LexiconGarden();
const catalog = new LexiStats();
const search = new LexiconSearch(garden, catalog);

/** How many browse results show before Show more. */
const PAGE = 20;

/** A result row's facts, before its fields are fetched. */
interface Listed {
  nsid: string;
  description?: string;
  category?: string;
  usersWeek?: number;
  events?: number;
}

function fill(template: string, values: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (all, key: string) => values[key] ?? all);
}

function count(n: number): string {
  return n.toLocaleString("en-US");
}

function listedFrom(entry: LexiStatEntry | undefined, nsid: string): Listed {
  return {
    nsid,
    ...(entry?.description !== undefined ? { description: entry.description } : {}),
    ...(entry?.category !== undefined ? { category: entry.category } : {}),
    ...(entry?.unique_users_7d !== undefined ? { usersWeek: entry.unique_users_7d } : {}),
    ...(entry?.total_events !== undefined ? { events: entry.total_events } : {}),
  };
}

/** The found type from a fetched definition, or null when it is not a kind of record. */
function foundFrom(listed: Listed, resolved: ResolvedLexicon): FoundType | null {
  const record = lexiconRecordFields(resolved.schema);
  if (record === null) return null;
  const fields: FoundField[] = [
    ...record.fields.map((f) => ({
      name: f.name,
      required: f.required === true,
      type: f.type,
      ...("accept" in f && Array.isArray(f.accept) ? { accept: f.accept } : {}),
    })),
    ...record.unmapped.map((u) => ({ name: u.name, required: false, lexiconType: u.lexiconType })),
  ];
  const description = listed.description ?? resolved.schema.defs.main?.description ?? resolved.schema.description;
  return {
    ...listed,
    ...(description !== undefined ? { description } : {}),
    cardinality: record.cardinality,
    fields,
  };
}

/** A failure block: its heading, sentence, the reason as returned, and Retry. */
function failure(words: SearchWords, what: { heading: string; sentence: string }, reason: string, retry: () => void): HTMLElement {
  const block = element("div", "card-failure");
  block.setAttribute("role", "alert");
  block.append(element("p", "card-failure-heading", what.heading), element("p", "card-failure-sentence", what.sentence));
  block.append(element("p", "card-failure-reason", reason));
  const row = element("div", "card-failure-row");
  const button = element("button", "button", words.retry);
  button.type = "button";
  button.addEventListener("click", retry);
  row.append(button);
  block.append(row);
  return block;
}

function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export const drawSearch: Draw<SearchControl> = (control, { initial, changed }) => {
  const words = control.words;
  const holder = element("div", "card-search");
  const radioName = newId("card-result");

  let chosen: FoundType | undefined;
  const given = initial?.[control.key];
  if (given !== undefined && given !== null && typeof given === "object" && !Array.isArray(given)) {
    chosen = given as unknown as FoundType;
  }
  /** Counts fetches, so a slower answer for an earlier pick never replaces a later one. */
  let fetchTicket = 0;

  // --- the chosen result's fetch: its status, under the tabs -----------------------------
  const fetchStatus = element("div", "card-search-fetch");
  fetchStatus.setAttribute("aria-live", "polite");

  const choose = (listed: Listed): void => {
    chosen = undefined;
    changed();
    const ticket = ++fetchTicket;
    fetchStatus.replaceChildren(element("p", "card-search-status", words.fetching));
    garden.resolve(listed.nsid).then(
      (resolved) => {
        if (ticket !== fetchTicket) return;
        const found = foundFrom(listed, resolved);
        if (found === null) {
          fetchStatus.replaceChildren(element("p", "card-search-status", words.notRecord));
          return;
        }
        fetchStatus.replaceChildren();
        chosen = found;
        changed();
      },
      (error: unknown) => {
        if (ticket !== fetchTicket) return;
        fetchStatus.replaceChildren(failure(words, words.fetchFailed, reasonOf(error), () => choose(listed)));
      },
    );
  };

  /** One result row: a radio with the type's address, its category, description and numbers. */
  const resultRow = (listed: Listed, checked: boolean): HTMLElement => {
    const row = element("label", "option card-result");
    const input = element("input");
    input.type = "radio";
    input.name = radioName;
    input.checked = checked;
    const top = element("span", "card-result-nsid", listed.nsid);
    if (listed.category !== undefined) top.append(element("span", "card-result-tag", listed.category));
    row.append(input, top);
    if (listed.description !== undefined) row.append(element("span", "card-result-description", listed.description));
    if (listed.usersWeek !== undefined && listed.events !== undefined) {
      row.append(
        element("span", "card-result-stats", fill(words.stats, { users: count(listed.usersWeek), events: count(listed.events) })),
      );
    }
    input.addEventListener("change", () => {
      if (input.checked) choose(listed);
    });
    return row;
  };

  const resultList = (): HTMLFieldSetElement => {
    const list = element("fieldset", "card-options card-results");
    list.setAttribute("aria-label", words.resultsLabel);
    return list;
  };

  const isChosen = (nsid: string): boolean => chosen?.nsid === nsid;

  // --- the tabs -------------------------------------------------------------------------
  const tablist = element("div", "card-tabs");
  tablist.setAttribute("role", "tablist");
  const searchTab = element("button", "card-tab", words.searchTab);
  const browseTab = element("button", "card-tab", words.browseTab);
  const searchPanel = element("div", "card-tab-panel");
  const browsePanel = element("div", "card-tab-panel");
  const tabs = [
    { tab: searchTab, panel: searchPanel },
    { tab: browseTab, panel: browsePanel },
  ];
  for (const { tab, panel } of tabs) {
    tab.type = "button";
    tab.id = newId("card-tab");
    panel.id = newId("card-tab-panel");
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-controls", panel.id);
    panel.setAttribute("role", "tabpanel");
    panel.setAttribute("aria-label", tab.textContent ?? "");
    tablist.append(tab);
  }
  let browseOpened = false;
  const select = (index: number): void => {
    tabs.forEach(({ tab, panel }, i) => {
      const on = i === index;
      tab.setAttribute("aria-selected", on ? "true" : "false");
      tab.tabIndex = on ? 0 : -1;
      tab.classList.toggle("is-on", on);
      panel.hidden = !on;
    });
    if (index === 1 && !browseOpened) {
      browseOpened = true;
      loadBrowse();
    }
  };
  tabs.forEach(({ tab }, i) => {
    tab.addEventListener("click", () => select(i));
    tab.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
      event.preventDefault();
      const next = (i + (event.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length;
      select(next);
      tabs[next]!.tab.focus();
    });
  });

  // --- Search ---------------------------------------------------------------------------
  const query = element("input", "card-line");
  query.type = "text";
  // No words show beside the box but its placeholder, so it is named by its own label.
  query.setAttribute("aria-label", words.queryLabel);
  query.autocomplete = "off";
  query.spellcheck = false;
  query.placeholder = words.queryLabel;
  const searchStatus = element("div", "card-search-results");
  searchStatus.setAttribute("aria-live", "polite");
  searchPanel.append(query, searchStatus);

  const showSearch = (results: Awaited<ReturnType<LexiconSearch["search"]>>): void => {
    if (results.query === "") {
      searchStatus.replaceChildren();
      if (chosen !== undefined) {
        const list = resultList();
        list.append(resultRow(chosen, true));
        searchStatus.append(list);
      }
      return;
    }
    if (results.failed) {
      searchStatus.replaceChildren(failure(words, words.searchFailed, results.reason ?? "", () => runSearch(results.query)));
      return;
    }
    const loaded = catalog.cached();
    const listed: Listed[] = [
      ...results.garden
        .filter((s) => s.lexiconType === "record")
        .map((s) => listedFrom(loaded ? findByNsid(loaded, s.nsid) : undefined, s.nsid)),
      ...results.catalogOnly.filter((l) => l.schema_type === "record").map((l) => listedFrom(l, l.nsid)),
    ];
    if (listed.length === 0) {
      searchStatus.replaceChildren(element("p", "card-search-status", words.noResults));
      return;
    }
    const list = resultList();
    for (const l of listed) list.append(resultRow(l, isChosen(l.nsid)));
    searchStatus.replaceChildren(list);
  };

  const runSearch = (text: string): void => {
    search.cancel();
    searchStatus.replaceChildren(element("p", "card-search-status", words.searching));
    void search.search(text).then((results) => {
      if (query.value.trim() === text) showSearch(results);
    });
  };

  query.addEventListener("input", () => {
    const text = query.value.trim();
    if (text !== "") searchStatus.replaceChildren(element("p", "card-search-status", words.searching));
    search.typed(query.value, showSearch);
  });
  query.addEventListener("keydown", (event) => {
    // Enter searches now; it does not send the card.
    if (event.key !== "Enter") return;
    event.preventDefault();
    if (query.value.trim() !== "") runSearch(query.value.trim());
  });

  // --- Browse popular -------------------------------------------------------------------
  const pills = element("div", "card-pills");
  pills.setAttribute("role", "group");
  pills.setAttribute("aria-label", words.categoriesLabel);
  const sortId = newId("card-sort");
  const sortRow = element("div", "card-sort");
  const sortLabel = element("label", undefined, words.sortLabel);
  sortLabel.htmlFor = sortId;
  const sort = element("select", "card-select");
  sort.id = sortId;
  for (const [value, label] of [
    ["users", words.sorts.users],
    ["events", words.sorts.events],
    ["name", words.sorts.name],
  ] as const) {
    const option = element("option", undefined, label);
    option.value = value;
    sort.append(option);
  }
  sortRow.append(sortLabel, sort);
  const browseResults = element("div", "card-search-results");
  browseResults.setAttribute("aria-live", "polite");
  const more = element("button", "card-more");
  more.type = "button";
  browsePanel.append(pills, sortRow, browseResults, more);

  let records: LexiStatEntry[] = [];
  let category: string | undefined;
  let shown = PAGE;

  const drawBrowse = (): void => {
    const picked = records.filter((l) => category === undefined || (l.category ?? "other") === category);
    const by = sort.value;
    picked.sort((a, b) =>
      by === "name"
        ? a.nsid.localeCompare(b.nsid)
        : by === "events"
          ? (b.total_events ?? 0) - (a.total_events ?? 0)
          : (b.unique_users_7d ?? 0) - (a.unique_users_7d ?? 0),
    );
    const list = resultList();
    for (const l of picked.slice(0, shown)) list.append(resultRow(listedFrom(l, l.nsid), isChosen(l.nsid)));
    browseResults.replaceChildren(list);
    const remaining = picked.length - shown;
    more.hidden = remaining <= 0;
    more.textContent = fill(words.more, { n: count(Math.max(remaining, 0)) });
  };

  const drawPills = (): void => {
    const counts = new Map<string, number>();
    for (const l of records) counts.set(l.category ?? "other", (counts.get(l.category ?? "other") ?? 0) + 1);
    const pill = (label: string, value: string | undefined, n?: number): HTMLButtonElement => {
      const button = element("button", "card-pill", label);
      button.type = "button";
      if (n !== undefined) button.append(" ", element("small", undefined, count(n)));
      button.setAttribute("aria-pressed", value === category ? "true" : "false");
      button.addEventListener("click", () => {
        category = value;
        shown = PAGE;
        for (const b of pills.querySelectorAll("button")) b.setAttribute("aria-pressed", b === button ? "true" : "false");
        drawBrowse();
      });
      return button;
    };
    pills.replaceChildren(
      pill(words.allCategories, undefined),
      ...[...counts.entries()].sort((a, b) => b[1] - a[1]).map(([c, n]) => pill(c, c, n)),
    );
  };

  const loadBrowse = (): void => {
    more.hidden = true;
    browseResults.replaceChildren(element("p", "card-search-status", words.searching));
    catalog.load().then(
      (all) => {
        records = filterRecords(all);
        drawPills();
        drawBrowse();
      },
      (error: unknown) => {
        browseResults.replaceChildren(failure(words, words.browseFailed, reasonOf(error), loadBrowse));
      },
    );
  };
  sort.addEventListener("change", () => {
    shown = PAGE;
    drawBrowse();
  });
  more.addEventListener("click", () => {
    shown += PAGE;
    drawBrowse();
  });

  // --- an address typed directly --------------------------------------------------------
  const directId = newId("card-direct");
  const directLabel = element("label", "card-label", words.directLabel);
  directLabel.htmlFor = directId;
  const directRow = element("div", "card-inline");
  const direct = element("input", "card-line");
  direct.type = "text";
  direct.id = directId;
  direct.autocomplete = "off";
  direct.spellcheck = false;
  direct.placeholder = words.directPlaceholder;
  const lookUp = element("button", "button", words.directButton);
  lookUp.type = "button";
  directRow.append(direct, lookUp);
  const directResult = element("div", "card-search-results");
  const lookUpNow = (): void => {
    const nsid = direct.value.trim();
    if (nsid === "") return;
    const loaded = catalog.cached();
    const list = resultList();
    const row = resultRow(listedFrom(loaded ? findByNsid(loaded, nsid) : undefined, nsid), true);
    list.append(row);
    directResult.replaceChildren(list);
    const input = row.querySelector("input")!;
    input.checked = true;
    input.dispatchEvent(new Event("change"));
  };
  lookUp.addEventListener("click", lookUpNow);
  direct.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    lookUpNow();
  });

  holder.append(tablist, searchPanel, browsePanel, directLabel, directRow, directResult, fetchStatus);
  select(0);
  showSearch({ query: "", garden: [], catalogOnly: [], failed: false });
  // The catalog is the search's second source: start fetching it now. Its failure shows
  // only on the Browse tab, which fetches again.
  catalog.load().catch(() => undefined);

  return {
    element: holder,
    required: true,
    value: () => (chosen === undefined ? undefined : { [control.key]: chosen as unknown as CardValue }),
  };
};
