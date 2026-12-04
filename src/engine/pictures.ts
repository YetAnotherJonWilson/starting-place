/**
 * Which file fields can hold a picture (`notes/build-log.md` entry 64, in appspec-design): a
 * `blob` field with no `accept` list, or one whose list takes an image type (`image/*`,
 * `image/png`, `*\/*`). The image and gallery components show such a field.
 */

/** Whether a field, typed or as read from a document, is a file field that can hold a picture. */
export function holdsPicture(field: { type?: unknown; accept?: unknown } | undefined): boolean {
  if (field === undefined || field.type !== "blob") return false;
  if (!Array.isArray(field.accept)) return true;
  return field.accept.some((a) => typeof a === "string" && (a.startsWith("image/") || a === "*/*"));
}
