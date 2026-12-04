/**
 * Task 17's finish line. The engine holds one check of the whole working document, with
 * every numbered rule of `schema/v0.md` § Validity, "The working document" (111 rules, in
 * appspec-design), and `Engine.answer` runs it after the template has written.
 *
 * Only the conditions that stay true of the tree are tested here. The conditions about the
 * task branch's own changes ("none edited") and the counts of tests are the reviewer's.
 *
 * Two things the task leaves open are fixed here, and the work follows them: the validator
 * lives in `src/engine/validate.ts`, and its one function is `validate(doc)`, which takes a
 * working document and returns the list of `Problem` records, empty when the document
 * passes. The module is loaded by path at run time so that the type check stays clean before
 * the file exists.
 *
 * How a rule's test reads. One document, `BASE` below, holds every construct the rules speak
 * of and breaks none of them. Each case copies it, breaks one rule in one place, and expects
 * a record about the document whose path reaches that place. "Reaches" is read as the schema
 * words it ("the keys and positions from the top of the document to the item or slot"): the
 * record's path may stop at the item that holds the slot, run on to the slot, or run past it
 * into the slot's value, and it may not point anywhere else.
 */

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { DriverSession } from "../driver/driver";
import type { WorkingAppSpec } from "../templates";
import { stripAnnotations } from "./replay";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../..");

type Path = (string | number)[];

/** A record, read loosely so this file compiles before the work exists. */
interface Rec {
  where?: unknown;
  path?: unknown;
  sentence?: unknown;
}

/** The validator's module, loaded by path (see the note at the top of the file). */
async function validator(): Promise<(doc: unknown) => Rec[]> {
  const file = resolve(here, "validate.ts");
  expect(existsSync(file), "src/engine/validate.ts exists").toBe(true);
  const mod = (await import(/* @vite-ignore */ pathToFileURL(file).href)) as Record<string, unknown>;
  expect(typeof mod.validate, "validate.ts exports validate").toBe("function");
  return (doc) => {
    const out = (mod.validate as (d: unknown) => unknown)(doc);
    expect(Array.isArray(out), "validate returns a list").toBe(true);
    return out as Rec[];
  };
}

// ---------------------------------------------------------------------------
// The document every case starts from: it breaks no rule
// ---------------------------------------------------------------------------

