import { describe, expect, it } from "vitest";
import { inlayDefinitionOf } from "./inlay-slots";

const binding = (name: string, ...more: string[]) => ({ $: "$", type: "at.inlay.Binding", props: { path: ["props", name, ...more] } });
const element = (type: string, props: Record<string, unknown>) => ({ $: "$", type, props });

describe("inlayDefinitionOf", () => {
  it("a component that binds only its view prop has no slots (as today's published components do)", () => {
    const raw = {
      body: { $type: "at.inlay.component#bodyTemplate", node: element("org.atsui.Stack", { children: [element("mov.danabra.ProfileHeader", { uri: binding("uri") })] }) },
      view: { prop: "uri", accepts: [{ $type: "at.inlay.component#viewRecord", collection: "app.bsky.actor.profile" }] },
    };
    expect(inlayDefinitionOf(raw)).toEqual({ slots: [] });
  });

  it("each other bound prop is a slot: in a list of elements, as a children or content prop, or a value", () => {
    const raw = {
      body: {
        node: element("org.atsui.Stack", {
          children: [
            element("org.atsui.Title", { children: [binding("title")] }),
            element("org.atsui.Tabs", {
              items: [
                { key: "a", label: binding("firstLabel"), content: binding("first") },
                { key: "b", label: "Second", content: element("org.atsui.Stack", { children: [binding("second"), binding("second")] }) },
              ],
            }),
            element("org.atsui.Caption", { text: binding("caption") }),
            element("org.atsui.Box", { children: binding("aside") }),
            element("org.atsui.Caption", { text: binding("uri", "$did") }),
          ],
        }),
      },
    };
    expect(inlayDefinitionOf(raw)).toEqual({
      slots: [
        { name: "title", takes: "components" },
        { name: "firstLabel", takes: "value" },
        { name: "first", takes: "one-component" },
        { name: "second", takes: "components" },
        { name: "caption", takes: "value" },
        { name: "aside", takes: "one-component" },
      ],
    });
  });

  it("a record with no body has no slots", () => {
    expect(inlayDefinitionOf({})).toEqual({ slots: [] });
  });
  it("the fields of the shown record its template reads, from record paths and through the view prop, once each; special segments left out", () => {
    const record = (...path: string[]) => ({ $: "$", type: "at.inlay.Binding", props: { path: ["record", ...path] } });
    const raw = {
      body: {
        node: element("org.atsui.Stack", {
          children: [
            element("org.atsui.Avatar", { src: record("avatar"), did: binding("uri", "$did") }),
            element("org.atsui.Title", { children: [record("displayName")] }),
            element("org.atsui.Text", { children: [binding("uri", "description")] }),
            element("org.atsui.Caption", { text: record("displayName") }),
          ],
        }),
      },
      view: { prop: "uri" },
    };
    expect(inlayDefinitionOf(raw)).toEqual({ slots: [], recordFields: ["avatar", "displayName", "description"] });
  });
});
