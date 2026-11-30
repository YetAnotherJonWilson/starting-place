import { article } from "../engine/names";
import { checkAnswer } from "../engine/answer-checks";
import type { ExternalIdField } from "../types/appspec";
import type { RepeatItem } from "./cards";
import { addingFieldTitle, besideType, typeAndField } from "./data-cards";
import { type Template } from "./support";

export interface T9ExternalIdAnswer {
  /** Authority namespaces (e.g. tmdb, isbn, musicbrainz); may be empty — "any authority". */
  authorities?: string[];
}

/**
 * T9-external-id — Author a canonical external-catalog reference (`external-id`).
 *
 * The convergence key an appview groups by (DQ-25): records agree on a shared external
 * entity by citing a canonical id — an `{authority, value}` pair — from an existing catalog.
 * The framework names no catalog (authority-agnostic, open-bottom). Which authority is valid
 * per record is app-level validation; the lookup mechanism is implementation.
 *
 * Queued-only: T9 creates the field with `authorities` absent, and absent already means
 * "any authority" — so pending-vs-authored is not distinguishable from the document; this
 * step fires only via T9's routing.
 */
export const t9externalId: Template<T9ExternalIdAnswer> = {
  id: "T9-external-id",
  title: "Author a canonical external-catalog reference (external-id)",
  grounding: "grounded — decisions.md 2026-06-13 / DQ-25",
  trigger: () => [],
  queuedOnly: true,
  prompt: "Which external catalogs can identify this? Name each authority (e.g. tmdb, isbn, musicbrainz).",
  responseMode: "free-text",
  // No drawing (`notes/experiment-log.md` entry 3): a repeating one-line entry, which may be
  // left empty ("any catalog").
  run: ({ doc, target }, sofar) => {
    const given = sofar[0]?.authorities;
    if (Array.isArray(given)) {
      const authorities = (given as RepeatItem[]).map((item) => item.authority ?? "");
      return { done: authorities.length > 0 ? { authorities } : {} };
    }
    const { type, field } = typeAndField(doc, target);
    return {
      card: {
        step: "catalogs",
        title: addingFieldTitle(type?.name ?? ""),
        counter: "Catalogs",
        prompt: `Which outside catalogs can identify ${article(field)} “${field}”?`,
        explanation:
          "Name each catalog, such as tmdb for films or isbn for books. Two records that cite the same entry are about the same thing. Leave it empty to take any catalog.",
        controls: [
          {
            kind: "repeat",
            key: "authorities",
            listLabel: "Catalogs so far",
            rows: [
              {
                id: "authority",
                header: "Add a catalog",
                fields: [{ kind: "line", key: "authority", label: "A catalog" }],
                addLabel: "Add",
                itemNote: "",
              },
            ],
            done: { label: "No more catalogs", min: 0 },
          },
        ],
        button: "Next",
        place: besideType(doc, type?.id),
      },
    };
  },
  // No required key: `{}` is accepted; `authorities` is checked only when it is there (ruled 2026-11-26).
  checks: (_doc, _session, answer) =>
    checkAnswer(answer, (a) => {
      a.texts("authorities", true);
    }),
  mutate: (doc, _session, a, target) => {
    if (target === undefined || a.authorities === undefined || a.authorities.length === 0) return;
    const [typeId, fieldName] = target.split(".");
    const t = (doc.dataTypes ?? []).find((dt) => dt.id === typeId);
    const f = t?.fields.find((fl): fl is ExternalIdField => fl.name === fieldName && fl.type === "external-id");
    if (f) f.authorities = a.authorities;
  },
  queues: () => ["T9"],
  mayQueue: ["T9"],
  notes: [
    "For an internal entity you own, use reference-to-<type>; for a bare link with no identity role, a plain text/URL field — the framing names all three routes.",
  ],
};