const BASE: WorkingAppSpec = {
  appspec: "0",
  app: { name: "Trip Planner", description: "Plan trips and see where friends have been." },
  archetype: "mixed",
  answers: [{ id: "a1", text: "I want to plan my trips and see where my friends have been" }],
  requirements: [
    { id: "r-welcome", type: "show", answerIds: ["a1"], description: "a welcome on the about page" },
    { id: "r-map", type: "show", answerIds: ["a1"], description: "a map of the trip" },
    { id: "r-pick", type: "do-ui", answerIds: ["a1"], description: "pick which kind of trip the stops are for" },
    { id: "r-search", type: "do-ui", answerIds: ["a1"], description: "search my trips" },
    { id: "r-tabs", type: "do-ui", answerIds: ["a1"], description: "switch between tabs" },
    { id: "r-write-trip", type: "do-data", answerIds: ["a1"], description: "add a trip", dataTypeIds: ["dt-trip"] },
    { id: "r-check-trip", type: "do-data", answerIds: ["a1"], description: "tick off a trip I took", dataTypeIds: ["dt-trip"] },
    { id: "r-settings", type: "do-data", answerIds: ["a1"], description: "set my defaults", dataTypeIds: ["dt-settings"] },
    { id: "r-shared", type: "do-data", answerIds: ["a1"], description: "keep a packing list with my family", dataTypeIds: ["dt-shared"] },
    { id: "r-read-trips", type: "read", answerIds: ["a1"], description: "see my trips", dataTypeIds: ["dt-trip"] },
    { id: "r-calendar", type: "read", answerIds: ["a1"], description: "see my trips and imported trips together", dataTypeIds: ["dt-trip", "dt-import"] },
    { id: "r-read-stops", type: "read", answerIds: ["a1"], description: "see everyone's stops on my trips", readIds: ["read-stops"] },
    { id: "r-feed", type: "read", answerIds: ["a1"], description: "see new trips and stops as one list", readIds: ["read-feed"] },
    { id: "r-posts", type: "read", answerIds: ["a1"], description: "see my timeline", readIds: ["read-timeline"] },
    { id: "r-recs", type: "read", answerIds: ["a1"], description: "see suggested trips", readIds: ["read-recs"] },
  ],
  dataTypes: [
    {
      id: "dt-trip",
      name: "Trip",
      cardinality: "collection",
      source: "new",
      fields: [
        { name: "title", type: "text", required: true },
        { name: "members", type: "text", required: false },
        { name: "kind", type: "enum", required: true, values: ["work", "fun"] },
        { name: "status", type: "enum", required: true, values: ["planned", "taken", "dropped"], tombstoneValue: "dropped" },
        { name: "done", type: "yes-no", required: false },
        { name: "starts", type: "date", required: false },
        { name: "budget", type: "number", required: false },
        { name: "photo", type: "blob", required: false, accept: ["image/*"], maxSize: 1000000 },
        { name: "guide", type: "external-id", required: false, authorities: ["isbn"] },
        {
          name: "legs",
          type: "object-list",
          required: false,
          fields: [
            { name: "place", type: "text", required: true },
            { name: "nights", type: "number", required: false },
            { name: "mode", type: "enum", required: false, values: ["train", "car"] },
          ],
        },
      ],
    },
    {
      id: "dt-stop",
      name: "Trip stop",
      cardinality: "collection",
      source: "new",
      fields: [
        { name: "trip", type: "reference", required: true, refTarget: "dt-trip" },
        { name: "title", type: "text", required: true },
        { name: "related", type: "list-of-reference", required: false, refTarget: "dt-stop" },
        { name: "mergedInto", type: "reference", required: false, refTarget: "dt-stop" },
      ],
    },
    {
      id: "dt-like",
      name: "Like",
      cardinality: "collection",
      source: "new",
      fields: [
        { name: "createdAt", type: "created", required: true },
        { name: "stop", type: "reference", required: true, refTarget: "dt-stop" },
      ],
    },
    {
      id: "dt-settings",
      name: "Settings",
      cardinality: "singleton",
      source: "new",
      fields: [
        { name: "defaultKind", type: "enum", required: false, values: ["work", "fun"] },
        { name: "favoriteTrip", type: "reference", required: false, refTarget: "dt-trip" },
      ],
    },
    {
      id: "dt-shared",
      name: "Packing item",
      cardinality: "collection",
      source: "new",
      mergeIdentity: "system-id",
      fields: [
        { name: "id", type: "id", required: true },
        { name: "name", type: "text", required: true },
      ],
    },
    {
      id: "dt-import",
      name: "Imported trip",
      cardinality: "collection",
      source: "new",
      origin: {
        kind: "seeded",
        source: { name: "Travel feed", ref: "https://example.com/feed" },
        derivesFrom: ["dt-trip"],
        provenance: "per-record",
        refresh: "recurring",
        onConflict: "keep-user-edit",
      },
      fields: [
        { name: "title", type: "text", required: true },
        { name: "importedFrom", type: "provenance", required: false },
        { name: "userEdited", type: "yes-no", required: false },
      ],
    },
    {
      id: "dt-proposal",
      name: "Proposed update",
      cardinality: "collection",
      source: "new",
      fields: [
        { name: "target", type: "reference", required: true, refTarget: "dt-import" },
        { name: "incoming", type: "record-snapshot", required: true, snapshotOf: "dt-import" },
      ],
    },
    {
      id: "dt-post",
      name: "Post",
      cardinality: "collection",
      source: "existing-lexicon",
      lexicon: { nsid: "app.bsky.feed.post" },
      fields: [{ name: "text", type: "text", required: true }],
    },
  ],
  reads: [
    {
      id: "read-stops",
      name: "getStopsForTrip",
      returns: { dataTypeId: "dt-stop", list: true },
      inputs: [
        { name: "trip", type: { dataTypeId: "dt-trip" }, startsFrom: { dataTypeId: "dt-settings", field: "favoriteTrip" } },
        {
          name: "kind",
          type: { field: { dataTypeId: "dt-trip", field: "kind" } },
          startsFrom: { dataTypeId: "dt-settings", field: "defaultKind" },
        },
        { name: "size", type: { enum: ["sm", "md"] }, startsFrom: { constant: "sm" } },
      ],
      rowFacet: { dataTypeId: "dt-like", count: true },
      orderBy: { field: "title", direction: "asc" },
      from: "network",
      answeredBy: { contract: "declared" },
      scope: { by: { field: "trip" }, in: { dataTypeId: "dt-trip" } },
    },
    {
      id: "read-linked",
      name: "getLinkedStops",
      returns: { dataTypeId: "dt-stop", list: true },
      inputs: [{ name: "stop", type: { dataTypeId: "dt-stop" } }],
      from: "network",
      answeredBy: { contract: "declared" },
      inputFollows: { input: "stop", field: "related", transitive: true, reciprocal: "mergedInto", dedupeBy: "author" },
    },
    {
      id: "read-feed",
      name: "getTripFeed",
      returns: { dataTypeIds: ["dt-trip", "dt-stop"], list: true },
      from: "network",
      answeredBy: { contract: "declared", servedBy: "did:web:feeds.example.com" },
    },
    {
      id: "read-timeline",
      returns: { dataTypeId: "dt-post", list: true },
      from: "network",
      answeredBy: { contract: "external", servedBy: "did:web:api.bsky.app", method: "app.bsky.feed.getTimeline" },
    },
    { id: "read-shared", returns: { dataTypeId: "dt-shared", list: true }, from: { set: "configured" } },
    {
      id: "read-family",
      returns: { dataTypeId: "dt-shared", list: true },
      from: { set: ["did:plc:ewvi7nxzyoun6zhxrhs64oiz", "did:web:family.example.com"] },
    },
    {
      id: "read-members",
      returns: { dataTypeId: "dt-stop", list: true },
      inputs: [{ name: "trip", type: { dataTypeId: "dt-trip" } }],
      from: { set: { of: "input", input: "trip", field: "members" } },
    },
    {
      id: "read-recs",
      name: "getRecommendations",
      returns: { dataTypeId: "dt-trip", list: true },
      answeredBy: { contract: "declared" },
      derived: true,
      derivesFrom: [
        { dataTypeId: "dt-trip", from: "self" },
        { dataTypeId: "dt-stop", from: "network" },
      ],
    },
  ],
  methods: [{ kind: "procedure", id: "m-archive", name: "archiveTrip", input: { dataTypeId: "dt-trip" }, output: "success" }],
  components: [
    {
      id: "c-welcome",
      name: "Welcome",
      bindings: { requirementIds: ["r-welcome"] },
      contentNodes: [
        { type: "heading", text: "Welcome" },
        { type: "image", src: "welcome.png", alt: "A suitcase" },
        { type: "external-media", src: "https://example.com/intro.mp4", mediaKind: "video", title: "Intro" },
      ],
      origin: "first-party",
    },
    {
      id: "c-open",
      name: "Trip map",
      bindings: { requirementIds: ["r-map"] },
      componentType: "open",
      openDescription: "A map with a pin for each stop of the trip.",
      acceptedAsTerminal: true,
    },
    {
      id: "c-kind-picker",
      name: "Kind picker",
      bindings: { requirementIds: ["r-pick"] },
      parameterizes: { target: "c-stops", input: "kind" },
      inputs: [
        {
          name: "kind",
          type: { field: { dataTypeId: "dt-trip", field: "kind" } },
          startsFrom: { dataTypeId: "dt-settings", field: "defaultKind" },
        },
      ],
      componentType: "form",
      origin: "first-party",
    },
    {
      id: "c-stops",
      name: "Stops list",
      bindings: { requirementIds: ["r-read-stops"], readIds: ["read-stops"] },
      inputs: [{ name: "density", type: { enum: ["compact", "roomy"] }, startsFrom: { constant: "compact" } }],
      componentType: "list",
      origin: "first-party",
    },
    {
      id: "c-search",
      name: "Trip search",
      bindings: { requirementIds: ["r-search"] },
      parameterizes: "c-trips",
      componentType: "form",
      origin: "first-party",
    },
    {
      id: "c-trips",
      name: "Trips list",
      bindings: { requirementIds: ["r-read-trips"], dataTypeIds: ["dt-trip"] },
      parameterizes: "v-detail",
      componentType: "list",
      origin: "first-party",
    },
    {
      id: "c-trip-form",
      name: "Add a trip",
      bindings: { requirementIds: ["r-write-trip"], dataTypeIds: ["dt-trip"] },
      componentType: "form",
      origin: "first-party",
    },
    {
      id: "c-checklist",
      name: "Trips taken",
      bindings: { requirementIds: ["r-check-trip"], dataTypeIds: ["dt-trip"] },
      componentType: "checklist",
      componentConfig: { labelField: "title", checkedField: "status", checkedValue: "taken", uncheckedValue: "planned" },
      origin: "first-party",
    },
    {
      id: "c-group",
      name: "Trip tools",
      bindings: { slots: { children: { componentIds: ["c-trip-form", "c-checklist"] } } },
      componentType: "group",
      origin: "first-party",
    },
    {
      id: "c-union",
      name: "Calendar",
      bindings: {
        requirementIds: ["r-calendar"],
        dataTypeIds: ["dt-trip", "dt-import"],
        union: { memberTypeIds: ["dt-trip", "dt-import"], renderBy: "title" },
      },
      componentType: "list",
      origin: "first-party",
    },
    {
      id: "c-feed",
      name: "Trip feed",
      bindings: { requirementIds: ["r-feed"], readIds: ["read-feed"] },
      componentType: "list",
      origin: "first-party",
    },
    {
      id: "c-posts",
      name: "Timeline",
      bindings: { requirementIds: ["r-posts"], readIds: ["read-timeline"] },
      componentType: "list",
      origin: "first-party",
    },
    {
      id: "c-recs",
      name: "Suggested trips",
      bindings: { requirementIds: ["r-recs"], readIds: ["read-recs"] },
      componentType: "card",
      origin: "first-party",
    },
    {
      id: "c-tabs",
      name: "Tabbed section",
      bindings: {
        requirementIds: ["r-tabs"],
        slots: { tabLabel: { value: "Ideas" }, tabPanel: { componentIds: ["c-recs"] } },
      },
      inlayComponentRef: "at://did:plc:ewvi7nxzyoun6zhxrhs64oiz/community.appspec.inlay/tabs",
      origin: "inlay",
    },
    {
      id: "c-settings-form",
      name: "Settings form",
      bindings: { requirementIds: ["r-settings"], dataTypeIds: ["dt-settings"] },
      componentType: "form",
      origin: "first-party",
    },
    {
      id: "c-menu",
      name: "Main menu",
      bindings: {
        viewIds: ["v-home", "v-about", "v-settings"],
        nav: {
          navControlType: "menu",
          landingViewId: "v-home",
          items: [{ viewId: "v-home" }, { viewId: "v-about", label: "About" }, { viewId: "v-settings" }],
          menuVisibleOn: ["v-home", "v-about"],
        },
      },
      componentType: "menu",
      origin: "first-party",
    },
    {
      id: "c-pager",
      name: "Pager",
      bindings: {
        viewIds: ["v-home", "v-detail"],
        nav: { navControlType: "forward-back", pageOrder: ["v-home", "v-detail"], prevLabel: "Back", nextLabel: "Next" },
      },
      componentType: "forward-back",
      origin: "first-party",
    },
    {
      id: "c-links",
      name: "Footer links",
      bindings: {
        viewIds: ["v-about", "v-home"],
        nav: { navControlType: "direct", links: [{ fromViewId: "v-about", toViewId: "v-home", label: "Home" }] },
      },
      componentType: "direct",
      origin: "first-party",
    },
  ],
  views: [
    {
      id: "v-home",
      name: "Home",
      componentIds: ["c-menu", "c-pager", "c-search", "c-trips", "c-kind-picker", "c-stops", "c-group", "c-union"],
    },
    {
      id: "v-detail",
      name: "Trip detail",
      componentIds: ["c-open", "c-feed"],
      inputs: [{ name: "trip", type: { dataTypeId: "dt-trip" } }],
    },
    { id: "v-about", name: "About", componentIds: ["c-welcome", "c-links", "c-tabs", "c-posts"] },
    { id: "v-settings", name: "Settings", componentIds: ["c-settings-form"] },
  ],
};

// ---------------------------------------------------------------------------
// Tools for breaking the document
// ---------------------------------------------------------------------------

type Doc = any;

function base(): Doc {
  return JSON.parse(JSON.stringify(BASE)) as Doc;
}

function get(d: Doc, path: Path): any {
  let at = d;
  for (const key of path) at = at[key];
  return at;
}

function set(d: Doc, path: Path, value: unknown): Path {
  get(d, path.slice(0, -1))[path[path.length - 1] as string] = value;
  return path;
}

/** Removes the key; the path returned is where the slot would be. */
function del(d: Doc, path: Path): Path {
  delete get(d, path.slice(0, -1))[path[path.length - 1] as string];
  return path;
}

