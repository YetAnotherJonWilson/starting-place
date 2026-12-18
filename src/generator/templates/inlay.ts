/**
 * The generated app's `src/inlay.ts` and the Inlay primitives' styles, written only when the
 * app has a compiled Inlay component (`../inlay.ts`). The binding pass is carried from the old
 * builder's `src/generator/inlay/data-binding.ts`, as one shared function rather than one per
 * component, with these changes: a record's image is its own server's `com.atproto.sync.getBlob`
 * address rather than Bluesky's image service; an image bound only to a DID is left empty; a link
 * is followed only to a web address; and a Maybe nested in another settles first. The styles are
 * carried from the old builder's `styles/inlay-primitives.css`, the caption's color darkened for
 * contrast; their colors come from the app's theme.
 */

export function inlayTs(): string {
  return String.raw`/**
 * Inlay components: a compiled template, its bindings filled from one record.
 *
 * A binding names a value as a path: ${"`"}record.<field>${"`"} from the record's contents, or
 * ${"`"}props.<view prop>${"`"} for the record's address; ${"`"}$did${"`"}, ${"`"}$collection${"`"} or ${"`"}$rkey${"`"} at the end
 * takes that part of an address. A Maybe shows its fallback when a binding inside it has no value.
 */

import type { AppRecord } from './atproto/types.js';
import { blobUrl } from './atproto/api.js';

function valueAt(record: AppRecord | null, marker: string, viewProp: string | null): unknown {
  if (!record) return undefined;
  const parts = marker.split('.');
  let rest = parts.slice(1);
  let current: unknown;
  if (parts[0] === 'props' && viewProp !== null && rest[0] === viewProp) {
    current = record.uri;
    rest = rest.slice(1);
  } else if (parts[0] === 'record') {
    current = record.value;
  } else {
    return undefined;
  }
  const last = rest[rest.length - 1];
  const part = last === '$did' || last === '$collection' || last === '$rkey' ? last : null;
  if (part) rest = rest.slice(0, -1);
  for (const segment of rest) {
    if (current === null || typeof current !== 'object') return undefined;
    current = (current as Record<string, unknown>)[segment];
  }
  if (!part) return current;
  if (typeof current !== 'string') return undefined;
  const m = /^at:\/\/([^/]+)\/([^/]+)\/(.+)$/.exec(current);
  if (!m) return undefined;
  return part === '$did' ? m[1] : part === '$collection' ? m[2] : m[3];
}

function isEmpty(value: unknown): boolean {
  return value === undefined || value === null || value === '';
}

/** Draw a compiled template into the container, its bindings filled from the record. */
export function renderInlay(container: HTMLElement, html: string, record: AppRecord | null, viewProp: string | null): void {
  container.classList.add('inlay-root');
  container.innerHTML = html;
  const missing = new Set<Element>();

  container.querySelectorAll<HTMLElement>('[data-inlay-bind]').forEach((el) => {
    const value = valueAt(record, el.getAttribute('data-inlay-bind') ?? '', viewProp);
    if (isEmpty(value) || typeof value === 'object') {
      missing.add(el);
      return;
    }
    el.textContent = String(value);
  });

  container.querySelectorAll<HTMLElement>('[data-inlay-bind-src]').forEach((el) => {
    const value = valueAt(record, el.getAttribute('data-inlay-bind-src') ?? '', viewProp);
    const url = typeof value === 'string' ? value : record && !isEmpty(value) ? blobUrl(record.uri, value) : null;
    const img = el.querySelector('img');
    if (!url || !img) {
      missing.add(el);
      return;
    }
    img.src = url;
  });

  container.querySelectorAll<HTMLAnchorElement>('[data-inlay-bind-href]').forEach((a) => {
    const value = valueAt(record, a.getAttribute('data-inlay-bind-href') ?? '', viewProp);
    if (isEmpty(value)) {
      missing.add(a);
    } else if (typeof value === 'string' && /^https?:\/\//i.test(value)) {
      a.href = value;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
    }
  });

  // Each Maybe, the innermost first: its fallback when something inside it has no value.
  const maybes = Array.from(container.querySelectorAll<HTMLElement>('at-inlay-maybe')).reverse();
  for (const maybe of maybes) {
    const children = maybe.querySelector<HTMLElement>(':scope > [data-inlay-branch="children"]');
    const fallback = maybe.querySelector<HTMLElement>(':scope > [data-inlay-branch="fallback"]');
    if (!children || !fallback) continue;
    const inChildren = Array.from(missing).filter((m) => children.contains(m));
    const shown = inChildren.length > 0 ? fallback : children;
    const hidden = shown === fallback ? children : fallback;
    shown.hidden = false;
    hidden.hidden = true;
    for (const m of Array.from(missing)) if (hidden.contains(m)) missing.delete(m);
  }
}
`;
}

