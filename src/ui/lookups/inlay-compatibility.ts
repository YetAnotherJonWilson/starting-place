/**
 * Compatible first (`builder/ui-spec.md` § 2 item 4, the idea from the old builder's Inlay
 * component picker): components whose declared "accepts" names the data type's published
 * NSID are listed first; the rest are flagged incompatible, behind a "show incompatible"
 * toggle. A type with no published name yet has nothing compatible, so the toggle starts on.
 */

import type { InlayComponentEntry } from "./inlay-components";

export interface CompatibilityOrder {
  compatible: InlayComponentEntry[];
  incompatible: InlayComponentEntry[];
  /** Whether the "show incompatible" toggle starts on. */
  showIncompatibleAtStart: boolean;
}

/**
 * Exact NSID equality, as the old picker had it. Like the old picker, only template-bodied
 * components are offered: a primitive (no body) or unknown body is left out of both lists.
 */
export function orderByCompatibility(
  components: readonly InlayComponentEntry[],
  publishedNsid: string | null,
): CompatibilityOrder {
  const compatible: InlayComponentEntry[] = [];
  const incompatible: InlayComponentEntry[] = [];
  for (const c of components) {
    if (c.bodyType !== "template") continue;
    if (publishedNsid !== null && c.acceptsCollections.includes(publishedNsid)) compatible.push(c);
    else incompatible.push(c);
  }
  return { compatible, incompatible, showIncompatibleAtStart: publishedNsid === null };
}
