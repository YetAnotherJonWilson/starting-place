/**
 * Inlay components in a generated app (`notes/experiment-log.md` entry 40 point 2, in
 * appspec-design): an Inlay component is compiled with the old builder's Inlay compiler if it
 * fits, otherwise it is a placeholder.
 *
 * Carried from the old builder (`../atproto-app-builder`): `src/generator/inlay/compile.ts`
 * (an element tree to HTML with binding markers), the primitive list of `src/inlay/element.ts`
 * and `nsidToTag` of `src/inlay/host-runtime.ts`, and the record fetch of `src/inlay/resolve.ts`.
 * As there, nested Inlay components are not resolved: a template using anything but the known
 * primitives is not compiled. Two changes: a Maybe's hidden branch uses the `hidden` attribute,
 * and an image's `did` prop is dropped, since the app shows a record's own image fields
 * (`./templates/inlay.ts` binds them at run time).
 *
 * The definitions are fetched once, at Generate (`fetchInlayRecords`), and handed to the
 * generator by AT-URI; a definition that is missing or failed to fetch leaves a placeholder.
 */

import type { AppSpec } from "../types/appspec";

/** The fetched Inlay component records, by AT-URI: each record's value. */
export type InlayRecords = ReadonlyMap<string, unknown>;

/** A template compiled for the generated app. */
export interface CompiledInlay {
  /** The template as HTML, with binding markers (`data-inlay-bind`, `data-inlay-bind-<attr>`). */
  html: string;
  /** The prop that receives the viewed record's address, such as `uri`. */
  viewProp: string | null;
}

const COMPONENT_COLLECTION = "at.inlay.component";
const BODY_TEMPLATE = "at.inlay.component#bodyTemplate";

const NSID = {
  Stack: "org.atsui.Stack",
  Row: "org.atsui.Row",
  Title: "org.atsui.Title",
  Heading: "org.atsui.Heading",
  Text: "org.atsui.Text",
  Caption: "org.atsui.Caption",
  Fill: "org.atsui.Fill",
  Avatar: "org.atsui.Avatar",
  Cover: "org.atsui.Cover",
  Link: "org.atsui.Link",
  Maybe: "at.inlay.Maybe",
  Binding: "at.inlay.Binding",
} as const;

/** The primitives the compiler knows; a template using any other element is not compiled. */
const KNOWN = new Set<string>(Object.values(NSID));

const ARIA_ROLES: Record<string, Record<string, string>> = {
  [NSID.Title]: { role: "heading", "aria-level": "1" },
  [NSID.Heading]: { role: "heading", "aria-level": "2" },
  [NSID.Text]: { role: "paragraph" },
  [NSID.Caption]: { role: "note" },
};

const ATTRIBUTE_PROPS = new Set(["gap", "align", "justify", "inset", "sticky", "separator", "variant", "size"]);

