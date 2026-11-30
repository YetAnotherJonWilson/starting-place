/**
 * Milestone 5 (C4 step 3): replay fixture #11 — multi-page personal site — through the
 * real engine and compare the emission to the committed `.appspec.json`.
 *
 * #11 is the chrome-navigation app: three fixed pages (Home / About / Links) joined by a
 * fixed top-nav menu present on every page, deliberately dataless so chrome nav is the
 * only thing under test. It first-exercises:
 *   - the dataless contentNodes tail (first in the replay suite — #4 has no replay): a
 *     non-data `show` classification skips T6 entirely (T5 queues T15 directly), and each
 *     component realizes as `contentNodes` — ordered static blocks from the closed kind
 *     set, `origin: first-party` derived, no componentType, no data anywhere.
 *   - the T10 MENU branch (DQ-37): `customize` creates the nav component whole —
 *     `componentType:"menu"` set by the must-match rule (DQ-45), `bindings.viewIds`
 *     derived from the nav config's item order, and the discriminated `bindings.nav`
 *     (navControlType/landingViewId/items with explicit labels). `customize` (not
 *     keep-default) because the fixture's labels are "Home"/"About"/"Links", not the view
 *     names the proposed default would derive.
 *   - the nav-placement T20 re-fire: T10 creates c-nav realized-but-unplaced, so the T20
 *     trigger fires once more targeting it; its split answer re-supplies all three
 *     existing views with their full, ordered componentIds ([content, c-nav] each) — the
 *     incidental card:component-reuse.
 * The prefix is one break-down round: a1 fans out to three `show` requirements, and the
 * standing defer-placement idiom runs (defer c-home and c-about, c-links's T20 mints the
 * three views), which unlocks T10 at three views.
 *
 * User events (DQ-63): none.
 */

import { describe, expect, it } from "vitest";
import { replayFixture, type ReplayStep } from "./replay";