/** Adds an entry to the list at `path`, making the list when it is absent; returns the entry's path. */
function push(d: Doc, path: Path, value: unknown): Path {
  const holder = get(d, path.slice(0, -1));
  const key = path[path.length - 1] as string;
  if (holder[key] === undefined) holder[key] = [];
  holder[key].push(value);
  return [...path, holder[key].length - 1];
}

function node(d: Doc, list: string, id: string): Path {
  const i = (d[list] as { id?: string }[]).findIndex((n) => n.id === id);
  if (i === -1) throw new Error(`the test's own document has no ${list} entry ${id}`);
  return [list, i];
}
const req = (d: Doc, id: string): Path => node(d, "requirements", id);
const dt = (d: Doc, id: string): Path => node(d, "dataTypes", id);
const rd = (d: Doc, id: string): Path => node(d, "reads", id);
const cmp = (d: Doc, id: string): Path => node(d, "components", id);
const vw = (d: Doc, id: string): Path => node(d, "views", id);

/** The path of a named entry of the list at `listPath` (a field, an input). */
function named(d: Doc, listPath: Path, name: string): Path {
  const i = (get(d, listPath) as { name?: string }[]).findIndex((n) => n.name === name);
  if (i === -1) throw new Error(`the test's own document has no entry named ${name} at ${listPath.join(".")}`);
  return [...listPath, i];
}
const fld = (d: Doc, typeId: string, name: string): Path => named(d, [...dt(d, typeId), "fields"], name);

// Fresh items, each tied to nothing else in the document.
const freshType = (d: Doc, extra: object = {}): Path =>
  push(d, ["dataTypes"], { id: "dt-x", name: "Extra", source: "new", fields: [], ...extra });
const freshField = (d: Doc, extra: object, typeId = "dt-like"): Path =>
  push(d, [...dt(d, typeId), "fields"], { name: "extra", type: "text", required: false, ...extra });
const freshRequirement = (d: Doc, extra: object = {}): Path =>
  push(d, ["requirements"], { id: "r-x", type: "show", answerIds: ["a1"], description: "one more thing", ...extra });
const freshRead = (d: Doc, extra: object = {}): Path => push(d, ["reads"], { id: "read-x", ...extra });
const freshComponent = (d: Doc, extra: object = {}): Path =>
  push(d, ["components"], { id: "c-x", name: "Extra part", bindings: {}, ...extra });
const freshView = (d: Doc, extra: object = {}): Path =>
  push(d, ["views"], { id: "v-x", name: "Extra page", componentIds: [], ...extra });
/** One more input on read `read-shared`, which has none of its own. */
const freshInput = (d: Doc, input: object): Path => push(d, [...rd(d, "read-shared"), "inputs"], { name: "extra", ...input });

const ORIGIN = { kind: "seeded", source: { name: "A feed" } };

// ---------------------------------------------------------------------------
// One case per way of breaking a rule
// ---------------------------------------------------------------------------

interface Case {
  rule: number;
  what: string;
  /** Breaks the document; returns the offending place, or several where more than one is a fair place to point. */
  break: (d: Doc) => Path | Path[];
  /** How short a record's path may be; by default the item that holds the place. */
  from?: number;
}

const cases: Case[] = [];
const c = (rule: number, what: string, brk: Case["break"], from?: number): void => {
  cases.push({ rule, what, break: brk, ...(from !== undefined ? { from } : {}) });
};

// --- Required fields -------------------------------------------------------

for (const key of ["appspec", "answers", "requirements", "components", "views"]) {
  c(1, `the document has no ${key}`, (d) => del(d, [key]), 0);
}
c(2, "app has no name", (d) => del(d, ["app", "name"]));
for (const key of ["id", "text"]) {
  c(3, `an answer has no ${key}`, (d) => del(d, [...push(d, ["answers"], { id: "a-x", text: "one more" }), key]));
}
for (const key of ["id", "type", "answerIds", "description"]) {
  c(4, `a requirement has no ${key}`, (d) => del(d, [...freshRequirement(d), key]));
}
for (const key of ["id", "name", "source", "fields"]) {
  c(5, `a data type has no ${key}`, (d) => del(d, [...freshType(d), key]));
}
for (const key of ["name", "type", "required"]) {
  c(6, `a field has no ${key}`, (d) => del(d, [...freshField(d, {}), key]));
  c(6, `a field inside an object-list field has no ${key}`, (d) =>
    del(d, [...push(d, [...fld(d, "dt-trip", "legs"), "fields"], { name: "extra", type: "text", required: false }), key]),
  );
}
c(7, "an origin has no kind", (d) => del(d, [...dt(d, "dt-import"), "origin", "kind"]));
c(7, "an origin has no source", (d) => del(d, [...dt(d, "dt-import"), "origin", "source"]));
c(7, "an origin's source has no name", (d) => del(d, [...dt(d, "dt-import"), "origin", "source", "name"]));
c(8, "a read has no id", (d) => del(d, [...freshRead(d), "id"]));
c(9, "a returns has no list", (d) => del(d, [...rd(d, "read-shared"), "returns", "list"]));
c(9, "a returns has neither dataTypeId nor dataTypeIds", (d) => {
  del(d, [...rd(d, "read-shared"), "returns", "dataTypeId"]);
  return [...rd(d, "read-shared"), "returns"];
});
c(10, "a read's input has no name", (d) => del(d, [...freshInput(d, { type: { enum: ["a", "b"] } }), "name"]));
c(10, "a read's input has no type", (d) => [...freshInput(d, {}), "type"]);
c(10, "an input type of the field form has no field", (d) => [
  ...freshInput(d, { type: { field: { dataTypeId: "dt-trip" } } }),
  "type",
  "field",
  "field",
]);
c(10, "an input type of the field form has no dataTypeId", (d) => [
  ...freshInput(d, { type: { field: { field: "kind" } } }),
  "type",
  "field",
  "dataTypeId",
]);
c(10, "a startsFrom has a dataTypeId and no field", (d) => [
  ...freshInput(d, { type: { field: { dataTypeId: "dt-trip", field: "kind" } }, startsFrom: { dataTypeId: "dt-settings" } }),
  "startsFrom",
]);
c(10, "a startsFrom is empty", (d) => [...freshInput(d, { type: { enum: ["a", "b"] }, startsFrom: {} }), "startsFrom"]);
c(10, "a component's input has no name", (d) => del(d, [...named(d, [...cmp(d, "c-stops"), "inputs"], "density"), "name"]));
c(10, "a view's input has no type", (d) => [...push(d, [...vw(d, "v-about"), "inputs"], { name: "extra" }), "type"]);
c(11, "a rowFacet has no dataTypeId", (d) => del(d, [...rd(d, "read-stops"), "rowFacet", "dataTypeId"]));
c(11, "a rowFacet has neither count nor authors", (d) => {
  del(d, [...rd(d, "read-stops"), "rowFacet", "count"]);
  return [...rd(d, "read-stops"), "rowFacet"];
});
for (const key of ["field", "direction"]) {
  c(12, `an orderBy has no ${key}`, (d) => del(d, [...rd(d, "read-stops"), "orderBy", key]));
}
c(13, "an answeredBy has no contract", (d) => del(d, [...rd(d, "read-feed"), "answeredBy", "contract"]));
for (const key of ["dataTypeId", "from"]) {
  c(14, `a derivesFrom entry has no ${key}`, (d) => del(d, [...rd(d, "read-recs"), "derivesFrom", 0, key]));
}
c(15, "a scope has no by", (d) => del(d, [...rd(d, "read-stops"), "scope", "by"]));
c(15, "a scope has no in", (d) => del(d, [...rd(d, "read-stops"), "scope", "in"]));
c(15, "a scope's in has no dataTypeId", (d) => del(d, [...rd(d, "read-stops"), "scope", "in", "dataTypeId"]));
for (const key of ["field", "transitive"]) {
  c(16, `an inputFollows has no ${key}`, (d) => del(d, [...rd(d, "read-linked"), "inputFollows", key]));
}
for (const key of ["kind", "id", "name", "input"]) {
  c(17, `a method has no ${key}`, (d) => del(d, ["methods", 0, key]));
}
c(17, "a method's input has no dataTypeId", (d) => del(d, ["methods", 0, "input", "dataTypeId"]));
for (const key of ["id", "name", "bindings"]) {
  c(18, `a component has no ${key}`, (d) => del(d, [...freshComponent(d), key]));
}
c(19, "a nav has no navControlType", (d) => del(d, [...cmp(d, "c-links"), "bindings", "nav", "navControlType"]));
c(19, "an entry of a nav's items has no viewId", (d) => del(d, [...cmp(d, "c-menu"), "bindings", "nav", "items", 1, "viewId"]));
for (const key of ["fromViewId", "toViewId"]) {
  c(19, `an entry of a nav's links has no ${key}`, (d) => del(d, [...cmp(d, "c-links"), "bindings", "nav", "links", 0, key]));
}
for (const key of ["memberTypeIds", "renderBy"]) {
  c(19, `a union has no ${key}`, (d) => del(d, [...cmp(d, "c-union"), "bindings", "union", key]));
}
c(19, "an entry of contentNodes has no type", (d) => del(d, [...cmp(d, "c-welcome"), "contentNodes", 0, "type"]));
for (const key of ["id", "name", "componentIds"]) {
  c(20, `a view has no ${key}`, (d) => del(d, [...freshView(d), key]));
}
c(21, "an adopted data type has no lexicon", (d) => del(d, [...dt(d, "dt-post"), "lexicon"]));
c(21, "an adopted data type's lexicon has no nsid", (d) => del(d, [...dt(d, "dt-post"), "lexicon", "nsid"]));
c(22, "a reference field has no refTarget", (d) => del(d, [...fld(d, "dt-proposal", "target"), "refTarget"]));
c(22, "a list-of-reference field has no refTarget", (d) => [...freshField(d, { type: "list-of-reference" }), "refTarget"]);
c(23, "a record-snapshot field has no snapshotOf", (d) => del(d, [...fld(d, "dt-proposal", "incoming"), "snapshotOf"]));
c(24, "an enum field has no values", (d) => [...freshField(d, { type: "enum" }), "values"]);
c(25, "an object-list field has no nested fields", (d) => [...freshField(d, { type: "object-list" }), "fields"]);
c(26, "a network read has no answeredBy", (d) => del(d, [...rd(d, "read-feed"), "answeredBy"]));
c(26, "a derived read has no answeredBy", (d) => del(d, [...rd(d, "read-recs"), "answeredBy"]));
c(27, "a menu nav has no items", (d) => del(d, [...cmp(d, "c-menu"), "bindings", "nav", "items"]));
c(27, "a forward-back nav has no pageOrder", (d) => del(d, [...cmp(d, "c-pager"), "bindings", "nav", "pageOrder"]));
c(27, "a direct nav has no links", (d) => del(d, [...cmp(d, "c-links"), "bindings", "nav", "links"]));
c(28, "an open component has no openDescription", (d) => del(d, [...cmp(d, "c-open"), "openDescription"]));
c(29, "a heading node has no text", (d) => del(d, [...cmp(d, "c-welcome"), "contentNodes", 0, "text"]));
c(29, "an image node has no src", (d) => del(d, [...cmp(d, "c-welcome"), "contentNodes", 1, "src"]));
c(29, "an external-media node has no src", (d) => del(d, [...cmp(d, "c-welcome"), "contentNodes", 2, "src"]));
c(29, "an external-media node has no mediaKind", (d) => del(d, [...cmp(d, "c-welcome"), "contentNodes", 2, "mediaKind"]));
c(30, "a slot's value is neither form", (d) => set(d, [...cmp(d, "c-tabs"), "bindings", "slots", "tabLabel"], {}));
c(30, "a slot's value is both forms at once", (d) =>
  set(d, [...cmp(d, "c-tabs"), "bindings", "slots", "tabPanel"], { componentIds: ["c-recs"], value: "Ideas" }),
);
c(30, "a slot's value is not a string, a number or a boolean", (d) =>
  set(d, [...cmp(d, "c-tabs"), "bindings", "slots", "tabLabel", "value"], { text: "Ideas" }),
);