interface Element {
  type: string;
  props: Record<string, unknown>;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isElement(value: unknown): value is Element {
  return isPlainObject(value) && typeof value.type === "string" && isPlainObject(value.props);
}

/** "org.atsui.Stack" → "org-atsui-stack". */
export function nsidToTag(nsid: string): string {
  return nsid.replace(/\./g, "-").toLowerCase();
}

function escapeHtml(str: string): string {
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function pathOf(binding: Element): string | null {
  const path = binding.props.path;
  return Array.isArray(path) && path.every((s) => typeof s === "string") ? path.join(".") : null;
}

/** Every element type in a tree, the props of each searched for more. */
function elementTypes(node: unknown, found: Set<string>): void {
  if (Array.isArray(node)) {
    for (const item of node) elementTypes(item, found);
    return;
  }
  if (!isElement(node)) return;
  found.add(node.type);
  for (const value of Object.values(node.props)) elementTypes(value, found);
}

/**
 * A component record compiled for the generated app, or `undefined` when it does not fit: not
 * a template, or using an element other than the known primitives (another Inlay component,
 * tabs, a loading state).
 */
export function compileInlay(record: unknown): CompiledInlay | undefined {
  if (!isPlainObject(record)) return undefined;
  const body = record.body;
  if (!isPlainObject(body) || body.$type !== BODY_TEMPLATE || !isElement(body.node)) return undefined;
  const types = new Set<string>();
  elementTypes(body.node, types);
  for (const type of types) if (!KNOWN.has(type)) return undefined;
  const view = isPlainObject(record.view) ? record.view : undefined;
  return { html: compileElement(body.node), viewProp: typeof view?.prop === "string" ? view.prop : null };
}

function compileElement(element: Element): string {
  if (element.type === NSID.Binding) {
    const path = pathOf(element);
    return path ? `<span data-inlay-bind="${escapeHtml(path)}"></span>` : "<span></span>";
  }
  if (element.type === NSID.Maybe) {
    return `<${nsidToTag(NSID.Maybe)}><div data-inlay-branch="children">${compileChildren(element.props.children)}</div><div data-inlay-branch="fallback" hidden>${compileChildren(element.props.fallback)}</div></${nsidToTag(NSID.Maybe)}>`;
  }

  const tag = nsidToTag(element.type);
  const attrs: string[] = [];
  for (const [attr, value] of Object.entries(ARIA_ROLES[element.type] ?? {})) attrs.push(`${attr}="${escapeHtml(value)}"`);
  for (const [key, value] of Object.entries(element.props)) {
    if (key === "children" || isElement(value)) continue;
    if (ATTRIBUTE_PROPS.has(key) && value != null) attrs.push(`${key}="${escapeHtml(String(value))}"`);
  }

  if (element.type === NSID.Avatar || element.type === NSID.Cover) {
    const src = element.props.src;
    const alt = element.props.alt;
    if (isElement(src) && src.type === NSID.Binding) {
      const path = pathOf(src);
      if (path) attrs.push(`data-inlay-bind-src="${escapeHtml(path)}"`);
    }
    const srcAttr = typeof src === "string" ? ` src="${escapeHtml(src)}"` : "";
    return `<${tag}${attrsOf(attrs)}><img${srcAttr} alt="${escapeHtml(typeof alt === "string" ? alt : "")}"></${tag}>`;
  }

  if (element.type === NSID.Link) {
    const uri = element.props.uri;
    const link: string[] = [];
    if (isElement(uri) && uri.type === NSID.Binding) {
      const path = pathOf(uri);
      if (path) link.push(`data-inlay-bind-href="${escapeHtml(path)}"`);
    } else if (typeof uri === "string" && /^https?:\/\//i.test(uri)) {
      link.push(`href="${escapeHtml(uri)}"`, 'target="_blank"', 'rel="noopener noreferrer"');
    }
    return `<${tag}${attrsOf(attrs)}><a${attrsOf(link)}>${compileChildren(element.props.children)}</a></${tag}>`;
  }

  return `<${tag}${attrsOf(attrs)}>${compileChildren(element.props.children)}</${tag}>`;
}

function attrsOf(attrs: string[]): string {
  return attrs.length > 0 ? " " + attrs.join(" ") : "";
}

function compileChildren(children: unknown): string {
  if (children == null) return "";
  if (typeof children === "string") return escapeHtml(children);
  if (Array.isArray(children)) return children.map(compileChildren).join("");
  if (isElement(children)) return compileElement(children);
  return "";
}

// ── Fetching the definitions at Generate ─────────────────────────────────

export type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

const PLC_DIRECTORY = "https://plc.directory";
const FETCH_LIMIT_MS = 15_000;

function parseAtUri(uri: string): { did: string; collection: string; rkey: string } | null {
  const m = /^at:\/\/([^/]+)\/([^/]+)\/([^/]+)$/.exec(uri);
  return m ? { did: m[1]!, collection: m[2]!, rkey: m[3]! } : null;
}

/** The DID's server, from its DID document's `#atproto_pds` service. */
async function serverOf(did: string, fetchFn: FetchFn): Promise<string> {
  const docUrl = did.startsWith("did:plc:")
    ? `${PLC_DIRECTORY}/${encodeURIComponent(did)}`
    : did.startsWith("did:web:")
      ? `https://${decodeURIComponent(did.slice("did:web:".length))}/.well-known/did.json`
      : null;
  if (!docUrl) throw new Error(`Unknown kind of DID: ${did}`);
  const res = await fetchFn(docUrl, { signal: AbortSignal.timeout(FETCH_LIMIT_MS) });
  if (!res.ok) throw new Error(`DID lookup for ${did} failed: ${res.status}`);
  const doc = (await res.json()) as unknown;
  const services = isPlainObject(doc) && Array.isArray(doc.service) ? doc.service : [];
  const pds = services.find((s): s is Record<string, unknown> => isPlainObject(s) && typeof s.id === "string" && s.id.endsWith("#atproto_pds"));
  if (!pds || typeof pds.serviceEndpoint !== "string") throw new Error(`${did} has no #atproto_pds service`);
  return pds.serviceEndpoint.replace(/\/$/, "");
}

/** The Inlay component references the app's components carry, each once. */
export function inlayRefs(spec: AppSpec): string[] {
  return [...new Set(spec.components.map((c) => c.inlayComponentRef).filter((r): r is string => typeof r === "string" && r !== ""))];
}

/**
 * Fetch every Inlay component record the spec refers to from its author's server, with no
 * sign-in. A reference that is not an `at.inlay.component` record, or whose fetch fails, is
 * left out; its component becomes a placeholder.
 */
export async function fetchInlayRecords(spec: AppSpec, fetchFn: FetchFn = (url, init) => fetch(url, init)): Promise<Map<string, unknown>> {
  const found = new Map<string, unknown>();
  await Promise.all(
    inlayRefs(spec).map(async (uri) => {
      const parsed = parseAtUri(uri);
      if (!parsed || parsed.collection !== COMPONENT_COLLECTION) return;
      try {
        const server = await serverOf(parsed.did, fetchFn);
        const url = new URL(`${server}/xrpc/com.atproto.repo.getRecord`);
        url.searchParams.set("repo", parsed.did);
        url.searchParams.set("collection", parsed.collection);
        url.searchParams.set("rkey", parsed.rkey);
        const res = await fetchFn(url.toString(), { signal: AbortSignal.timeout(FETCH_LIMIT_MS) });
        if (!res.ok) return;
        const body = (await res.json()) as unknown;
        if (isPlainObject(body) && isPlainObject(body.value)) found.set(uri, body.value);
      } catch (err) {
        console.warn(`Could not fetch the Inlay component ${uri}:`, err);
      }
    }),
  );
  return found;
}