const script: ReplayStep[] = [
  // Intake.
  { expect: { templateId: "T0" }, answer: { fit: "core" } },
  {
    expect: { templateId: "T1" },
    answer: {
      archetype: "know-led",
      name: "Personal Site",
      description:
        "A multi-page personal website with three fixed pages (Home, About, Links) joined by a fixed top-nav menu present on every page. Dataless: every element is static authored content; movement is by clicking fixed menu destinations, not by selecting a data record (view:multi-nav, chrome).",
    },
  },

  // a1 — the whole app in one intent. The menu is NOT its own answer/requirement (DQ-6):
  // a movement wish decomposes into its destination pages; nav is authored later by T10.
  {
    expect: { templateId: "T2" },
    answer: {
      id: "a1",
      text: "A personal website with three fixed pages — Home, About, and Links — joined by a fixed top-nav menu present on every page.",
    },
  },
  // Dataless show: no PDS data, the app presents. No T6 ever fires this round.
  { expect: { templateId: "T3", target: "a1" }, answer: { substrate: "non-data", actor: "app" } },
  // Break-down: three distinct fixed pages = three purposes (vs #4's keep-as-one).
  {
    expect: { templateId: "T3.5", target: "a1" },
    answer: {
      mode: "break-down",
      requirements: [
        { id: "r1", type: "show", description: "show the home page" },
        { id: "r2", type: "show", description: "show the about page" },
        { id: "r3", type: "show", description: "show the links page" },
      ],
    },
  },
  // a1's chain-drain re-offer (DQ-61), answered "that's everything": the exit lets the
  // invariant-6-deferred grouping dispatch (each show's T5 queued its T15 directly).
  { expect: { templateId: "T2" }, answer: { done: true } },

  // Formation: one content component per page requirement (T15 default one-per-req).
  {
    expect: { templateId: "T15", target: "r1" },
    answer: { groups: [{ componentId: "c-home", name: "home content", requirementIds: ["r1"] }] },
  },
  {
    expect: { templateId: "T15", target: "r2" },
    answer: { groups: [{ componentId: "c-about", name: "about content", requirementIds: ["r2"] }] },
  },
  {
    expect: { templateId: "T15", target: "r3" },
    answer: { groups: [{ componentId: "c-links", name: "links content", requirementIds: ["r3"] }] },
  },

  // Realization: static authored content, the #4/DQ-5 contentNodes path — closed kind
  // set, render derived, origin first-party derived. The Links page stays authored
  // caption/paragraph pairs (the honesty guardrail: no link records, no data type).
  {
    expect: { templateId: "T12", target: "c-home" },
    answer: {
      realization: "contentNodes",
      contentNodes: [
        { type: "heading", text: "Hi, I'm Alex" },
        {
          type: "paragraph",
          text: "Welcome to my corner of the web. I build things and write about them here.",
        },
      ],
    },
  },
  {
    expect: { templateId: "T12", target: "c-about" },
    answer: {
      realization: "contentNodes",
      contentNodes: [
        { type: "heading", text: "About" },
        { type: "paragraph", text: "I'm a designer and developer based in the Pacific Northwest." },
        {
          type: "paragraph",
          text: "Over the years I've worked on everything from small static sites to large collaborative tools. I care about clarity, craft, and shipping.",
        },
      ],
    },
  },
  {
    expect: { templateId: "T12", target: "c-links" },
    answer: {
      realization: "contentNodes",
      contentNodes: [
        { type: "heading", text: "Links" },
        { type: "caption", text: "Bluesky" },
        { type: "paragraph", text: "https://bsky.app/profile/alex.example" },
        { type: "caption", text: "GitHub" },
        { type: "paragraph", text: "https://github.com/alex" },
        { type: "caption", text: "Newsletter" },
        { type: "paragraph", text: "https://alex.example/newsletter" },
      ],
    },
  },

  // Placement: the defer-placement idiom — the last content component's T20 mints the
  // three page views (content only; the nav component doesn't exist yet).
  { expect: { templateId: "T20", target: "c-home" }, answer: { decision: "split", views: [] } },
  { expect: { templateId: "T20", target: "c-about" }, answer: { decision: "split", views: [] } },
  {
    expect: { templateId: "T20", target: "c-links" },
    answer: {
      decision: "split",
      views: [
        { id: "v-home", name: "home page", componentIds: ["c-home"] },
        { id: "v-about", name: "about page", componentIds: ["c-about"] },
        { id: "v-links", name: "links page", componentIds: ["c-links"] },
      ],
    },
  },

  // Three views unlock T10. The MENU branch (DQ-37): customize — explicit labels
  // Home/About/Links (distinct from the view names), landing on Home. The engine sets
  // componentType from navControlType (the DQ-45 must-match rule) and derives
  // bindings.viewIds from item order; menuVisibleOn omitted = menu on every view.
  {
    expect: { templateId: "T10" },
    answer: {
      decision: "customize",
      componentId: "c-nav",
      name: "site menu",
      nav: {
        navControlType: "menu",
        landingViewId: "v-home",
        items: [
          { viewId: "v-home", label: "Home" },
          { viewId: "v-about", label: "About" },
          { viewId: "v-links", label: "Links" },
        ],
      },
    },
  },
  // T10 leaves c-nav realized but unplaced, so the T20 trigger fires once more at it;
  // the split answer re-supplies every view's full componentIds — c-nav on all three
  // (component reuse), after each page's own content in render order.
  {
    expect: { templateId: "T20", target: "c-nav" },
    answer: {
      decision: "split",
      views: [
        { id: "v-home", name: "home page", componentIds: ["c-home", "c-nav"] },
        { id: "v-about", name: "about page", componentIds: ["c-about", "c-nav"] },
        { id: "v-links", name: "links page", componentIds: ["c-links", "c-nav"] },
      ],
    },
  },
];

describe("replay #11 — multi-page personal site", () => {
  it("replays to quiescence and matches the committed fixture in full", () => {
    const { emitted, expected } = replayFixture("11-personal-site", script);
    expect(emitted).toEqual(expected);
  });
});
