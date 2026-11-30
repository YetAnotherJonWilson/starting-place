import { checkAnswer } from "../engine/answer-checks";
import { addingFieldTitle, besideType } from "./data-cards";
import { offeredValueProblems, type Choice, type Template } from "./support";

export type T9MediaAnswer =
  | { storage: "upload"; accept?: string[]; maxSize?: number }
  | { storage: "external-link" };

/** The two choices offered; the answer holds one of them. */
const T9_MEDIA_CHOICES: Choice[] = [
  { value: { storage: "upload" }, label: "upload into the app" },
  { value: { storage: "external-link" }, label: "link externally (URL)" },
];

/**
 * T9-media — Choose how a media/file field is stored: upload (blob) or external link (URL).
 *
 * Upload ⇒ `blob` (+ optional `accept` MIME-globs, optional `maxSize`); external link ⇒ a
 * plain `text` field holding the URL — no structural media mark is stored (accepted
 * tradeoff, DQ-16; the routing is authoring-time only). Until this answer no field kind
 * exists, so the pending field rides session state (`session.pendingField`).
 */
export const t9media: Template<T9MediaAnswer> = {
  id: "T9-media",
  title: "Media/file storage: upload (blob) or external link (URL)",
  grounding: "grounded — decisions.md 2026-06-01 / DQ-16",
  trigger: (_doc, session) => (session.pendingField !== undefined ? [{ target: session.pendingField.name }] : []),
  prompt: "How is this file/media stored — uploaded into the app, or linked from somewhere else by URL?",
  responseMode: "closed-choice",
  options: { kind: "static", choices: T9_MEDIA_CHOICES },
  // No drawing (`notes/experiment-log.md` entry 3): two rows, beside the data type. The
  // upload's file kinds and size limit are left for later; the answer leaves them absent.
  run: ({ doc, session }, sofar) => {
    const storage = sofar[0]?.storage;
    if (storage === "upload" || storage === "external-link") return { done: { storage } };
    const pending = session.pendingField;
    const type = (doc.dataTypes ?? []).find((t) => t.id === pending?.dataTypeId);
    return {
      card: {
        step: "storage",
        title: addingFieldTitle(type?.name ?? ""),
        counter: "File or link",
        prompt: `Is “${pending?.name ?? ""}” a file uploaded into the app, or a link to one somewhere else?`,
        explanation: "An uploaded file is kept with the record. A link is a web address that points to the file where it already is.",
        controls: [
          {
            kind: "choice",
            key: "storage",
            sections: [
              {
                options: [
                  { label: "Uploaded into the app", secondLine: "a picture, a recording, a document", value: "upload" },
                  { label: "A link to it", secondLine: "a web address", value: "external-link" },
                ],
              },
            ],
          },
        ],
        button: "Next",
        place: besideType(doc, type?.id),
      },
    };
  },
  checks: (_doc, _session, answer) => [
    ...checkAnswer(answer, (a) => {
      if (a.value("storage") === "upload") {
        a.texts("accept", true);
        a.number("maxSize", true);
      }
    }),
    ...offeredValueProblems(answer, T9_MEDIA_CHOICES),
  ],
  mutate: (doc, session, a) => {
    const pending = session.pendingField;
    if (!pending) return;
    const t = (doc.dataTypes ?? []).find((dt) => dt.id === pending.dataTypeId);
    if (t) {
      if (a.storage === "upload") {
        t.fields.push({
          name: pending.name,
          type: "blob",
          required: pending.required,
          ...(a.accept !== undefined ? { accept: a.accept } : {}),
          ...(a.maxSize !== undefined ? { maxSize: a.maxSize } : {}),
        });
      } else {
        t.fields.push({ name: pending.name, type: "text", required: pending.required });
      }
    }
    delete session.pendingField;
  },
  queues: () => ["T9"],
  mayQueue: ["T9"],
};