// --- The closed sets -------------------------------------------------------

c(31, 'appspec is not "0"', (d) => set(d, ["appspec"], "1"));
c(32, "archetype is not one of the three", (d) => set(d, ["archetype"], "see-led"));
c(33, "a requirement's type is not one of the four", (d) => set(d, [...freshRequirement(d), "type"], "know"));
c(34, 'a requirement\'s realization is not "implicit"', (d) => set(d, [...freshRequirement(d), "realization"], "explicit"));
c(35, "a data type's cardinality is not one of the two", (d) => set(d, [...freshType(d), "cardinality"], "many"));
c(36, "a data type's source is not one of the two", (d) => set(d, [...freshType(d), "source"], "imported"));
c(37, "mergeIdentity is not one of the two", (d) => set(d, [...freshType(d), "mergeIdentity"], "by-name"));
c(38, "an origin's kind is not one of the three", (d) => set(d, [...freshType(d, { origin: ORIGIN }), "origin", "kind"], "manual"));
c(38, 'an origin\'s provenance is not "per-record"', (d) =>
  set(d, [...freshType(d, { origin: ORIGIN }), "origin", "provenance"], "per-batch"),
);
c(38, "an origin's refresh is not one of the two", (d) => set(d, [...freshType(d, { origin: ORIGIN }), "origin", "refresh"], "hourly"));
c(38, "an origin's onConflict is not one of the three", (d) =>
  set(d, [...freshType(d, { origin: ORIGIN }), "origin", "onConflict"], "merge"),
);
c(39, "a field's type is not one of the thirteen", (d) => [...freshField(d, { type: "decimal" }), "type"]);
c(40, "a field inside an object-list field is itself an object-list", (d) => [
  ...push(d, [...fld(d, "dt-trip", "legs"), "fields"], { name: "extra", type: "object-list", required: false, fields: [] }),
  "type",
]);
c(40, "a field inside an object-list field is a record-snapshot", (d) => [
  ...push(d, [...fld(d, "dt-trip", "legs"), "fields"], { name: "extra", type: "record-snapshot", required: false, snapshotOf: "dt-import" }),
  "type",
]);
c(41, "a multi-type returns has list false", (d) => set(d, [...rd(d, "read-feed"), "returns", "list"], false));
c(42, "an input type of the enum form is an empty list", (d) => [...freshInput(d, { type: { enum: [] } }), "type", "enum"]);
c(42, "an input type of the enum form repeats a value", (d) => [...freshInput(d, { type: { enum: ["a", "b", "a"] } }), "type", "enum"]);
c(43, "an orderBy's direction is not asc or desc", (d) => set(d, [...rd(d, "read-stops"), "orderBy", "direction"], "up"));
c(44, "a read's from is not one of the forms", (d) => set(d, [...rd(d, "read-shared"), "from"], "everyone"));
c(44, "a read's from holds a set that is not one of the three forms", (d) => set(d, [...rd(d, "read-shared"), "from", "set"], "anyone"));
c(44, 'a read\'s from holds a set whose "of" is not "input"', (d) =>
  set(d, [...rd(d, "read-members"), "from", "set", "of"], "record"),
);
c(44, "a derivesFrom entry's from is not one of the forms", (d) => set(d, [...rd(d, "read-recs"), "derivesFrom", 1, "from"], "everywhere"));
c(45, "an answeredBy's contract is not one of the two", (d) => set(d, [...rd(d, "read-feed"), "answeredBy", "contract"], "internal"));
c(46, "a read's derived is not true", (d) => set(d, [...rd(d, "read-shared"), "derived"], false));
c(47, "a scope's by is not author or the field form", (d) => set(d, [...rd(d, "read-stops"), "scope", "by"], "owner"));
c(47, "an inputFollows's dedupeBy is not author or the field form", (d) =>
  set(d, [...rd(d, "read-linked"), "inputFollows", "dedupeBy"], "writer"),
);
c(48, 'a method\'s kind is not "procedure"', (d) => set(d, ["methods", 0, "kind"], "query"));
c(48, "a method's output is not success or a data type", (d) => set(d, ["methods", 0, "output"], "failure"));
c(49, "a navControlType is not one of the three", (d) => set(d, [...cmp(d, "c-links"), "bindings", "nav", "navControlType"], "tabs"));
c(50, "a componentType is not one of the twelve", (d) => set(d, [...cmp(d, "c-trips"), "componentType"], "grid"));
c(51, "a content node's type is not one of the seven", (d) => set(d, [...cmp(d, "c-welcome"), "contentNodes", 0, "type"], "quote"));
c(51, "a content node's mediaKind is not video or audio", (d) => set(d, [...cmp(d, "c-welcome"), "contentNodes", 2, "mediaKind"], "gif"));
c(52, "a component's origin is not one of the two", (d) => set(d, [...cmp(d, "c-trips"), "origin"], "community-template"));
c(53, "acceptedAsTerminal is not true", (d) => set(d, [...cmp(d, "c-open"), "acceptedAsTerminal"], false));

// --- Reference slots (the named item exists and is of the wrong kind) ------

