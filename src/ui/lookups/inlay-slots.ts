/**
 * An Inlay component's slots, read from its definition (the `at.inlay.component` record as
 * fetched): the holes a builder fills when the component is chosen (DQ-49; `builder/ui-spec.md`
 * § 3 item 6 hands the definition in with the answer).
 *
 * A record declares no slot list of its own. Its template body takes the component's props
 * through `at.inlay.Binding` elements whose path is `["props", <name>]`; each such prop, other
 * than the view prop (which receives the record the component shows), is a slot. Where the
 * binding stands says what the slot takes: an entry of a list of elements takes an ordered
 * list of components; the whole of a `children` or `content` prop takes one component; any
 * other place takes a plain value.
 *
 * The same walk notes which fields of the shown record the template reads (a binding path
 * starting `record`), so the wizard need not ask for them (experiment-log entry 49).
 */

import type { InlayDefinition, InlaySlot } from "../../templates";
import { isPlainObject } from "./fetch";

const ELEMENT_PROPS = new Set(["children", "content"]);

export function inlayDefinitionOf(raw: Record<string, unknown>): InlayDefinition {
  const view = isPlainObject(raw.view) ? raw.view : undefined;
  const viewProp = typeof view?.prop === "string" ? view.prop : undefined;
  const body = isPlainObject(raw.body) ? raw.body : undefined;
  const slots: InlaySlot[] = [];
  const recordFields: string[] = [];
  const readField = (name: unknown): void => {
    if (typeof name === "string" && name !== "" && !name.startsWith("$") && !recordFields.includes(name)) recordFields.push(name);
  };

  const visit = (node: unknown, place: InlaySlot["takes"]): void => {
    if (Array.isArray(node)) {
      for (const entry of node) visit(entry, "components");
      return;
    }
    if (!isPlainObject(node)) return;
    if (node.type === "at.inlay.Binding") {
      const props = isPlainObject(node.props) ? node.props : {};
      const path = Array.isArray(props.path) ? props.path : [];
      const name = path[1];
      // A field of the record shown: ["record", field, …], or through the view prop, [“props”, view, field, …].
      if (path[0] === "record") readField(name);
      if (path[0] === "props" && name === viewProp && path.length >= 3) readField(path[2]);
      if (path.length === 2 && path[0] === "props" && typeof name === "string" && name !== viewProp && !slots.some((s) => s.name === name)) {
        slots.push({ name, takes: place });
      }
      return;
    }
    for (const [key, value] of Object.entries(node)) {
      visit(value, ELEMENT_PROPS.has(key) && !Array.isArray(value) ? "one-component" : "value");
    }
  };
  visit(body?.node, "value");
  return recordFields.length > 0 ? { slots, recordFields } : { slots };
}
