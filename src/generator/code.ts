/**
 * Small helpers for writing the generated code: a person's words go into the code only as
 * string literals or as comment text made safe, never spliced into code.
 */

/** A string literal for the generated code. */
export function lit(value: string): string {
  return JSON.stringify(value);
}

/** Any JSON value as a literal for the generated code, indented by `indent` after its first line. */
export function json(value: unknown, indent = ""): string {
  return JSON.stringify(value, null, 2).replace(/\n/g, `\n${indent}`);
}

/** Text safe inside a block comment and on one line. */
export function comment(text: string): string {
  return text.replace(/\*\//g, "* /").replace(/\s+/g, " ").trim();
}

/** A property name as the generated code writes it: bare when it is an identifier, quoted otherwise. */
export function prop(name: string): string {
  return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(name) ? name : lit(name);
}

/** Text safe inside HTML. */
export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