c(54, "a requirement's answerIds names a data type", (d) => [...push(d, [...freshRequirement(d), "answerIds"], "dt-trip")]);
c(55, "a requirement's dataTypeIds names a read", (d) => [
  ...freshRequirement(d, { type: "read", dataTypeIds: ["read-stops"] }),
  "dataTypeIds",
  0,
]);
c(55, "a requirement's readIds names a data type", (d) => [...freshRequirement(d, { type: "read", readIds: ["dt-trip"] }), "readIds", 0]);
c(56, "a refTarget names a view", (d) => set(d, [...fld(d, "dt-proposal", "target"), "refTarget"], "v-home"));
c(57, "a snapshotOf names a component", (d) => set(d, [...fld(d, "dt-proposal", "incoming"), "snapshotOf"], "c-trips"));
c(58, "an origin's derivesFrom names a view", (d) => [...push(d, [...dt(d, "dt-import"), "origin", "derivesFrom"], "v-home")]);
c(59, "a returns's dataTypeId names a view", (d) => [...freshRead(d, { returns: { dataTypeId: "v-home", list: true } }), "returns", "dataTypeId"]);
c(59, "a returns's dataTypeIds names one data type twice", (d) =>
  set(d, [...rd(d, "read-feed"), "returns", "dataTypeIds"], ["dt-trip", "dt-trip"]),
);
c(59, "a returns's dataTypeIds names one data type only", (d) => set(d, [...rd(d, "read-feed"), "returns", "dataTypeIds"], ["dt-trip"]));
c(60, "an input type's dataTypeId names a view", (d) => [...freshInput(d, { type: { dataTypeId: "v-home" } }), "type", "dataTypeId"]);
c(60, "an input type of the field form names a free-text field", (d) => [
  ...freshInput(d, { type: { field: { dataTypeId: "dt-trip", field: "title" } } }),
  "type",
  "field",
]);
c(61, "a startsFrom names a field of a type that is not a singleton", (d) => [
  ...freshInput(d, { type: { field: { dataTypeId: "dt-trip", field: "kind" } }, startsFrom: { dataTypeId: "dt-trip", field: "kind" } }),
  "startsFrom",
]);
c(61, "a startsFrom names an enum field with a value the input does not allow", (d) => [
  ...freshInput(d, { type: { enum: ["work"] }, startsFrom: { dataTypeId: "dt-settings", field: "defaultKind" } }),
  "startsFrom",
]);
c(61, "a startsFrom's constant is not one of the input's values", (d) => [
  ...freshInput(d, { type: { enum: ["a", "b"] }, startsFrom: { constant: "c" } }),
  "startsFrom",
]);
c(61, "a record input starts from a constant", (d) => [
  ...freshInput(d, { type: { dataTypeId: "dt-trip" }, startsFrom: { constant: "paris" } }),
  "startsFrom",
]);
c(62, "a rowFacet names a type with no reference to the returned type", (d) =>
  set(d, [...rd(d, "read-stops"), "rowFacet", "dataTypeId"], "dt-trip"),
);
c(64, "a from of the input form names an input the read does not declare", (d) =>
  set(d, [...rd(d, "read-members"), "from", "set", "input"], "stop"),
);
c(65, "a derivesFrom entry's dataTypeId names a view", (d) => set(d, [...rd(d, "read-recs"), "derivesFrom", 0, "dataTypeId"], "v-home"));
c(66, 'a scope with no in.field has by "author"', (d) => {
  set(d, [...rd(d, "read-stops"), "scope", "by"], "author");
  return [...rd(d, "read-stops"), "scope"];
});
c(66, "a scope's in names a type the app never writes and a network read returns", (d) =>
  set(d, [...rd(d, "read-stops"), "scope"], { by: "author", in: { dataTypeId: "dt-post", field: "text" } }),
);
c(67, "an inputFollows names an input the read does not declare", (d) => set(d, [...rd(d, "read-linked"), "inputFollows", "input"], "trip"));
c(67, "an inputFollows's field is not a reference back to the input's type", (d) =>
  set(d, [...rd(d, "read-linked"), "inputFollows", "field"], "title"),
);
c(67, "an inputFollows's reciprocal is the same field as its field", (d) =>
  set(d, [...rd(d, "read-linked"), "inputFollows", "reciprocal"], "related"),
);
c(68, "a method's input names a view", (d) => set(d, ["methods", 0, "input", "dataTypeId"], "v-home"));
c(68, "a method's output names a component", (d) => set(d, ["methods", 0, "output"], { dataTypeId: "c-trips" }));
c(69, "bindings.requirementIds names a data type", (d) => [
  ...freshComponent(d, { bindings: { requirementIds: ["dt-trip"] } }),
  "bindings",
  "requirementIds",
  0,
]);
c(70, "bindings.dataTypeIds names a type none of the component's requirements carries", (d) => [
  ...push(d, [...cmp(d, "c-settings-form"), "bindings", "dataTypeIds"], "dt-stop"),
]);
c(71, "bindings.readIds names a data type", (d) => [...freshComponent(d, { bindings: { readIds: ["dt-trip"] } }), "bindings", "readIds", 0]);
c(71, "bindings.viewIds names a component", (d) => [...freshComponent(d, { bindings: { viewIds: ["c-trips"] } }), "bindings", "viewIds", 0]);
c(72, "a nav's landingViewId names a component", (d) => set(d, [...cmp(d, "c-menu"), "bindings", "nav", "landingViewId"], "c-trips"));
c(72, "a nav's menuVisibleOn names a component", (d) => [...push(d, [...cmp(d, "c-menu"), "bindings", "nav", "menuVisibleOn"], "c-trips")]);
c(73, "a union's memberTypeIds names a view", (d) => [...push(d, [...cmp(d, "c-union"), "bindings", "union", "memberTypeIds"], "v-home")]);
c(73, "a union's renderBy names a field of a different type on each member", (d) => {
  push(d, [...dt(d, "dt-import"), "fields"], { name: "starts", type: "text", required: false });
  return set(d, [...cmp(d, "c-union"), "bindings", "union", "renderBy"], "starts");
});
c(74, "a group's slot is not named children", (d) => {
  const slots = [...cmp(d, "c-group"), "bindings", "slots"];
  set(d, [...slots, "kids"], get(d, [...slots, "children"]));
  del(d, [...slots, "children"]);
  return [...slots, "kids"];
});
c(74, "a slot's componentIds names a view", (d) => [...push(d, [...cmp(d, "c-tabs"), "bindings", "slots", "tabPanel", "componentIds"], "v-home")]);
c(75, "a bare parameterizes names a data type", (d) => set(d, [...cmp(d, "c-search"), "parameterizes"], "dt-trip"));
c(75, "a parameterizes names an input its target does not declare", (d) =>
  set(d, [...cmp(d, "c-kind-picker"), "parameterizes"], { target: "c-stops", input: "color" }),
);
c(75, "a parameterizes of the object form names a view as its target", (d) =>
  set(d, [...cmp(d, "c-kind-picker"), "parameterizes"], { target: "v-detail", input: "trip" }),
);
c(76, "a view's componentIds names a data type", (d) => [...push(d, [...freshView(d), "componentIds"], "dt-trip")]);

// --- Input names distinct on one node --------------------------------------

c(77, "a read declares two inputs of one name", (d) => {
  const first = freshInput(d, { type: { enum: ["a", "b"] } });
  return [first, freshInput(d, { type: { enum: ["c", "d"] } })];
});
c(78, "a component declares two inputs of one name", (d) => {
  const inputs = [...cmp(d, "c-stops"), "inputs"];
  return [named(d, inputs, "density"), push(d, inputs, { name: "density", type: { enum: ["a", "b"] } })];
});
c(78, "a component's input has the name of an input of a read it binds", (d) =>
  push(d, [...cmp(d, "c-stops"), "inputs"], { name: "size", type: { enum: ["a", "b"] } }),
);
c(79, "a view declares two inputs of one name", (d) => {
  const inputs = [...vw(d, "v-detail"), "inputs"];
  return [named(d, inputs, "trip"), push(d, inputs, { name: "trip", type: { enum: ["a", "b"] } })];
});

// --- A navigation component's pages drawn from its views -------------------

c(80, "a menu's items names a view outside the component's viewIds", (d) => [
  ...push(d, [...cmp(d, "c-menu"), "bindings", "nav", "items"], { viewId: "v-detail" }),
]);
c(80, "a pageOrder names a view outside the component's viewIds", (d) => [
  ...push(d, [...cmp(d, "c-pager"), "bindings", "nav", "pageOrder"], "v-about"),
]);
c(80, "a link names a view outside the component's viewIds", (d) =>
  set(d, [...cmp(d, "c-links"), "bindings", "nav", "links", 0, "toViewId"], "v-settings"),
);

// --- Where a slot or a value may sit ---------------------------------------

