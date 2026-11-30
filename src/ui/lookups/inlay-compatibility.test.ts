import { describe, expect, it } from "vitest";
import type { InlayComponentEntry } from "./inlay-components";
import { orderByCompatibility } from "./inlay-compatibility";

function component(nsid: string, accepts: string[], bodyType: InlayComponentEntry["bodyType"] = "template"): InlayComponentEntry {
  return {
    uri: `at://did:plc:a/at.inlay.component/${nsid}`,
    nsid,
    author: { handle: "a.test", did: "did:plc:a" },
    bodyType,
    acceptsCollections: accepts,
    acceptsPrimitives: [],
    raw: {},
  };
}

const card = component("x.recipe.Card", ["com.example.recipe"]);
const profile = component("x.profile.Header", ["app.bsky.actor.profile"]);
const any = component("x.any.Box", []);
const primitive = component("org.atsui.Text", ["com.example.recipe"], "primitive");

describe("orderByCompatibility", () => {
  it("puts components that accept the NSID first and flags the rest incompatible", () => {
    const order = orderByCompatibility([profile, card, any], "com.example.recipe");
    expect(order.compatible).toEqual([card]);
    expect(order.incompatible).toEqual([profile, any]);
    expect(order.showIncompatibleAtStart).toBe(false);
  });

  it("marks nothing compatible for a type with no published name, and starts the toggle on", () => {
    const order = orderByCompatibility([profile, card], null);
    expect(order.compatible).toEqual([]);
    expect(order.incompatible).toEqual([profile, card]);
    expect(order.showIncompatibleAtStart).toBe(true);
  });

  it("matches the NSID exactly", () => {
    expect(orderByCompatibility([card], "com.example.Recipe").compatible).toEqual([]);
  });

  it("offers only template-bodied components", () => {
    const order = orderByCompatibility([primitive, card], "com.example.recipe");
    expect(order.compatible).toEqual([card]);
    expect(order.incompatible).toEqual([]);
  });
});
