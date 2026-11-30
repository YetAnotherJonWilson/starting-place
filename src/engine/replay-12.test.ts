/**
 * Milestone 5 (C4 step 3): replay fixture #12 — guided walkthrough — through the real
 * engine and compare the emission to the committed `.appspec.json`.
 *
 * #12 is #11's chrome-nav shape on the sibling branch: four fixed steps (a pour-over
 * how-to) the reader moves through one at a time with Next/Back, deliberately dataless so
 * the nav subtype is the only thing under test. It first-exercises:
 *   - the T10 FORWARD-BACK branch (DQ-37, authored-ahead at #11): `customize` (the
 *     proposed default is a menu; the session picks the sequence instead) creates the nav
 *     component whole — `componentType:"forward-back"` set by the must-match rule
 *     (DQ-45), `bindings.viewIds` derived from `pageOrder` order (landingViewId adds
 *     nothing new), and the discriminated `bindings.nav` with `pageOrder` + explicit
 *     `landingViewId`; `prevLabel`/`nextLabel` omitted = framework-default Back/Next.
 * Everything else is settled machinery: the dataless contentNodes tail (#11 — each show's
 * T5 queues its T15 directly, no T6 anywhere), the defer-placement idiom (c-step4's T20
 * mints the four views), and the nav-placement T20 re-fire (c-nav lands realized but
 * unplaced; its split re-supplies all four views' full componentIds — the incidental
 * component reuse). The steps stay honestly `show` (the app presents the how-to; the
 * doing is off-app) and honestly chrome (fixed authored sequence, no data to select).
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
      name: "Guided Walkthrough",
      description:
        "A dataless guided walkthrough — four fixed steps (a four-step how-to guide) the reader moves through one at a time with Next/Back, starting at step 1. Every element is static authored content; movement is by Next/Back over a fixed authored sequence, not by selecting a data record (view:multi-nav, chrome, forward-back). A how-to describes real-world actions but the app only presents them (show, not do).",
    },
  },

  // a1 — the whole app in one intent. The sequence/nav is NOT its own answer/requirement
  // (DQ-6): a movement wish decomposes into its destination steps; nav is authored later
  // by T10 over the resulting views.
  {
    expect: { templateId: "T2" },
    answer: {
      id: "a1",
      text: "A guided walkthrough — a short sequence of fixed pages (steps) the reader moves through one at a time with Next / Back buttons, starting at the first step.",
    },
  },
  // Dataless show: no PDS data; the app presents (the how-to describes real-world
  // actions but the doing happens off-app — imperative phrasing doesn't drift to `do`).
  { expect: { templateId: "T3", target: "a1" }, answer: { substrate: "non-data", actor: "app" } },
  // Break-down: four distinct fixed steps = four purposes (the #11 fan-out pattern).
  {
    expect: { templateId: "T3.5", target: "a1" },
    answer: {
      mode: "break-down",
      requirements: [
        { id: "r1", type: "show", description: "show step 1 (welcome / overview)" },
        { id: "r2", type: "show", description: "show step 2 (first part of the how-to)" },
        { id: "r3", type: "show", description: "show step 3 (second part of the how-to)" },
        { id: "r4", type: "show", description: "show step 4 (wrap-up)" },
      ],
    },
  },
  // a1's chain-drain re-offer (DQ-61), answered "that's everything": the exit lets the
  // invariant-6-deferred grouping dispatch (each show's T5 queued its T15 directly).
  { expect: { templateId: "T2" }, answer: { done: true } },

  // Formation: one content component per step requirement (T15 default one-per-req).
  {
    expect: { templateId: "T15", target: "r1" },
    answer: { groups: [{ componentId: "c-step1", name: "step 1 content", requirementIds: ["r1"] }] },
  },
  {
    expect: { templateId: "T15", target: "r2" },
    answer: { groups: [{ componentId: "c-step2", name: "step 2 content", requirementIds: ["r2"] }] },
  },
  {
    expect: { templateId: "T15", target: "r3" },
    answer: { groups: [{ componentId: "c-step3", name: "step 3 content", requirementIds: ["r3"] }] },
  },
  {
    expect: { templateId: "T15", target: "r4" },
    answer: { groups: [{ componentId: "c-step4", name: "step 4 content", requirementIds: ["r4"] }] },
  },

  // Realization: static authored content, the #4/DQ-5 contentNodes path — closed kind
  // set, render derived, origin first-party derived. The steps are authored content, not
  // records (the honesty guardrail: no data type, no collection, no parameterizes).
  {
    expect: { templateId: "T12", target: "c-step1" },
    answer: {
      realization: "contentNodes",
      contentNodes: [
        { type: "heading", text: "Welcome" },
        {
          type: "paragraph",
          text: "This short guide walks you through making a great cup of pour-over coffee. Tap Next to begin, and use Back any time to revisit a step.",
        },
      ],
    },
  },
  {
    expect: { templateId: "T12", target: "c-step2" },
    answer: {
      realization: "contentNodes",
      contentNodes: [
        { type: "heading", text: "Step 1 — Heat and rinse" },
        {
          type: "paragraph",
          text: "Heat your water to about 200°F (just off the boil). Place a filter in the dripper and rinse it with hot water to remove any paper taste, then discard the rinse water.",
        },
        {
          type: "image",
          src: "assets/pour-over-rinse.jpg",
          alt: "Rinsing a paper filter in a pour-over dripper",
        },
      ],
    },
  },
  {
    expect: { templateId: "T12", target: "c-step3" },
    answer: {
      realization: "contentNodes",
      contentNodes: [
        { type: "heading", text: "Step 2 — Bloom and pour" },
        {
          type: "paragraph",
          text: "Add your ground coffee and pour just enough water to wet all the grounds. Wait 30 seconds for the bloom.",
        },
        {
          type: "paragraph",
          text: "Then pour the rest of the water in slow, steady circles, keeping the water level even until you reach your target weight.",
        },
      ],
    },
  },
  {
    expect: { templateId: "T12", target: "c-step4" },
    answer: {
      realization: "contentNodes",
      contentNodes: [
        { type: "heading", text: "Enjoy" },
        {
          type: "paragraph",
          text: "Give it a gentle swirl, let it settle for a moment, and enjoy. That's the whole guide — thanks for following along.",
        },
      ],
    },
  },

  // Placement: the defer-placement idiom — the last content component's T20 mints the
  // four step views (content only; the nav component doesn't exist yet).
  { expect: { templateId: "T20", target: "c-step1" }, answer: { decision: "split", views: [] } },
  { expect: { templateId: "T20", target: "c-step2" }, answer: { decision: "split", views: [] } },
  { expect: { templateId: "T20", target: "c-step3" }, answer: { decision: "split", views: [] } },
  {
    expect: { templateId: "T20", target: "c-step4" },
    answer: {
      decision: "split",
      views: [
        { id: "v-step1", name: "step 1", componentIds: ["c-step1"] },
        { id: "v-step2", name: "step 2", componentIds: ["c-step2"] },
        { id: "v-step3", name: "step 3", componentIds: ["c-step3"] },
        { id: "v-step4", name: "step 4", componentIds: ["c-step4"] },
      ],
    },
  },

  // Four views unlock T10. The FORWARD-BACK branch (DQ-37): customize — the proposed
  // default is a menu linking all views, and the session picks the fixed sequence
  // instead. The engine sets componentType from navControlType (the DQ-45 must-match
  // rule) and derives bindings.viewIds from pageOrder; landingViewId is explicit
  // (matches pageOrder[0] — start at step 1); prevLabel/nextLabel omitted = framework
  // defaults (Back / Next).
  {
    expect: { templateId: "T10" },
    answer: {
      decision: "customize",
      componentId: "c-nav",
      name: "walkthrough sequence",
      nav: {
        navControlType: "forward-back",
        pageOrder: ["v-step1", "v-step2", "v-step3", "v-step4"],
        landingViewId: "v-step1",
      },
    },
  },
  // T10 leaves c-nav realized but unplaced, so the T20 trigger fires once more at it;
  // the split answer re-supplies every view's full componentIds — c-nav on all four
  // (component reuse), after each step's own content in render order.
  {
    expect: { templateId: "T20", target: "c-nav" },
    answer: {
      decision: "split",
      views: [
        { id: "v-step1", name: "step 1", componentIds: ["c-step1", "c-nav"] },
        { id: "v-step2", name: "step 2", componentIds: ["c-step2", "c-nav"] },
        { id: "v-step3", name: "step 3", componentIds: ["c-step3", "c-nav"] },
        { id: "v-step4", name: "step 4", componentIds: ["c-step4", "c-nav"] },
      ],
    },
  },
];

describe("replay #12 — guided walkthrough", () => {
  it("replays to quiescence and matches the committed fixture in full", () => {
    const { emitted, expected } = replayFixture("12-guided-walkthrough", script);
    expect(emitted).toEqual(expected);
  });
});
