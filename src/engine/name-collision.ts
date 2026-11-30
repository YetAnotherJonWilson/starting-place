/**
 * The two name-collision functions carried from the old wizard's data panel
 * (`src/app/views/panels/DataPanel.ts`), reworked as `builder/ui-spec.md` § 3 item 8,
 * "The carried functions", rules (in appspec-design). Both are pure and read the AppSpec's
 * data types.
 */

import type { DataType } from "../types/appspec";
import { sameName } from "./names";

/**
 * The data type that has already adopted the published lexicon `nsid`, or undefined when
 * none has. The type with id `currentTypeId` is left out, so adopting again onto the same
 * type is not a duplicate.
 */
export function findDuplicateNsidAdoption<T extends Pick<DataType, "id" | "lexicon">>(
  nsid: string,
  currentTypeId: string,
  dataTypes: ReadonlyArray<T>,
): T | undefined {
  return dataTypes.find((t) => t.id !== currentTypeId && t.lexicon?.nsid === nsid);
}

/** A name segment as lowercase words: "listItem" becomes "list item". */
function asWords(segment: string): string {
  return segment
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[^a-zA-Z0-9]+/g, " ")
    .trim()
    .toLowerCase();
}

/**
 * The name to propose for a newly adopted lexicon (`notes/wizard-flow.md`, T6,
 * "Proposed name").
 *
 * - When no other data type has the last segment's name (the name rule), the proposal is
 *   the last segment unchanged.
 * - Otherwise it is the second-to-last segment and the last, as words: "feed post".
 * - `needsPrompt` is true when that proposal is in use too, so the person must choose.
 *
 * No other data type is renamed, and nothing is changed here.
 */
export function resolveNameCollision(
  lastSegment: string,
  newNsid: string,
  newTypeId: string,
  dataTypes: ReadonlyArray<Pick<DataType, "id" | "name">>,
): { candidateName: string; needsPrompt: boolean } {
  const others = dataTypes.filter((t) => t.id !== newTypeId);
  if (!others.some((t) => sameName(t.name, lastSegment))) {
    return { candidateName: lastSegment, needsPrompt: false };
  }
  const parts = newNsid.split(".");
  const prefix = parts.length >= 2 ? (parts[parts.length - 2] ?? "") : "";
  const candidateName = prefix !== "" ? `${asWords(prefix)} ${asWords(lastSegment)}` : lastSegment;
  return { candidateName, needsPrompt: others.some((t) => sameName(t.name, candidateName)) };
}