c(81, "a show requirement carries dataTypeIds", (d) => [...freshRequirement(d, { dataTypeIds: ["dt-trip"] }), "dataTypeIds"]);
c(81, "a do-ui requirement carries readIds", (d) => [...freshRequirement(d, { type: "do-ui", readIds: ["read-shared"] }), "readIds"]);
c(82, "an adopted data type has mergeIdentity system-id", (d) => set(d, [...dt(d, "dt-post"), "mergeIdentity"], "system-id"));
c(82, "an adopted data type's origin has provenance", (d) => {
  set(d, [...dt(d, "dt-post"), "origin"], { ...ORIGIN, provenance: "per-record" });
  return [...dt(d, "dt-post"), "origin", "provenance"];
});
c(83, "a read carries an input key", (d) => set(d, [...rd(d, "read-shared"), "input"], { dataTypeId: "dt-trip" }));
c(84, "a derived read carries a rowFacet", (d) => set(d, [...rd(d, "read-recs"), "rowFacet"], { dataTypeId: "dt-stop", count: true }));
c(84, "a derived read carries an orderBy", (d) => set(d, [...rd(d, "read-recs"), "orderBy"], { field: "title", direction: "asc" }));
c(85, "a derived read carries a from", (d) => set(d, [...rd(d, "read-recs"), "from"], "network"));
c(86, "a derived read is answered by an external contract", (d) => set(d, [...rd(d, "read-recs"), "answeredBy", "contract"], "external"));
c(87, "a read from a set carries a scope", (d) =>
  set(d, [...rd(d, "read-shared"), "scope"], { by: { field: "name" }, in: { dataTypeId: "dt-trip", field: "title" } }),
);
c(88, "a read answered by an external contract carries an inputFollows", (d) => {
  set(d, [...rd(d, "read-linked"), "answeredBy"], { contract: "external" });
  return [...rd(d, "read-linked"), "inputFollows"];
});
c(88, "a read from a set carries an inputFollows", (d) => {
  set(d, [...rd(d, "read-linked"), "from"], { set: "configured" });
  return [...rd(d, "read-linked"), "inputFollows"];
});
c(89, "a component carries a componentType and an inlayComponentRef", (d) => {
  set(d, [...cmp(d, "c-trips"), "inlayComponentRef"], "at://did:plc:ewvi7nxzyoun6zhxrhs64oiz/community.appspec.inlay/list");
  return cmp(d, "c-trips");
});
c(89, "a component carries a componentType and contentNodes", (d) => {
  set(d, [...cmp(d, "c-posts"), "contentNodes"], [{ type: "heading", text: "Timeline" }]);
  return cmp(d, "c-posts");
});
c(90, "a list component carries an openDescription", (d) => set(d, [...cmp(d, "c-trips"), "openDescription"], "A list of trips."));
c(90, "a list component carries acceptedAsTerminal", (d) => set(d, [...cmp(d, "c-trips"), "acceptedAsTerminal"], true));
c(91, "a component realized by contentNodes carries inputs", (d) =>
  set(d, [...cmp(d, "c-welcome"), "inputs"], [{ name: "size", type: { enum: ["sm", "md"] } }]),
);
c(92, "a group binds a requirement", (d) => set(d, [...cmp(d, "c-group"), "bindings", "requirementIds"], ["r-map"]));
c(93, "a component that binds a multi-type read carries a union", (d) =>
  set(d, [...cmp(d, "c-feed"), "bindings", "union"], { memberTypeIds: ["dt-trip", "dt-stop"], renderBy: "title" }),
);
c(94, "an image node carries text", (d) => set(d, [...cmp(d, "c-welcome"), "contentNodes", 1, "text"], "A suitcase"));
c(94, "a heading node carries a mediaKind", (d) => set(d, [...cmp(d, "c-welcome"), "contentNodes", 0, "mediaKind"], "video"));
c(94, "an image node carries a title", (d) => set(d, [...cmp(d, "c-welcome"), "contentNodes", 1, "title"], "Suitcase"));
c(95, "a parameterizes of the object form points at a target that declares no input", (d) =>
  set(d, [...cmp(d, "c-search"), "parameterizes"], { target: "c-trips", input: "term" }),
);
c(96, "a component that binds a do-data requirement and no do-ui one parameterizes a component", (d) =>
  set(d, [...cmp(d, "c-settings-form"), "parameterizes"], "c-trips"),
);
c(97, "a component named in a slot is also in a view's componentIds", (d) => [
  push(d, [...vw(d, "v-about"), "componentIds"], "c-recs"),
  [...cmp(d, "c-tabs"), "bindings", "slots", "tabPanel", "componentIds", 0],
  cmp(d, "c-recs"),
]);
for (const [setting, value] of [
  ["refTarget", "dt-trip"],
  ["snapshotOf", "dt-trip"],
  ["values", ["a", "b"]],
  ["tombstoneValue", "a"],
  ["accept", ["image/*"]],
  ["maxSize", 1000],
  ["fields", []],
  ["authorities", ["isbn"]],
] as const) {
  c(98, `a text field carries ${setting}`, (d) => [...freshField(d, { [setting]: value }), setting]);
}

// --- Values that agree -----------------------------------------------------

c(99, "a tombstoneValue is not one of the field's values", (d) => set(d, [...fld(d, "dt-trip", "status"), "tombstoneValue"], "gone"));
c(100, "a nav component's componentType differs from its navControlType", (d) => {
  set(d, [...cmp(d, "c-links"), "componentType"], "list");
  return [[...cmp(d, "c-links"), "componentType"], [...cmp(d, "c-links"), "bindings", "nav", "navControlType"]];
});
c(101, 'a component with a componentType has origin "inlay"', (d) => set(d, [...cmp(d, "c-trips"), "origin"], "inlay"));
c(101, 'a component with an inlayComponentRef has origin "first-party"', (d) => set(d, [...cmp(d, "c-tabs"), "origin"], "first-party"));
c(101, "an open component has an origin", (d) => set(d, [...cmp(d, "c-open"), "origin"], "first-party"));
c(102, "the source of a parameterizes edge holds no input of the type it fills", (d) => {
  set(d, [...cmp(d, "c-kind-picker"), "inputs", 0], { name: "kind", type: { enum: ["work", "fun"] } });
  return cmp(d, "c-kind-picker");
});

// --- Reserved fields -------------------------------------------------------

c(103, "an id field is not required", (d) => set(d, [...fld(d, "dt-shared", "id"), "required"], false));
c(103, "an id field is not named id", (d) => set(d, [...fld(d, "dt-shared", "id"), "name"], "key"));
c(103, "an id field sits on a type without mergeIdentity system-id", (d) => freshField(d, { name: "id", type: "id", required: true }));
c(103, "a type with mergeIdentity system-id has no id field", (d) => {
  get(d, [...dt(d, "dt-shared"), "fields"]).shift();
  return dt(d, "dt-shared");
});
c(104, "a provenance field is required", (d) => set(d, [...fld(d, "dt-import", "importedFrom"), "required"], true));
c(104, "a provenance field is not named importedFrom", (d) => set(d, [...fld(d, "dt-import", "importedFrom"), "name"], "cameFrom"));
c(104, "a provenance field sits on a type whose origin has no provenance", (d) =>
  freshField(d, { name: "importedFrom", type: "provenance", required: false }),
);
c(104, "a type whose origin has provenance has no provenance field", (d) => {
  get(d, [...dt(d, "dt-import"), "fields"]).splice(1, 1);
  return dt(d, "dt-import");
});
c(105, "userEdited is not a yes-no field", (d) => set(d, [...fld(d, "dt-import", "userEdited"), "type"], "text"));
c(105, "userEdited is required", (d) => set(d, [...fld(d, "dt-import", "userEdited"), "required"], true));
c(105, "userEdited sits on a type whose origin has no onConflict", (d) => freshField(d, { name: "userEdited", type: "yes-no", required: false }));
c(105, "a type whose origin has onConflict has no userEdited field", (d) => {
  get(d, [...dt(d, "dt-import"), "fields"]).splice(2, 1);
  return dt(d, "dt-import");
});

c(113, "a created field is not required", (d) => set(d, [...fld(d, "dt-like", "createdAt"), "required"], false));
c(113, "a created field is not named createdAt", (d) => set(d, [...fld(d, "dt-like", "createdAt"), "name"], "madeAt"));
c(113, "a created field sits on an adopted type", (d) => freshField(d, { name: "createdAt", type: "created", required: true }, "dt-post"));
c(113, "a type has two created fields", (d) => {
  freshField(d, { name: "createdAt", type: "created", required: true });
  return dt(d, "dt-like");
});

// --- One per app -----------------------------------------------------------