export function inlayCss(): string {
  return `
/* ── Inlay components ──────────────────────────────────────────────── */

.inlay-root {
  --inlay-text-primary: var(--foreground);
  --inlay-text-body: color-mix(in oklab, var(--foreground) 80%, transparent);
  --inlay-text-secondary: var(--color-text-muted);
}

org-atsui-stack {
  display: flex;
  flex-direction: column;
  width: 100%;
  box-sizing: border-box;
  gap: 12px;
}

org-atsui-stack[gap="none"]   { gap: 0; }
org-atsui-stack[gap="small"]  { gap: 6px; }
org-atsui-stack[gap="medium"] { gap: 12px; }
org-atsui-stack[gap="large"]  { gap: 24px; }

org-atsui-stack[align="start"]   { align-items: flex-start; }
org-atsui-stack[align="center"]  { align-items: center; }
org-atsui-stack[align="end"]     { align-items: flex-end; }
org-atsui-stack[align="stretch"] { align-items: stretch; }

org-atsui-stack[justify="start"]   { justify-content: flex-start; }
org-atsui-stack[justify="center"]  { justify-content: center; }
org-atsui-stack[justify="end"]     { justify-content: flex-end; }
org-atsui-stack[justify="between"] { justify-content: space-between; }

org-atsui-stack[inset] { padding: 12px; }

org-atsui-row {
  display: flex;
  flex-direction: row;
  flex-wrap: nowrap;
  align-items: center;
  gap: 12px;
}

org-atsui-row[gap="none"]   { gap: 0; }
org-atsui-row[gap="small"]  { gap: 6px; }
org-atsui-row[gap="medium"] { gap: 12px; }
org-atsui-row[gap="large"]  { gap: 24px; }

org-atsui-row[align="start"]   { align-items: flex-start; }
org-atsui-row[align="center"]  { align-items: center; }
org-atsui-row[align="end"]     { align-items: flex-end; }
org-atsui-row[align="stretch"] { align-items: stretch; }

org-atsui-title {
  display: block;
  overflow-wrap: anywhere;
  font-size: 1.5rem;
  font-weight: 700;
  line-height: 1.2;
  color: var(--inlay-text-primary);
}

org-atsui-heading {
  display: block;
  overflow-wrap: anywhere;
  font-weight: 600;
  color: var(--inlay-text-primary);
}

org-atsui-text {
  display: block;
  overflow-wrap: anywhere;
  color: var(--inlay-text-body);
}

org-atsui-caption {
  display: block;
  overflow-wrap: anywhere;
  font-size: 0.8125rem;
  color: var(--inlay-text-secondary);
}

org-atsui-fill {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
  min-height: 0;
}

org-atsui-stack[variant="infoBox"] {
  background: var(--muted);
  border-left: 3px solid var(--muted-foreground);
  padding: 12px 16px;
  border-radius: var(--radius-md);
}

org-atsui-stack[variant="banner"] {
  background: var(--primary);
  padding: 24px;
  border-radius: var(--radius);
}

org-atsui-stack[variant="banner"] org-atsui-title { color: var(--primary-foreground); }
org-atsui-stack[variant="banner"] org-atsui-caption { color: color-mix(in oklab, var(--primary-foreground) 80%, transparent); }

org-atsui-avatar {
  display: inline-flex;
  flex: 0 0 auto;
  width: 48px;
  height: 48px;
  border-radius: 50%;
  overflow: hidden;
  background: var(--muted);
}

org-atsui-avatar[size="small"] { width: 32px; height: 32px; }
org-atsui-avatar[size="large"] { width: 80px; height: 80px; }

org-atsui-cover {
  display: block;
  width: 100%;
  aspect-ratio: 3 / 1;
  overflow: hidden;
  background: var(--muted);
}

org-atsui-avatar img,
org-atsui-cover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

org-atsui-avatar img:not([src]),
org-atsui-cover img:not([src]) {
  visibility: hidden;
}

org-atsui-link { display: block; }

org-atsui-link a {
  color: inherit;
  text-decoration: none;
}

org-atsui-link a[href]:hover { text-decoration: underline; }

at-inlay-maybe,
at-inlay-maybe > [data-inlay-branch] {
  display: contents;
}

at-inlay-maybe > [hidden] { display: none; }
`;
}
