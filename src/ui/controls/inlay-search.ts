/**
 * The Inlay list (`InlaySearchControl`; `builder/ui-spec.md` § 1 item 15 and § 2 item 4): one
 * list filtered as the person types, the components whose declared "accepts" names the data
 * type's published name first, the rest behind a "show incompatible" toggle, which starts on
 * when the type has no published name. The run gives every word; this module calls the lookup
 * (`../lookups/inlay-components.ts`), since the engine never calls the network (ui-spec § 3
 * item 6), and gives the chosen component, its definition read, as a `FoundInlayComponent`.
 * A failure shows in the card with Retry (§ 1 item 13).
 */

import type { CardValue, FoundInlayComponent, InlaySearchControl, InlaySearchWords } from "../../templates";
import { orderByCompatibility } from "../lookups/inlay-compatibility";
import { InlayComponents, KNOWN_INLAY_AUTHORS, type InlayComponentEntry, type InlayDiscoveryResult } from "../lookups/inlay-components";
import { inlayDefinitionOf } from "../lookups/inlay-slots";
import { element, newId } from "./dom";
import type { Draw } from "./types";

/** The lookup, one for the page, so the components are fetched once; Retry makes a new one. */
let lookup = new InlayComponents();

function fill(template: string, values: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (all, key: string) => values[key] ?? all);
}

/** The component's name: the last part of the name it implements. */
function nameOf(entry: InlayComponentEntry): string {
  return entry.nsid.split(".").pop() ?? entry.nsid;
}

function slotWords(words: InlaySearchWords, n: number): string {
  return n === 0 ? words.slots.none : n === 1 ? words.slots.one : fill(words.slots.many, { n: String(n) });
}

function foundFrom(entry: InlayComponentEntry, compatible: boolean): FoundInlayComponent {
  return {
    uri: entry.uri,
    nsid: entry.nsid,
    author: entry.author.handle,
    ...(entry.description !== undefined ? { description: entry.description } : {}),
    compatible,
    definition: inlayDefinitionOf(entry.raw),
  };
}

export const drawInlaySearch: Draw<InlaySearchControl> = (control, { initial, changed }) => {
  const words = control.words;
  const holder = element("div", "card-search card-inlay");
  const radioName = newId("card-component");

  let chosen: FoundInlayComponent | undefined;
  const given = initial?.[control.key];
  if (given !== undefined && given !== null && typeof given === "object" && !Array.isArray(given)) {
    chosen = given as unknown as FoundInlayComponent;
  }

  const filter = element("input", "card-filter");
  filter.type = "search";
  filter.placeholder = words.filterLabel;
  filter.setAttribute("aria-label", words.filterLabel);
  filter.autocomplete = "off";
  filter.spellcheck = false;

  const toggleRow = element("label", "card-toggle");
  const toggle = element("input");
  toggle.type = "checkbox";
  toggle.checked = control.publishedNsid === null;
  toggleRow.append(toggle, element("span", undefined, words.showIncompatible));

  const results = element("div", "card-search-results");
  results.setAttribute("aria-live", "polite");
  holder.append(filter, toggleRow, results);

  let listed: InlayDiscoveryResult | undefined;

  const row = (entry: InlayComponentEntry, compatible: boolean): HTMLElement => {
    const label = element("label", "option card-result");
    const input = element("input");
    input.type = "radio";
    input.name = radioName;
    input.checked = chosen?.uri === entry.uri;
    const found = foundFrom(entry, compatible);
    const top = element("span", "card-result-name", nameOf(entry));
    top.append(element("span", "card-result-tag", entry.nsid));
    label.append(input, top);
    label.append(
      element("span", "card-result-stats", `${fill(words.by, { author: entry.author.handle })} · ${slotWords(words, found.definition.slots.length)}`),
    );
    if (entry.description !== undefined) label.append(element("span", "card-result-description", entry.description));
    input.addEventListener("change", () => {
      if (!input.checked) return;
      chosen = found;
      changed();
    });
    return label;
  };

  const matches = (entry: InlayComponentEntry, typed: string): boolean =>
    typed === "" || `${entry.nsid} ${entry.author.handle} ${entry.description ?? ""}`.toLowerCase().includes(typed);

  const section = (header: string | undefined, entries: InlayComponentEntry[], compatible: boolean): HTMLElement => {
    const list = element("fieldset", "card-options card-results");
    if (header !== undefined) {
      const legend = element("legend", "card-header", header);
      list.append(legend);
    } else {
      list.setAttribute("aria-label", words.resultsLabel);
    }
    for (const entry of entries) list.append(row(entry, compatible));
    return list;
  };

  const draw = (): void => {
    if (listed === undefined) return;
    const typed = filter.value.trim().toLowerCase();
    const order = orderByCompatibility(listed.components, control.publishedNsid);
    const compatible = order.compatible.filter((e) => matches(e, typed));
    const others = order.incompatible.filter((e) => matches(e, typed));
    const parts: HTMLElement[] = [];
    const nsid = control.publishedNsid ?? "";
    if (control.publishedNsid !== null) {
      parts.push(
        compatible.length > 0
          ? section(fill(words.compatibleHeader, { nsid }), compatible, true)
          : element("p", "card-search-status", fill(words.noCompatible, { nsid })),
      );
    }
    if (toggle.checked) {
      if (others.length > 0) parts.push(section(control.publishedNsid !== null ? words.incompatibleHeader : undefined, others, false));
      else if (control.publishedNsid === null) parts.push(element("p", "card-search-status", words.noResults));
    }
    if (listed.failures.length > 0) {
      parts.push(element("p", "card-search-status", fill(words.someFailed, { authors: listed.failures.map((f) => f.author.handle).join(", ") })));
    }
    results.replaceChildren(...parts);
  };

  const failure = (reason: string): HTMLElement => {
    const block = element("div", "card-failure");
    block.setAttribute("role", "alert");
    block.append(element("p", "card-failure-heading", words.failed.heading), element("p", "card-failure-sentence", words.failed.sentence));
    block.append(element("p", "card-failure-reason", reason));
    const buttons = element("div", "card-failure-row");
    const retry = element("button", "button", words.retry);
    retry.type = "button";
    retry.addEventListener("click", () => {
      lookup = new InlayComponents();
      load();
    });
    buttons.append(retry);
    block.append(buttons);
    return block;
  };

  const load = (): void => {
    results.replaceChildren(element("p", "card-search-status", words.loading));
    void lookup.list().then((result) => {
      if (result.components.length === 0 && result.failures.length > 0) {
        results.replaceChildren(failure(result.failures.map((f) => `${f.author.handle}: ${f.error}`).join("; ")));
        return;
      }
      // The authors' lists come back in whichever order their servers answer; list them in
      // the known authors' order, each author's in the order of their server's list.
      const rank = (e: InlayComponentEntry): number => KNOWN_INLAY_AUTHORS.findIndex((a) => a.did === e.author.did);
      listed = { ...result, components: [...result.components].sort((a, b) => rank(a) - rank(b)) };
      draw();
    });
  };

  filter.addEventListener("input", draw);
  filter.addEventListener("keydown", (event) => {
    // Enter does not send the card from the filter.
    if (event.key === "Enter") event.preventDefault();
  });
  toggle.addEventListener("change", draw);
  load();

  return {
    element: holder,
    required: true,
    value: () => (chosen === undefined ? undefined : { [control.key]: chosen as unknown as CardValue }),
  };
};