c(106, "two components are menus", (d) => [
  cmp(d, "c-menu"),
  freshComponent(d, {
    bindings: { viewIds: ["v-home"], nav: { navControlType: "menu", items: [{ viewId: "v-home" }] } },
    componentType: "menu",
    origin: "first-party",
  }),
]);
c(106, "two components are forward-back navs", (d) => [
  cmp(d, "c-pager"),
  freshComponent(d, {
    bindings: { viewIds: ["v-home", "v-about"], nav: { navControlType: "forward-back", pageOrder: ["v-home", "v-about"] } },
    componentType: "forward-back",
    origin: "first-party",
  }),
]);

// --- Identities ------------------------------------------------------------

c(107, "an identity in a literal set is not a DID", (d) => set(d, [...rd(d, "read-family"), "from", "set", 1], "family.example.com"));
c(107, "a servedBy is not a DID", (d) => set(d, [...rd(d, "read-feed"), "answeredBy", "servedBy"], "https://feeds.example.com"));

// --- A checklist's setting -------------------------------------------------

c(108, "a checklist's setting has no labelField", (d) => del(d, [...cmp(d, "c-checklist"), "componentConfig", "labelField"]));
c(108, "a checklist's setting has no checkedField", (d) => {
  set(d, [...cmp(d, "c-checklist"), "componentConfig"], { labelField: "title" });
  return [...cmp(d, "c-checklist"), "componentConfig", "checkedField"];
});
c(109, "a checklist's labelField names a field that is not text", (d) => set(d, [...cmp(d, "c-checklist"), "componentConfig", "labelField"], "starts"));
c(110, "a checklist's checkedField names a field that is neither yes-no nor enum", (d) =>
  set(d, [...cmp(d, "c-checklist"), "componentConfig"], { labelField: "title", checkedField: "budget" }).concat("checkedField"),
);
c(111, "a checklist over an enum field has no uncheckedValue", (d) => del(d, [...cmp(d, "c-checklist"), "componentConfig", "uncheckedValue"]));
c(111, "a checklist's checkedValue and uncheckedValue are the same", (d) => {
  set(d, [...cmp(d, "c-checklist"), "componentConfig", "uncheckedValue"], "taken");
  return [...cmp(d, "c-checklist"), "componentConfig"];
});
c(111, "a checklist's checkedValue is the field's tombstoneValue", (d) => set(d, [...cmp(d, "c-checklist"), "componentConfig", "checkedValue"], "dropped"));
c(111, "a checklist's uncheckedValue is not a value of the field", (d) => set(d, [...cmp(d, "c-checklist"), "componentConfig", "uncheckedValue"], "someday"));
c(111, "a checklist over a yes-no field carries checkedValue and uncheckedValue", (d) => {
  set(d, [...cmp(d, "c-checklist"), "componentConfig", "checkedField"], "done");
  return [...cmp(d, "c-checklist"), "componentConfig"];
});

// ---------------------------------------------------------------------------
// Reading the result
// ---------------------------------------------------------------------------

/** How short a record's path may be for a place: the top-level item that holds it. */
function shortest(place: Path, from: number | undefined): number {
  if (from !== undefined) return from;
  return Math.min(place.length, typeof place[1] === "number" ? 2 : 1);
}

/** Whether a record's path reaches the place: it leads toward it, onto it, or into it, from the item on. */
function reaches(path: unknown, place: Path, from: number | undefined): boolean {
  if (!Array.isArray(path) || path.length < shortest(place, from)) return false;
  const n = Math.min(path.length, place.length);
  for (let i = 0; i < n; i++) if (path[i] !== place[i]) return false;
  return true;
}

function places(result: Path | Path[]): Path[] {
  return Array.isArray(result[0]) ? (result as Path[]) : [result as Path];
}

function show(records: Rec[]): string {
  return records.map((r) => `${String(r.where)} ${JSON.stringify(r.path)}: ${String(r.sentence)}`).join("\n") || "(no records)";
}

/** The document is refused, every record is well formed, and one record about the document reaches a place. */
function expectRefusedAt(records: Rec[], at: Path[], from?: number): void {
  expect(records.length, "the document is refused").toBeGreaterThan(0);
  for (const r of records) {
    expect(r.where === "document" || r.where === "answer", `where is "document" or "answer": ${show([r])}`).toBe(true);
    expect(Array.isArray(r.path), `path is a list: ${show([r])}`).toBe(true);
    expect(typeof r.sentence === "string" && r.sentence.trim() !== "", `sentence is a sentence: ${show([r])}`).toBe(true);
  }
  const hit = records.some((r) => r.where === "document" && at.some((place) => reaches(r.path, place, from)));
  expect(hit, `a record about the document reaches ${at.map((p) => JSON.stringify(p)).join(" or ")}; got:\n${show(records)}`).toBe(true);
}

/** Every `*.appspec.json` directly in a folder of the repo. */
function documentsIn(folder: string): { file: string; doc: unknown }[] {
  const dir = resolve(root, folder);
  return readdirSync(dir)
    .filter((name) => name.endsWith(".appspec.json"))
    .sort()
    .map((name) => ({
      file: `${folder}/${name}`,
      // A `//` key is a note for the reader and is stripped before a document is checked (`schema/v0.md` § Shape).
      doc: stripAnnotations(JSON.parse(readFileSync(resolve(dir, name), "utf8")) as unknown),
    }));
}

// ---------------------------------------------------------------------------
// The tests
// ---------------------------------------------------------------------------

describe("task 17: each numbered rule of the working document, broken alone, is refused at the offending place", () => {
  it("the document every case starts from passes", async () => {
    const validate = await validator();
    const records = validate(base());
    expect(records, show(records)).toEqual([]);
  });

  it("the validator is there, and this file holds a case for every rule from 1 to 111", async () => {
    await validator();
    const covered = new Set(cases.map((k) => k.rule));
    // Rule 63 is only ever broken by a gone field, which a working document may carry (the
    // engine door's task, decisions 2026-11-23, second); its cases are under "a field that
    // is gone passes", below.
    const missing = Array.from({ length: 111 }, (_, i) => i + 1).filter((n) => !covered.has(n));
    expect(missing).toEqual([63]);
  });

  it.each(cases)("rule $rule: $what", async (k) => {
    const validate = await validator();
    const doc = base();
    const at = places(k.break(doc));
    expectRefusedAt(validate(doc), at, k.from);
  });
});

describe("task 17: a reference to an item that does not exist passes", () => {
  const gone: [string, (d: Doc) => unknown][] = [
    ["a requirement's answerIds", (d) => push(d, [...req(d, "r-welcome"), "answerIds"], "a-gone")],
    ["a requirement's dataTypeIds and readIds", (d) => freshRequirement(d, { type: "read", dataTypeIds: ["dt-gone"], readIds: ["read-gone"] })],
    ["a field's refTarget", (d) => freshField(d, { type: "reference", refTarget: "dt-gone" })],
    ["a field's snapshotOf", (d) => freshField(d, { type: "record-snapshot", snapshotOf: "dt-gone" })],
    ["an origin's derivesFrom", (d) => push(d, [...dt(d, "dt-import"), "origin", "derivesFrom"], "dt-gone")],
    ["a read's returns", (d) => freshRead(d, { returns: { dataTypeId: "dt-gone", list: true } })],
    ["a derivesFrom entry", (d) => push(d, [...rd(d, "read-recs"), "derivesFrom"], { dataTypeId: "dt-gone", from: "self" })],
    ["a method's input and output", (d) => push(d, ["methods"], { kind: "procedure", id: "m-x", name: "extraCall", input: { dataTypeId: "dt-gone" }, output: { dataTypeId: "dt-gone" } })],
    ["bindings.requirementIds", (d) => freshComponent(d, { bindings: { requirementIds: ["r-gone"] } })],
    ["bindings.readIds", (d) => freshComponent(d, { bindings: { readIds: ["read-gone"] } })],
    ["bindings.viewIds, and the nav items drawn from it", (d) => {
      push(d, [...cmp(d, "c-menu"), "bindings", "viewIds"], "v-gone");
      push(d, [...cmp(d, "c-menu"), "bindings", "nav", "items"], { viewId: "v-gone" });
      push(d, [...cmp(d, "c-menu"), "bindings", "nav", "menuVisibleOn"], "v-gone");
    }],
    ["a slot's componentIds", (d) => push(d, [...cmp(d, "c-tabs"), "bindings", "slots", "tabPanel", "componentIds"], "c-gone")],
    ["a bare parameterizes", (d) => set(d, [...cmp(d, "c-trips"), "parameterizes"], "v-gone")],
    ["a view's componentIds", (d) => push(d, [...vw(d, "v-about"), "componentIds"], "c-gone")],
  ];

  it.each(gone)("in %s", async (_slot, change) => {
    const validate = await validator();
    const doc = base();
    change(doc);
    const records = validate(doc);
    expect(records, show(records)).toEqual([]);
  });
});

