/**
 * T6's "Something already out on the network": the two cards of scenario C of
 * `mockups/ui-09-question-cards.html` (`builder/ui-spec.md` § 1 item 15, the search with
 * preview, in appspec-design), beside Data and wide. First the search (two tabs, suggestions
 * as the person types, browse popular by category and sort, an address typed directly),
 * whose results the UI fetches; then the chosen type's fields and its name in this app, with
 * "Adopt this type". The answer is `{choice:"already-on-network", name, nsid}`.
 *
 * The proposed name (`notes/wizard-flow.md`, T6, "Proposed name") is the engine's
 * `resolveNameCollision`: the last segment of the address, or, when a data type already has
 * that name, the second-to-last segment and the last as words.
 */

import { resolveNameCollision } from "../engine/name-collision";
import type { Card, CardAnswer, RunStep } from "./cards";
import type { FoundField, FoundType, SearchWords } from "./search-cards";
import type { Field } from "../types/appspec";
import type { PublishedDefinition, WorkingAppSpec } from "./support";

const SEARCH_WORDS: SearchWords = {
  searchTab: "Search",
  browseTab: "Browse popular",
  queryLabel: "Search by name or address",
  searching: "Searching…",
  noResults: "Nothing published matches that.",
  stats: "{users} users (7d) · {events} events",
  resultsLabel: "Published types",
  categoriesLabel: "Category",
  allCategories: "all",
  sortLabel: "sort by",
  sorts: { users: "most users", events: "most events", name: "name" },
  more: "Show more ({n} remaining)",
  directLabel: "Or type its address directly",
  directPlaceholder: "app.bsky.actor.profile",
  directButton: "Look up",
  fetching: "Getting its fields…",
  notRecord: "That address is not a kind of saved record, so it can’t be adopted.",
  searchFailed: {
    heading: "Couldn’t reach the lexicon index",
    sentence: "Your search is kept. Retry asks again; the address box below still works if you know the type’s address.",
  },
  browseFailed: {
    heading: "Couldn’t reach the statistics service",
    sentence: "Retry asks again; the Search tab still works.",
  },
  fetchFailed: {
    heading: "Couldn’t get this type’s fields",
    sentence: "Retry asks again, or pick another result.",
  },
  retry: "Retry",
};

function searchCard(title: string): Card {
  return {
    step: "find-published",
    title,
    counter: "Find it · 2 of 3",
    prompt: "Find the published type.",
    explanation:
      "Search by name or by its address on the network, or browse what people are using most. Pick a result to see its fields before adopting it.",
    controls: [{ kind: "search", key: "found", source: "published-types", words: SEARCH_WORDS }],
    button: "Next",
    place: { beside: "data" },
    wide: true,
  };
}

/** A field's kind in plain words, as the preview lists it. */
function kindWords(f: FoundField): string {
  switch (f.type) {
    case undefined:
      return `not usable here (${f.lexiconType ?? "unknown"})`;
    case "blob": {
      const accept = f.accept ?? [];
      if (accept.length > 0 && accept.every((a) => a.startsWith("image/"))) return "picture";
      if (accept.length > 0 && accept.every((a) => a.startsWith("video/"))) return "video";
      return "file";
    }
    case "enum":
      return "one of a few values";
    case "object-list":
      return "a list of entries";
    default:
      return f.type;
  }
}

/** A number as the cards write it: 3,180,000. */
function count(n: number): string {
  return n.toLocaleString("en-US");
}

/** The description after the address in the preview's question: its first letter lowered, ending in a stop. */
function described(found: FoundType): string {
  const d = (found.description ?? "").trim();
  if (d === "") return `${found.nsid}.`;
  const lowered = /^[A-Z](?![A-Z])/.test(d) ? d[0]!.toLowerCase() + d.slice(1) : d;
  return `${found.nsid} — ${lowered}${/[.!?]$/.test(lowered) ? "" : "."}`;
}

function article(name: string): string {
  return /^[aeiou]/i.test(name) ? "an" : "a";
}

/** The name this app proposes for an adopted type. */
export function proposedName(doc: WorkingAppSpec, nsid: string): string {
  const last = nsid.split(".").pop() ?? nsid;
  return resolveNameCollision(last, nsid, "", doc.dataTypes ?? []).candidateName;
}

function previewCard(doc: WorkingAppSpec, title: string, found: FoundType): Card {
  const name = proposedName(doc, found.nsid);
  const line = [
    ...(found.usersWeek !== undefined && found.events !== undefined
      ? [`${count(found.usersWeek)} users (7d) · ${count(found.events)} events`]
      : []),
    found.cardinality === "singleton" ? "one record per person" : "many records per person",
  ].join(" · ");
  return {
    step: "adopt-published",
    title,
    counter: "Adopt it · 3 of 3",
    prompt: described(found),
    explanation: `Its fields are set by the published definition, so you will not author any. When you place a component that shows ${article(name)} ${name} you pick which of these it uses.`,
    controls: [
      {
        kind: "table",
        label: "Its fields",
        heading: { text: found.nsid, ...(found.category !== undefined ? { tag: found.category } : {}), line },
        columns: ["field", "type", ""],
        rows: found.fields.map((f) => [f.name, kindWords(f), f.required ? "required" : "optional"]),
      },
      { kind: "line", key: "name", label: "Its name in this app", required: true, prefill: name },
    ],
    button: "Adopt this type",
    place: { beside: "data" },
    wide: true,
  };
}

export type AdoptAnswer = { choice: "already-on-network"; name: string; nsid: string; published: PublishedDefinition };

/** The published fields a wizard field kind holds whole: what a component can pick at T12. */
function usableFields(found: FoundType): Field[] {
  return found.fields.flatMap((f): Field[] => {
    switch (f.type) {
      case "text":
      case "number":
      case "yes-no":
      case "date":
        return [{ name: f.name, type: f.type, required: f.required }];
      case "blob":
        return [{ name: f.name, type: "blob", required: f.required, ...(f.accept !== undefined ? { accept: f.accept } : {}) }];
      default:
        return [];
    }
  });
}

/** The run's steps after "Something already out on the network": `sofar` starts at the search card's answer. */
export function adoptRun(doc: WorkingAppSpec, title: string, sofar: readonly CardAnswer[]): RunStep<AdoptAnswer> {
  const found = sofar[0]?.found as unknown as FoundType | undefined;
  if (found === undefined) return { card: searchCard(title) };
  const name = sofar[1]?.name;
  if (typeof name !== "string") return { card: previewCard(doc, title, found) };
  return {
    done: {
      choice: "already-on-network",
      name: name.trim(),
      nsid: found.nsid,
      published: { cardinality: found.cardinality, fields: usableFields(found) },
    },
  };
}
