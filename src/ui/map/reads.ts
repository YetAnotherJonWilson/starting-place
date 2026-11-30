/**
 * How a declared read shows on the map (no ruled drawing: `notes/stage1-inventory.md` § 5.6,
 * in appspec-design). The minimum: a small line on each data type card a read returns,
 * saying which requirement reads it and from where, and, when the records come from
 * everyone on the network or from an outside service, the name of the container the type
 * sits in. The Data region's drawing calls these two (`./data.ts`).
 */

import type { EngineSnapshot } from "../../engine/engine";
import type { Read } from "../../types/appspec";

type Doc = EngineSnapshot["doc"];

function returned(rd: Read): string[] {
  if (rd.returns === undefined) return [];
  return "dataTypeIds" in rd.returns ? rd.returns.dataTypeIds : [rd.returns.dataTypeId];
}

/** Where a read's records come from, in a few words. */
function fromWords(rd: Read): string {
  if (rd.derived === true) return "worked out from other data";
  if (rd.answeredBy?.contract === "external") return "from an outside service";
  if (rd.from === "network") return "from everyone on the network";
  if (rd.from !== undefined && rd.from !== "self") return "from a set of people";
  return "from this person’s own";
}

/**
 * The lines under a data type's card, one per read that returns it: “read by “<requirement>”
 * · from everyone on the network”, or the read's own name when no requirement is tied to it.
 */
export function readLines(doc: Doc, typeId: string): string[] {
  return (doc.reads ?? [])
    .filter((rd) => returned(rd).includes(typeId))
    .map((rd) => {
      const by = doc.requirements.filter((r) => (r.readIds ?? []).includes(rd.id)).map((r) => `“${r.description}”`);
      const who = by.length > 0 ? `read by ${by.join(" and ")}` : `read ${rd.name !== undefined ? `“${rd.name}”` : ""}`.trim();
      return `${who} · ${fromWords(rd)}`;
    });
}

/** The container of a type gathered from everyone on the network. */
export const GATHERED = "Gathered from the network";

/**
 * The container a data type sits in when its records are gathered from elsewhere: the outside
 * service's DID (or “An outside service”), or “Gathered from the network”. A type the app
 * writes stays where it is written, the person's own repo: `undefined`.
 */
export function readContainer(doc: Doc, typeId: string): string | undefined {
  const written = doc.requirements.some((r) => r.type === "do-data" && (r.dataTypeIds ?? []).includes(typeId));
  if (written) return undefined;
  const reads = (doc.reads ?? []).filter((rd) => returned(rd).includes(typeId) && rd.derived !== true);
  const outside = reads.find((rd) => rd.answeredBy?.contract === "external");
  if (outside !== undefined) return outside.answeredBy?.servedBy ?? "An outside service";
  if (reads.some((rd) => rd.from === "network")) return GATHERED;
  return undefined;
}
