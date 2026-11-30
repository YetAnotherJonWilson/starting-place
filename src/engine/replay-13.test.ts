/**
 * Milestone 5 (C4 step 3): replay fixture #13 — product landing microsite — through the
 * real engine and compare the emission to the committed `.appspec.json`.
 *
 * #13 is the third point of the #11 (menu) / #12 (forward-back) nav trio: three fixed
 * pages (Home / Features / Pricing) joined by specific contextual cross-links,
 * deliberately dataless so the nav subtype is the only thing under test. It
 * first-exercises:
 *   - the T10 DIRECT branch (DQ-37, authored-ahead at #11) — the last unexercised nav
 *     arm: `customize` (the proposed default is a menu; the session authors the
 *     asymmetric link graph instead) creates the nav component whole —
 *     `componentType:"direct"` set by the must-match rule (DQ-45), `bindings.viewIds`
 *     derived from the links' from/to references in encounter order (landingViewId adds
 *     nothing new), and the discriminated `bindings.nav` with the per-edge `links[]`
 *     ({fromViewId, toViewId, label}) + explicit `landingViewId`. The graph is
 *     asymmetric on purpose (Home→{Features,Pricing}, Features→{Pricing,Home},
 *     Pricing→{Home}) — a uniform list would be the menu arm, and data-selected movement
 *     would be drill-down (`parameterizes`); direct is fixed, authored, per-source.
 * Everything else is settled machinery: the dataless contentNodes tail (#11 — each
 * show's T5 queues its T15 directly, no T6 anywhere), the defer-placement idiom
 * (c-pricing's T20 mints the three views), and the nav-placement T20 re-fire (c-nav
 * lands realized but unplaced; its split re-supplies all three views' full componentIds
 * — the incidental component reuse). The pages stay honestly `show` (the reader reads
 * and clicks fixed links) and honestly chrome (the CTA links are nav, not page content).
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
      name: "Product Landing Microsite",
      description:
        "A dataless product landing microsite — three fixed pages (Home / Features / Pricing) joined by specific contextual cross-links: a call-to-action on one page points at one particular other page, plus back links. Every element is static authored content; the reader lands on Home and moves by clicking a specific authored view→view link (view:multi-nav, chrome, direct). The link graph is asymmetric and authored — not a uniform menu bar (that would be the menu subtype) and not data-selected (no records to pick from). The reader reads the page and clicks fixed links (show, not do).",
    },
  },

  // a1 — the whole app in one intent. The cross-links/nav are NOT their own
  // answer/requirement (DQ-6): a movement wish decomposes into its destination pages;
  // nav is authored later by T10 over the resulting views.
  {
    expect: { templateId: "T2" },
    answer: {
      id: "a1",
      text: "A product landing microsite — three pages (Home, Features, Pricing) joined by specific call-to-action / back links; the reader lands on Home and moves by clicking these specific authored links.",
    },
  },
  // Dataless show: no PDS data; the app presents (the reader reads landing content and
  // clicks fixed links — show, not do).
  { expect: { templateId: "T3", target: "a1" }, answer: { substrate: "non-data", actor: "app" } },
  // Break-down: three distinct fixed pages = three purposes (the #11/#12 fan-out
  // pattern). The CTA/back links are nav, authored by T10 — not page content.
  {
    expect: { templateId: "T3.5", target: "a1" },
    answer: {
      mode: "break-down",
      requirements: [
        { id: "r1", type: "show", description: "show the home / landing page" },
        { id: "r2", type: "show", description: "show the features page" },
        { id: "r3", type: "show", description: "show the pricing page" },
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
    answer: {
      groups: [{ componentId: "c-features", name: "features content", requirementIds: ["r2"] }],
    },
  },
  {
    expect: { templateId: "T15", target: "r3" },
    answer: {
      groups: [{ componentId: "c-pricing", name: "pricing content", requirementIds: ["r3"] }],
    },
  },

  // Realization: static authored content, the #4/DQ-5 contentNodes path — closed kind
  // set, render derived, origin first-party derived. The pages are authored content, not
  // records (honesty guardrail 1: no data type, no collection, no parameterizes — there
  // is no list to pick from, so the links stay chrome).
  {
    expect: { templateId: "T12", target: "c-home" },
    answer: {
      realization: "contentNodes",
      contentNodes: [
        { type: "heading", text: "Meet Acme — ship faster" },
        {
          type: "paragraph",
          text: "Acme is the simplest way to get your product in front of customers. No setup, no fuss — just results. Take a look at what it can do, then see how affordable it is.",
        },
      ],
    },
  },
  {
    expect: { templateId: "T12", target: "c-features" },
    answer: {
      realization: "contentNodes",
      contentNodes: [
        { type: "heading", text: "Features" },
        {
          type: "paragraph",
          text: "Acme gives you one-click publishing, real-time analytics, and a clean editor your whole team can use.",
        },
        {
          type: "paragraph",
          text: "Everything works out of the box — bring your content, and Acme handles the rest.",
        },
      ],
    },
  },
  {
    expect: { templateId: "T12", target: "c-pricing" },
    answer: {
      realization: "contentNodes",
      contentNodes: [
        { type: "heading", text: "Pricing" },
        {
          type: "paragraph",
          text: "Start free and upgrade when you're ready. The Pro plan is a flat monthly rate with no per-seat charges and no surprises.",
        },
      ],
    },
  },

  // Placement: the defer-placement idiom — the last content component's T20 mints the
  // three page views (content only; the nav component doesn't exist yet).
  { expect: { templateId: "T20", target: "c-home" }, answer: { decision: "split", views: [] } },
  { expect: { templateId: "T20", target: "c-features" }, answer: { decision: "split", views: [] } },
  {
    expect: { templateId: "T20", target: "c-pricing" },
    answer: {
      decision: "split",
      views: [
        { id: "v-home", name: "home", componentIds: ["c-home"] },
        { id: "v-features", name: "features", componentIds: ["c-features"] },
        { id: "v-pricing", name: "pricing", componentIds: ["c-pricing"] },
      ],
    },
  },

  // Three views unlock T10. The DIRECT branch (DQ-37): customize — the proposed default
  // is a menu linking all views, and the session authors the asymmetric per-edge link
  // graph instead (honesty guardrail 2: not a uniform bar — Features is reachable from
  // Home but not from Pricing). The engine sets componentType from navControlType (the
  // DQ-45 must-match rule) and derives bindings.viewIds from the links' from/to
  // references in encounter order; landingViewId (v-home — the reader lands on Home)
  // adds nothing new. Labels are explicit — the CTA text differs from the view names.
  {
    expect: { templateId: "T10" },
    answer: {
      decision: "customize",
      componentId: "c-nav",
      name: "cross-links",
      nav: {
        navControlType: "direct",
        landingViewId: "v-home",
        links: [
          { fromViewId: "v-home", toViewId: "v-features", label: "See features" },
          { fromViewId: "v-home", toViewId: "v-pricing", label: "View pricing" },
          { fromViewId: "v-features", toViewId: "v-pricing", label: "See pricing" },
          { fromViewId: "v-features", toViewId: "v-home", label: "Back to home" },
          { fromViewId: "v-pricing", toViewId: "v-home", label: "Back to home" },
        ],
      },
    },
  },
  // T10 leaves c-nav realized but unplaced, so the T20 trigger fires once more at it;
  // the split answer re-supplies every view's full componentIds — c-nav on all three
  // (component reuse; per view it renders only the links whose fromViewId matches),
  // after each page's own content in render order.
  {
    expect: { templateId: "T20", target: "c-nav" },
    answer: {
      decision: "split",
      views: [
        { id: "v-home", name: "home", componentIds: ["c-home", "c-nav"] },
        { id: "v-features", name: "features", componentIds: ["c-features", "c-nav"] },
        { id: "v-pricing", name: "pricing", componentIds: ["c-pricing", "c-nav"] },
      ],
    },
  },
];

describe("replay #13 — product landing microsite (direct cross-links)", () => {
  it("replays to quiescence and matches the committed fixture in full", () => {
    const { emitted, expected } = replayFixture("13-landing-cross-links", script);
    expect(emitted).toEqual(expected);
  });
});