describe("a field that is gone passes, as a gone item does (decisions 2026-11-23, second)", () => {
  const gone: [string, (d: Doc) => unknown][] = [
    ["an orderBy (rule 63)", (d) => set(d, [...rd(d, "read-stops"), "orderBy", "field"], "budget")],
    ["a scope's by (rule 66)", (d) => set(d, [...rd(d, "read-stops"), "scope", "by"], { field: "budget" })],
    ["a scope's in.field (rule 66)", (d) => set(d, [...rd(d, "read-stops"), "scope", "in"], { dataTypeId: "dt-trip", field: "nights" })],
    // Every other slot that names a field accepts a gone one the same way.
    ["an input type of the field form (rule 60)", (d) => freshInput(d, { type: { field: { dataTypeId: "dt-trip", field: "nights" } } })],
    ["a from of the input form (rule 64)", (d) => set(d, [...rd(d, "read-members"), "from", "set", "field"], "nights")],
    ["an inputFollows's field (rule 67)", (d) => set(d, [...rd(d, "read-linked"), "inputFollows", "field"], "nights")],
    ["an inputFollows's reciprocal (rule 67)", (d) => set(d, [...rd(d, "read-linked"), "inputFollows", "reciprocal"], "nights")],
    ["an inputFollows's dedupeBy (rule 67)", (d) => set(d, [...rd(d, "read-linked"), "inputFollows", "dedupeBy"], { field: "budget" })],
    ["a checklist's labelField (rule 109)", (d) => set(d, [...cmp(d, "c-checklist"), "componentConfig", "labelField"], "nights")],
    ["a checklist's checkedField (rule 110)", (d) => set(d, [...cmp(d, "c-checklist"), "componentConfig", "checkedField"], "nights")],
    ["a union's renderBy (rule 73)", (d) => set(d, [...cmp(d, "c-union"), "bindings", "union", "renderBy"], "budget")],
  ];

  it.each(gone)("in %s", async (_slot, change) => {
    const validate = await validator();
    const doc = base();
    change(doc);
    const records = validate(doc);
    expect(records, show(records)).toEqual([]);
  });
});

describe("task 17: the frozen examples and the driven sessions' documents pass", () => {
  const fixtures = documentsIn("fixtures");
  const sessions = documentsIn("sessions");

  it("the validator is there, and there are documents to check in both folders", async () => {
    await validator();
    expect(fixtures.length).toBeGreaterThan(0);
    expect(sessions.length).toBeGreaterThan(0);
  });

  it.each([...fixtures, ...sessions])("$file passes", async ({ doc }) => {
    const validate = await validator();
    const records = validate(doc);
    expect(records, show(records)).toEqual([]);
  });
});

describe("task 17: the name rule", () => {
  it("two data types whose names fold alike are refused", async () => {
    const validate = await validator();
    const doc = base();
    // "Trip stop" is the name of dt-stop.
    const second = freshType(doc, { name: "trip-stop" });
    expectRefusedAt(validate(doc), [[...second, "name"], [...dt(doc, "dt-stop"), "name"]]);
  });

  it("a data type and a view whose names fold alike are accepted", async () => {
    const validate = await validator();
    const doc = base();
    // "Trip stop" is the name of dt-stop, and no other view has it.
    freshView(doc, { name: "trip-stop" });
    const records = validate(doc);
    expect(records, show(records)).toEqual([]);
  });

  it("two data types adopting the same published lexicon are refused", async () => {
    const validate = await validator();
    const doc = base();
    const first = (doc.dataTypes as { name: string; source: string; lexicon?: { nsid: string } }[]).find(
      (t) => t.source === "existing-lexicon" && t.lexicon?.nsid === "app.bsky.feed.post",
    );
    expect(first, "the starting document adopts app.bsky.feed.post once").toBeDefined();
    // A second data type, under a name of its own, adopts the lexicon the first already has.
    const second = freshType(doc, { name: "Feed post again", source: "existing-lexicon", lexicon: { nsid: "app.bsky.feed.post" } });
    const records = validate(doc);
    expectRefusedAt(records, [second]);
    expect(records.map((r) => r.sentence)).toContain(`This app already uses that data type, as “${first!.name}”.`);
  });

  const punctuation: [string, (d: Doc) => Path][] = [
    ["the app", (d) => set(d, ["app", "name"], "!?")],
    ["a data type", (d) => [...freshType(d, { name: " -- _ . " }), "name"]],
    ["a field", (d) => [...freshField(d, { name: "?!" }), "name"]],
    ["a view", (d) => [...freshView(d, { name: "..." }), "name"]],
    ["a component", (d) => [...freshComponent(d, { name: "***" }), "name"]],
    ["a read", (d) => [...freshRead(d, { name: "--" }), "name"]],
  ];

  it.each(punctuation)("a name of punctuation alone is refused: %s", async (_kind, change) => {
    const validate = await validator();
    const doc = base();
    const at = change(doc);
    expectRefusedAt(validate(doc), [at]);
  });
});

describe("task 17: the engine runs the check after every answer", () => {
  interface Step {
    expect: { templateId: string; target?: string };
    answer: unknown;
  }

  /** A reading log as far as the name of its second data type. */
  const TO_SECOND_NAME: Step[] = [
    { expect: { templateId: "T0" }, answer: { fit: "core" } },
    {
      expect: { templateId: "T1" },
      answer: { archetype: "do-led", name: "Reading Log", description: "A single-user log of finished books." },
    },
    { expect: { templateId: "T2" }, answer: { id: "a1", text: "I want to record each book I finish" } },
    { expect: { templateId: "T3", target: "a1" }, answer: { substrate: "data", actor: "user" } },
    {
      expect: { templateId: "T3.5", target: "a1" },
      answer: { mode: "keep-as-one", requirements: [{ id: "r1", description: "record a finished book" }] },
    },
    { expect: { templateId: "T4", target: "r1" }, answer: { description: "record a finished book" } },
    { expect: { templateId: "T6", target: "r1" }, answer: { choice: "new" } },
    { expect: { templateId: "T7", target: "r1" }, answer: { several: true } },
    { expect: { templateId: "T8", target: "r1" }, answer: { id: "dt-book", name: "Finished Book" } },
    { expect: { templateId: "T9", target: "dt-book" }, answer: { fieldName: "title", required: true, fieldType: "text" } },
    { expect: { templateId: "T17", target: "dt-book" }, answer: { kind: "manual" } },
    { expect: { templateId: "T9", target: "dt-book" }, answer: { done: true } },
    { expect: { templateId: "T6", target: "r1" }, answer: { choice: "new" } },
    { expect: { templateId: "T7", target: "r1" }, answer: { several: true } },
  ];

  it("after a refusal by the validator, the document and the session are unchanged when DriverSession.answer returns", () => {
    const session = DriverSession.start();
    for (const step of TO_SECOND_NAME) {
      const q = session.question();
      expect({ templateId: q?.templateId, target: q?.target }).toEqual({
        templateId: step.expect.templateId,
        target: step.expect.target,
      });
      expect(session.answer(step.answer).accepted).toBe(true);
    }
    const question = session.question();
    expect({ templateId: question?.templateId, target: question?.target }).toEqual({ templateId: "T8", target: "r1" });
    const before = JSON.stringify(session.state().snapshot);

    // The name question's own template takes this name; only the check of the whole document
    // can refuse it, since it folds to the name the first data type has.
    const result = session.answer({ id: "dt-book-2", name: "finished-book" }) as {
      accepted: boolean;
      error?: unknown;
      problems?: Rec[];
    };

    expect(result.accepted).toBe(false);
    const records = result.problems ?? [];
    const about = records.filter((r) => r.where === "document");
    expect(about.length, `a record about the document; got:\n${show(records)}`).toBeGreaterThan(0);
    expect(
      about.some((r) => Array.isArray(r.path) && r.path[0] === "dataTypes"),
      `a record whose path leads into dataTypes; got:\n${show(records)}`,
    ).toBe(true);
    expect(Object.keys(result)).not.toContain("error");

    // Nothing was written: the document, the session's ledger, the queue and the question on the floor.
    expect(JSON.stringify(session.state().snapshot)).toBe(before);
    expect(session.state().snapshot.doc.dataTypes?.map((t) => t.id)).toEqual(["dt-book"]);
    const again = session.question();
    expect({ templateId: again?.templateId, target: again?.target }).toEqual({ templateId: "T8", target: "r1" });

    // The same question then takes a name that is free.
    expect(session.answer({ id: "dt-book-2", name: "Unfinished Book" }).accepted).toBe(true);
  });
});
