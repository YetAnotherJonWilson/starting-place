import { article } from "../engine/names";
import { checkAnswer } from "../engine/answer-checks";
import { besideType } from "./data-cards";
import { clientMergedTypeIds, offeredValueProblems, type Choice, type Template } from "./support";

export interface T14Answer {
  /** "Yes — they can each see and update each other's via merge" vs "No — each user's stays separate". */
  collaborate: boolean;
}

/** The two choices offered; the answer holds one of them. */
const T14_CHOICES: Choice[] = [
  { value: { collaborate: true }, label: "yes — they can each see and update each other's via merge" },
  { value: { collaborate: false }, label: "no — each user's stays separate" },
];

/**
 * T14 — Set the data type's merge identity.
 *
 * TRIAL (reads refactor, point 5): the trigger is STRUCTURAL now — a type the app
 * writes (a do-data requirement carries it) that some read draws from beyond `self`
 * (a `reads[]` entry with `from` set/network returning it, or a derivation corpus entry
 * naming it beyond self) — instead of the deleted `topology:"multi-writer-merge"` enum
 * value. A read answered by an EXTERNAL contract is exempt (trial-review rider 1,
 * 2026-09-03): the client merges nothing it did not fetch itself — the composer's Post,
 * read only through Bluesky's API, is never asked. Grocery items answer yes ("same logical thing" — system-id); reviews/ratings
 * aggregated across everyone answer no ("each record distinct" — per-record), a question
 * the old flow never put to them.
 *
 * One-step closed template (subtractive identity, 2026-05-30 — unchanged). Yes ⇒
 * `mergeIdentity:"system-id"` and the framework AUTO-ADDS the reserved
 * `{name:"id", type:"id", required:true}` field — the user sees it appear, never authors
 * its values. No ⇒ `mergeIdentity:"per-record"`.
 */
export const t14: Template<T14Answer> = {
  id: "T14",
  title: "Set the data type's merge identity",
  grounding:
    "grounded — decisions.md 2026-05-28 / DQ-9; collapsed to one step 2026-05-30; TRIAL structural trigger per the reads refactor (2026-09-01, point 5); external contracts exempt (trial review 2026-09-03, rider 1)",
  trigger: (doc) => {
    const merged = clientMergedTypeIds(doc);
    return (doc.dataTypes ?? [])
      .filter((t) => t.mergeIdentity === undefined && merged.has(t.id))
      .map((t) => ({ target: t.id }));
  },
  prompt:
    "If two users each have a <Type Name>, should they be able to collaborate on the same <Type Name> — see each other's via merge, update each other's, mark each other's done/removed?",
  responseMode: "closed-choice",
  options: { kind: "static", choices: T14_CHOICES },
  // No drawing (`notes/experiment-log.md` entry 3): two rows, beside the data type; the
  // collaboration consequence is the Yes row's disclosure, shown once it is picked and not
  // gating (§ 1 item 15; the flow's transparency note).
  run: ({ doc, target }, sofar) => {
    const collaborate = sofar[0]?.collaborate;
    if (typeof collaborate === "boolean") return { done: { collaborate } };
    const name = (doc.dataTypes ?? []).find((t) => t.id === target)?.name ?? "";
    return {
      card: {
        step: "working-together",
        title: "Working together on records",
        counter: "Working together",
        prompt: `When two people each have ${article(name)} ${name}, can they work on the same one?`,
        explanation: `Other people’s ${name} records reach this app, so the app has to know whether a record is shared or each person’s own.`,
        controls: [
          {
            kind: "choice",
            key: "collaborate",
            sections: [
              {
                options: [
                  {
                    label: "Yes, they work on the same ones",
                    secondLine: "each sees and changes the others’",
                    value: true,
                    disclosure: `Two people can change the same ${name}: when one marks it done or removes it, that is what both see. Two people who each add ${article(name)} ${name} with the same name still make two; the app can show matches as they add.`,
                  },
                  { label: "No, each person’s stay separate", secondLine: "each record belongs to the one who made it", value: false },
                ],
              },
            ],
          },
        ],
        button: "Next",
        place: besideType(doc, target),
      },
    };
  },
  checks: (_doc, _session, answer) => [...checkAnswer(answer, () => {}), ...offeredValueProblems(answer, T14_CHOICES)],
  mutate: (doc, _session, a, target) => {
    const t = (doc.dataTypes ?? []).find((dt) => dt.id === target);
    if (!t) return;
    if (a.collaborate) {
      t.mergeIdentity = "system-id";
      if (!t.fields.some((f) => f.type === "id")) {
        t.fields.push({ name: "id", type: "id", required: true });
      }
    } else {
      t.mergeIdentity = "per-record";
    }
  },
  queues: () => [],
  mayQueue: [],
  notes: [
    "Transparency notes (system-id case): the collaboration semantic and same-name distinctness are surfaced plainly — disclosure, not gated. Duplicate-detection UX is app-level (meta-pattern).",
    "Fires the moment the structural condition first holds — typically right after T13/T16 mint the beyond-self read, so the identity question follows the READ that shares the type, not the type's creation (a deliberate re-seating; the reads refactor's decomposition).",
    "Not asked for unwritten types (someone else's network data has someone else's identity semantics), for types only ever read from self (nothing merges), or for types whose only beyond-self reads an EXTERNAL contract answers (rider 1: the client fetches no copies to reconcile — the composer's Post).",
  ],
};
