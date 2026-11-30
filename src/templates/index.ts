/**
 * The template catalog — all 26 modules (T0–T20 incl. T3.5 and the four T9 sub-templates),
 * transcribed from `notes/wizard-flow.md` (canonical, in appspec-design).
 *
 * The catalog is data: the worklist engine that evaluates triggers after every mutation and
 * dispatches invocations is step 3. `evaluateTriggers` is the one shared helper both the
 * future engine and the fixture conformance test need.
 */

import type { AnyTemplate, SessionState, TemplateId, TriggerHit, WorkingAppSpec } from "./support";
import { t0 } from "./t0-fit-framing";
import { t1 } from "./t1-archetype";
import { t2 } from "./t2-intent";
import { t3 } from "./t3-classify";
import { t35 } from "./t3-5-granularity";
import { t4 } from "./t4-user-action";
import { t5 } from "./t5-display";
import { t6 } from "./t6-attach-data";
import { t7 } from "./t7-cardinality";
import { t8 } from "./t8-name";
import { t9 } from "./t9-field";
import { t9enum } from "./t9-enum";
import { t9media } from "./t9-media";
import { t9object } from "./t9-object";
import { t9externalId } from "./t9-external-id";
import { t10 } from "./t10-nav";
import { t11 } from "./t11-parameterizes";
import { t12 } from "./t12-realization";
import { t13 } from "./t13-read-set";
import { t14 } from "./t14-merge-identity";
import { t15 } from "./t15-group";
import { t16 } from "./t16-read-declaration";
import { t17 } from "./t17-origin";
import { t18 } from "./t18-conflict-review";
import { t19 } from "./t19-generation-gate";
import { t20 } from "./t20-views";

export const catalog: AnyTemplate[] = [
  t0, t1, t2, t3, t35, t4, t5, t6, t7, t8,
  t9, t9enum, t9media, t9object, t9externalId,
  t10, t11, t12, t13, t14, t15, t16, t17, t18, t19, t20,
];

export const catalogById: ReadonlyMap<TemplateId, AnyTemplate> = new Map(
  catalog.map((t) => [t.id, t]),
);

export interface PendingInvocation {
  templateId: TemplateId;
  hit: TriggerHit;
}

/** Run every template's trigger over the document — the raw material of the worklist. */
export function evaluateTriggers(doc: WorkingAppSpec, session: SessionState): PendingInvocation[] {
  const pending: PendingInvocation[] = [];
  for (const t of catalog) {
    for (const hit of t.trigger(doc, session)) {
      pending.push({ templateId: t.id, hit });
    }
  }
  return pending;
}

export * from "./support";
export * from "./cards";
export * from "./finished";
export * from "./screen-sizes";
