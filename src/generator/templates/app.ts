/**
 * The project's `src/main.ts`, `src/router.ts`, `src/store.ts` and `src/ui.ts`, carried from
 * the old generator's `app/` (`builder/generator-spec.md` § 1 point 3, in appspec-design).
 *
 * The router keeps the open view in the address's fragment (`#/<view>` or
 * `#/<view>/<record address>`), so the browser's back button returns from a record. A view
 * lays out by its layout tree, the size picked by the window's width (`notes/build-log.md`
 * entry 1): mobile below 640px, tablet 640 to 1023px, desktop 1024px and up.
 */

import { lit } from "../code";
import type { ProjectPlan } from "../plan";

export function mainTs(): string {
  return `import { Router } from './router.js';
import {
  showLoadingScreen,
  showLoginScreen,
  showAppScreen,
  showStatus,
} from './ui.js';
import {
  restoreSession,
  updateUserInfo,
  loadUserData,
} from './atproto/session.js';
import {
  initOAuthClient,
  signIn,
  signOut,
} from './atproto/auth.js';

let router: Router | null = null;

window.addEventListener('DOMContentLoaded', async () => {
  // The loopback sign-in returns to 127.0.0.1, so a page opened at localhost moves there first.
  if (window.location.hostname === 'localhost') {
    window.location.replace(window.location.href.replace('//localhost', '//127.0.0.1'));
    return;
  }

  await initOAuthClient();

  const queryParams = new URLSearchParams(window.location.search);
  const isOAuthCallback = queryParams.has('code') || queryParams.has('error');

  if (isOAuthCallback) {
    showLoadingScreen();
  }

  await initializeApp();

  document.getElementById('loginForm')!.addEventListener('submit', async (e: Event) => {
    e.preventDefault();

    const handleInput = document.getElementById('handleInput') as HTMLInputElement;
    const handle = handleInput.value.trim();

    if (!handle) {
      showStatus('loginStatus', 'Please enter your handle', true);
      return;
    }

    try {
      showStatus('loginStatus', 'Redirecting to sign in...');
      await signIn(handle);
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : 'Unknown error';
      showStatus('loginStatus', \`Login failed: \${errorMsg}\`, true);
    }
  });

  document.getElementById('logoutButton')!.addEventListener('click', async () => {
    try {
      await signOut();
      router?.stop();
      router = null;
      showLoginScreen();
      showStatus('loginStatus', 'Signed out successfully');
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : 'Unknown error';
      showStatus('appStatus', \`Logout failed: \${errorMsg}\`, true);
    }
  });
});

async function initializeApp(): Promise<void> {
  const result = await restoreSession();

  if (result) {
    showAppScreen();
    void updateUserInfo();
    await loadUserData();

    router = new Router();
    router.start();

    if (result.state) {
      console.log(\`\${result.session.sub} was successfully authenticated\`);
    } else {
      console.log(\`\${result.session.sub} was restored\`);
    }
  } else {
    showLoginScreen();
  }
}
`;
}

export function routerTs(plan: ProjectPlan): string {
  const imports = plan.views.map((v) => `import { ${v.fn} } from './views/${v.file}.js';`).join("\n");
  const entries = plan.views
    .map((v) => `      [${lit(v.view.id)}, { slug: ${lit(v.slug)}, render: ${v.fn}, responsive: ${hasOwnLayouts(v.view.layout)} }],`)
    .join("\n");
  return `/**
 * Router — switches between the app's views. The open view, and the record it is opened
 * with, live in the address's fragment: #/<view> or #/<view>/<record address>.
 */

import type { AppRecord, TypeKey } from './atproto/types.js';
import { storeManager } from './store.js';
import { sizeNow, type ScreenSize } from './ui.js';
${imports}

/** The record a view is opened with, and its type. */
export interface Opened {
  key: TypeKey;
  record: AppRecord;
}

/** What a view and its components are rendered with. */
export interface ViewContext {
  router: Router;
  /** The open view's id. */
  viewId: string;
  opened: Opened | null;
  /** Runs \`cleanup\` when the view is left. */
  onLeave(cleanup: () => void): void;
}

type RenderView = (container: HTMLElement, ctx: ViewContext) => void;

interface ViewEntry {
  slug: string;
  render: RenderView;
  /** Whether the view's layout differs between screen sizes. */
  responsive: boolean;
}

export const LANDING_VIEW = ${lit(plan.landing)};

export class Router {
  private container: HTMLElement;
  private views: Map<string, ViewEntry>;
  private activeViewId: string | null = null;
  private leaving: (() => void)[] = [];
  private size: ScreenSize = sizeNow();
  private onHashChange = (): void => this.show();
  private onResize = (): void => {
    const size = sizeNow();
    if (size === this.size) return;
    this.size = size;
    if (this.activeViewId && this.views.get(this.activeViewId)?.responsive) this.show();
  };

  constructor() {
    this.container = document.getElementById('appContent')!;
    this.views = new Map<string, ViewEntry>([
${entries}
    ]);
  }

  start(): void {
    window.addEventListener('hashchange', this.onHashChange);
    window.addEventListener('resize', this.onResize);
    this.show();
  }

  stop(): void {
    window.removeEventListener('hashchange', this.onHashChange);
    window.removeEventListener('resize', this.onResize);
    this.leave();
    this.container.replaceChildren();
  }

  /** The address of a view, opened with a record when one is given. */
  href(viewId: string, record?: AppRecord): string {
    const slug = this.views.get(viewId)?.slug ?? '';
    return \`#/\${slug}\${record ? '/' + encodeURIComponent(record.uri) : ''}\`;
  }

  navigate(viewId: string, record?: AppRecord): void {
    const hash = this.href(viewId, record);
    if (window.location.hash === hash) this.show();
    else window.location.hash = hash;
  }

  getActiveViewId(): string | null {
    return this.activeViewId;
  }

  private leave(): void {
    for (const cleanup of this.leaving) cleanup();
    this.leaving = [];
  }

  private show(): void {
    const [, slug = '', uri = ''] = window.location.hash.split('/');
    let viewId = LANDING_VIEW;
    for (const [id, entry] of this.views) {
      if (entry.slug === slug) viewId = id;
    }
    const found = uri ? storeManager.findRecord(decodeURIComponent(uri)) : null;

    this.leave();
    this.container.replaceChildren();
    this.activeViewId = viewId;

    const view = this.views.get(viewId);
    if (!view) return;
    view.render(this.container, {
      router: this,
      viewId,
      opened: found,
      onLeave: (cleanup) => {
        this.leaving.push(cleanup);
      },
    });
  }
}
`;
}

/** Whether a view's three layouts differ, so it is laid out again when the window crosses a size. */
function hasOwnLayouts(layout: ProjectPlan["views"][number]["view"]["layout"]): boolean {
  if (!layout) return false;
  const desktop = JSON.stringify(layout.desktop);
  return JSON.stringify(layout.tablet) !== desktop || JSON.stringify(layout.mobile) !== desktop;
}

export function storeTs(plan: ProjectPlan): string {
  const initial = plan.types.map((t) => `  ${lit(t.key)}: [],`).join("\n");
  return `/**
 * Global store for app state: the records loaded from the person's repo, by type.
 */

import type { AppRecord, StoreType, TypeKey } from './atproto/types.js';

type StoreListener = (store: StoreType) => void;

class StoreManager {
  private store: StoreType;
  private listeners: Set<StoreListener> = new Set();

  constructor(store: StoreType) {
    this.store = store;
  }

  getRecords(key: TypeKey): AppRecord[] {
    return this.store[key] ?? [];
  }

  setRecords(key: TypeKey, items: AppRecord[]): void {
    this.store[key] = items;
    this.notify();
  }

  /** Add a record, or replace the one at its address. */
  putRecord(key: TypeKey, record: AppRecord): void {
    const items = this.getRecords(key);
    const at = items.findIndex((r) => r.uri === record.uri);
    this.setRecords(key, at >= 0 ? items.map((r, i) => (i === at ? record : r)) : [record, ...items]);
  }

  removeRecord(key: TypeKey, uri: string): void {
    this.setRecords(key, this.getRecords(key).filter((r) => r.uri !== uri));
  }

  /** The record at an address, and its type, if it is loaded. */
  findRecord(uri: string): { key: TypeKey; record: AppRecord } | null {
    for (const key of Object.keys(this.store) as TypeKey[]) {
      const record = this.getRecords(key).find((r) => r.uri === uri);
      if (record) return { key, record };
    }
    return null;
  }

  subscribe(listener: StoreListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    this.listeners.forEach((listener) => listener(this.store));
  }
}

// The raw store object
const Store: StoreType = {
${initial}
};

export const storeManager = new StoreManager(Store);
export default Store;
`;
}

export function uiTs(): string {
  return `/**
 * UI helpers: screen management, the layout, and the pieces the components share.
 */

import type { ViewContext } from './router.js';
import { storeManager } from './store.js';
import { blobUrl, uploadFile } from './atproto/api.js';
import { TYPES, type AppRecord, type FieldInfo, type StrongRef, type TypeInfo } from './atproto/types.js';

export function showLoadingScreen(): void {
  document.getElementById('loadingSection')!.classList.add('active');
  document.getElementById('loginSection')!.classList.remove('active');
  document.getElementById('appSection')!.classList.remove('active');
}

export function showLoginScreen(): void {
  document.getElementById('loadingSection')!.classList.remove('active');
  document.getElementById('loginSection')!.classList.add('active');
  document.getElementById('appSection')!.classList.remove('active');
}

export function showAppScreen(): void {
  document.getElementById('loadingSection')!.classList.remove('active');
  document.getElementById('loginSection')!.classList.remove('active');
  document.getElementById('appSection')!.classList.add('active');
}

export function showStatus(elementId: string, message: string, isError: boolean = false): void {
  const statusEl = document.getElementById(elementId) as HTMLElement;
  showStatusIn(statusEl, message, isError);
}

export function showStatusIn(statusEl: HTMLElement, message: string, isError: boolean = false): void {
  statusEl.textContent = message;
  statusEl.hidden = false;
  statusEl.classList.toggle('alert-error', isError);
  statusEl.classList.toggle('alert-info', !isError);
}

export function createButton(
  label: string,
  variant: 'primary' | 'secondary' | 'danger',
  onClick: () => void
): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.className = \`btn \${variant === 'primary' ? 'btn-primary' : variant === 'danger' ? 'btn-error' : 'btn-soft'}\`;
  button.addEventListener('click', onClick);
  return button;
}

export function formatDate(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  const options: Intl.DateTimeFormatOptions = {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  };
  return date.toLocaleDateString('en-US', options);
}

export function clearContainer(container: HTMLElement): void {
  while (container.firstChild) {
    container.removeChild(container.firstChild);
  }
}

// ── Layout ────────────────────────────────────────────────────────────

export type ScreenSize = 'desktop' | 'tablet' | 'mobile';

/** The screen size the window's width is in: mobile below 640px, tablet to 1023px, desktop from 1024px. */
export function sizeNow(): ScreenSize {
  const width = window.innerWidth;
  return width < 640 ? 'mobile' : width < 1024 ? 'tablet' : 'desktop';
}

/** A column: a relative width holding one component, more rows, or nothing. */
export interface LayoutColumn {
  width?: number;
  componentId?: string;
  rows?: LayoutColumn[][];
}

export type LayoutTrees = Record<ScreenSize, LayoutColumn[][]>;

export type RenderPart = (container: HTMLElement, ctx: ViewContext) => void;

/** Lay out a view's components by its tree for the window's size. */
export function renderLayout(
  container: HTMLElement,
  trees: LayoutTrees,
  parts: Record<string, RenderPart>,
  ctx: ViewContext,
): void {
  const renderRows = (into: HTMLElement, rows: LayoutColumn[][]): void => {
    for (const row of rows) {
      const rowEl = document.createElement('div');
      rowEl.className = 'layout-row';
      for (const column of row) {
        const columnEl = document.createElement('div');
        columnEl.className = 'layout-column';
        columnEl.style.flex = \`\${column.width ?? 1} 1 0\`;
        const render = column.componentId ? parts[column.componentId] : undefined;
        if (render) renderPart(columnEl, render, ctx);
        else if (column.rows) renderRows(columnEl, column.rows);
        rowEl.appendChild(columnEl);
      }
      into.appendChild(rowEl);
    }
  };
  renderRows(container, trees[sizeNow()]);
}

/** One component, in a section of its own. */
export function renderPart(container: HTMLElement, render: RenderPart, ctx: ViewContext): void {
  const section = document.createElement('section');
  section.className = 'app-component';
  render(section, ctx);
  container.appendChild(section);
}

/** A part with no code yet: its name, and a line about it. */
export function renderPlaceholder(container: HTMLElement, name: string, message: string): void {
  container.classList.add('app-component-placeholder', 'card', 'card-dash');
  const heading = document.createElement('h3');
  heading.textContent = name;
  const note = document.createElement('p');
  note.className = 'placeholder-message';
  note.textContent = message;
  container.append(heading, note);
}

// ── Records ───────────────────────────────────────────────────────────

/** A record's name on screen: its first text field, or its key. */
export function recordLabel(info: TypeInfo, record: AppRecord): string {
  for (const field of info.fields) {
    const value = record.value[field.name];
    if (field.kind === 'text' && typeof value === 'string' && value.trim()) return value;
  }
  return record.uri.split('/').pop() ?? record.uri;
}

/** The name of the record a reference points at, when it is loaded. */
function refLabel(ref: unknown): string {
  const uri = (ref as Partial<StrongRef> | null)?.uri;
  if (typeof uri !== 'string') return '';
  const found = storeManager.findRecord(uri);
  return found ? recordLabel(TYPES[found.key], found.record) : uri;
}

/** A field's value as text. */
export function showValue(field: FieldInfo, value: unknown): string {
  if (value === undefined || value === null) return '';
  switch (field.kind) {
    case 'yes-no':
      return value ? 'Yes' : 'No';
    case 'date':
    case 'created':
      return typeof value === 'string' ? formatDate(value) : '';
    case 'reference':
      return refLabel(value);
    case 'list-of-reference':
      return Array.isArray(value) ? value.map(refLabel).join(', ') : '';
    case 'blob':
      return (value as { mimeType?: string }).mimeType ?? '';
    case 'external-id': {
      const id = value as { authority?: string; value?: string };
      return \`\${id.authority ?? ''} \${id.value ?? ''}\`.trim();
    }
    case 'provenance':
      return (value as { author?: string }).author ?? '';
    case 'object-list':
      return Array.isArray(value)
        ? value
            .map((item) =>
              (field.fields ?? [])
                .map((sub) => showValue(sub, (item as Record<string, unknown>)[sub.name]))
                .filter((s) => s)
                .join(' · '),
            )
            .join('; ')
        : '';
    case 'record-snapshot':
      return Object.keys(value as object).join(', ');
    default:
      return String(value);
  }
}

/** The fields worth showing: not the app's own bookkeeping, except when a record was made. */
export function shownFields(info: TypeInfo): FieldInfo[] {
  return info.fields.filter((f) => !f.reserved || f.kind === 'created');
}

/** Whether a file field's value is a picture. */
function isPicture(value: unknown): boolean {
  return ((value as { mimeType?: unknown } | null)?.mimeType ?? '').toString().startsWith('image/');
}

/** A file field's picture, when the record holds one the app can load; null otherwise. */
export function fieldPicture(field: FieldInfo, record: AppRecord, className: string, alt?: string): HTMLImageElement | null {
  const value = record.value[field.name];
  if (field.kind !== 'blob' || !isPicture(value)) return null;
  const url = blobUrl(record.uri, value);
  if (!url) return null;
  const image = document.createElement('img');
  image.className = className;
  image.src = url;
  image.alt = alt ?? field.label;
  return image;
}

/** A record's first picture, small, for a list row. */
export function recordThumb(info: TypeInfo, record: AppRecord): HTMLImageElement | null {
  for (const field of shownFields(info)) {
    const picture = fieldPicture(field, record, 'record-thumb');
    if (picture) return picture;
  }
  return null;
}

/**
 * A record's picture with its caption under it, for the image and gallery components. The
 * caption also describes the picture to a screen reader; without one, the field's name
 * does. Null when the record has no picture.
 */
export function recordFigure(info: TypeInfo, record: AppRecord, imageField: string, captionField: string | null, className: string): HTMLElement | null {
  const field = info.fields.find((f) => f.name === imageField);
  const value = captionField ? record.value[captionField] : undefined;
  const caption = typeof value === 'string' && value.trim() ? value : null;
  const image = field ? fieldPicture(field, record, className, caption ?? field.label) : null;
  if (!image) return null;
  const figure = document.createElement('figure');
  figure.className = 'record-figure';
  figure.appendChild(image);
  if (caption) {
    const line = document.createElement('figcaption');
    line.textContent = caption;
    figure.appendChild(line);
  }
  return figure;
}

/** A record's other fields, as one line; its pictures are shown, not named. */
export function recordSummary(info: TypeInfo, record: AppRecord): string {
  const label = recordLabel(info, record);
  return shownFields(info)
    .filter((f) => !(f.kind === 'blob' && isPicture(record.value[f.name])))
    .map((f) => showValue(f, record.value[f.name]))
    .filter((text) => text && text !== label)
    .join(' · ');
}

/** A record's fields as a description list. */
export function recordFields(info: TypeInfo, record: AppRecord): HTMLDListElement {
  const list = document.createElement('dl');
  list.className = 'record-fields';
  for (const field of shownFields(info)) {
    const value = record.value[field.name];
    const text = showValue(field, value);
    if (!text) continue;
    const term = document.createElement('dt');
    term.textContent = field.label;
    const detail = document.createElement('dd');
    // A picture is shown; any other file is named by its kind.
    const image = fieldPicture(field, record, 'record-image');
    if (image) {
      detail.appendChild(image);
    } else {
      detail.textContent = text;
    }
    list.append(term, detail);
  }
  return list;
}

/** The note an empty list shows. */
export function emptyNote(): HTMLElement {
  const note = document.createElement('p');
  note.className = 'records-empty';
  note.textContent = 'Nothing here yet.';
  return note;
}

// ── Search ────────────────────────────────────────────────────────────

/** The words typed into each search box, by the id of the component it narrows. */
const searches = new Map<string, string[]>();
const searchListeners = new Set<() => void>();

/** Sets what a search box narrows a component by: the words typed, split on spaces, case ignored. */
export function setSearch(target: string, text: string): void {
  searches.set(target, text.toLowerCase().split(/\\s+/).filter((word) => word));
  for (const listener of searchListeners) listener();
}

/** The words a component is narrowed by; none when nothing is typed. */
export function searchWords(target: string): string[] {
  return searches.get(target) ?? [];
}

/** Calls \`listener\` whenever a search box's words change; returns the way to stop. */
export function subscribeSearch(listener: () => void): () => void {
  searchListeners.add(listener);
  return () => searchListeners.delete(listener);
}

/** Whether a record's text fields, taken together, hold every word. */
export function matchesSearch(info: TypeInfo, record: AppRecord, words: string[]): boolean {
  if (words.length === 0) return true;
  const text = info.fields
    .filter((f) => f.kind === 'text')
    .map((f) => record.value[f.name])
    .filter((value): value is string => typeof value === 'string')
    .join('\\n')
    .toLowerCase();
  return words.every((word) => text.includes(word));
}

// ── Filter ────────────────────────────────────────────────────────────

/** The value picked in each filter, by the id of the component it narrows; none when "All" is picked. */
const filters = new Map<string, string>();
const filterListeners = new Set<() => void>();

/** Sets the value a filter narrows a component to; null for "All". */
export function setFilter(target: string, value: string | null): void {
  if (value === null) filters.delete(target);
  else filters.set(target, value);
  for (const listener of filterListeners) listener();
}

/** The value a component is narrowed to; null when "All" is picked. */
export function filterValue(target: string): string | null {
  return filters.get(target) ?? null;
}

/** Calls \`listener\` whenever a filter's value changes; returns the way to stop. */
export function subscribeFilter(listener: () => void): () => void {
  filterListeners.add(listener);
  return () => filterListeners.delete(listener);
}

/** Whether a record's choice field holds the value picked; every record does when "All" is picked. */
export function matchesFilter(record: AppRecord, field: string, value: string | null): boolean {
  return value === null || record.value[field] === value;
}

/** The note a narrowed list shows when it has records but none match the words typed or the value picked. */
export function noMatchesNote(): HTMLElement {
  const note = document.createElement('p');
  note.className = 'records-empty';
  note.textContent = 'No matches.';
  return note;
}

/** Whether a reference, or a list of them, points at the record at \`uri\`. */
export function refersTo(value: unknown, uri: string): boolean {
  if (Array.isArray(value)) return value.some((v) => refersTo(v, uri));
  return (value as Partial<StrongRef> | null)?.uri === uri;
}

// ── Form fields ───────────────────────────────────────────────────────

/** One field's input in a form, and how to read its value back. */
export interface FieldInput {
  field: FieldInfo;
  element: HTMLElement;
  /** The value to store, or undefined when the field is left empty. */
  read(): Promise<unknown>;
}

function labeled(field: FieldInfo, control: HTMLElement): HTMLLabelElement {
  const label = document.createElement('label');
  label.className = 'form-field';
  label.append(field.label, control);
  return label;
}

/** A text input, styled. */
function textInput(type: string = 'text'): HTMLInputElement {
  const input = document.createElement('input');
  input.type = type;
  input.className = type === 'file' ? 'file-input' : 'input';
  return input;
}

/** A select, styled. */
function selectInput(): HTMLSelectElement {
  const select = document.createElement('select');
  select.className = 'select';
  return select;
}

/** A fieldset with its legend, styled. */
function fieldsetOf(legendText: string): HTMLFieldSetElement {
  const fieldset = document.createElement('fieldset');
  fieldset.className = 'fieldset';
  const legend = document.createElement('legend');
  legend.className = 'fieldset-legend';
  legend.textContent = legendText;
  fieldset.appendChild(legend);
  return fieldset;
}

/** A datetime-local input's value for an ISO timestamp. */
function localDateTime(iso: unknown): string {
  if (typeof iso !== 'string') return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

function referenceSelect(field: FieldInfo, current: unknown, multiple: boolean): HTMLSelectElement {
  const select = selectInput();
  select.multiple = multiple;
  if (!multiple) select.add(new Option('Choose…', ''));
  const key = field.refTarget;
  const chosen = new Set((Array.isArray(current) ? current : [current]).map((r) => (r as Partial<StrongRef> | null)?.uri));
  for (const record of key ? storeManager.getRecords(key) : []) {
    const option = new Option(key ? recordLabel(TYPES[key], record) : record.uri, record.uri);
    option.selected = chosen.has(record.uri);
    select.add(option);
  }
  return select;
}

function strongRefOf(field: FieldInfo, uri: string): StrongRef | undefined {
  const record = field.refTarget ? storeManager.getRecords(field.refTarget).find((r) => r.uri === uri) : undefined;
  return record ? { uri: record.uri, cid: record.cid } : undefined;
}

/** An input for one field, filled with its current value. */
export function fieldInput(field: FieldInfo, current: unknown): FieldInput {
  switch (field.kind) {
    case 'number': {
      const input = textInput('number');
      input.step = '1';
      if (typeof current === 'number') input.value = String(current);
      return {
        field,
        element: labeled(field, input),
        read: async () => (input.value.trim() === '' ? undefined : Math.trunc(Number(input.value))),
      };
    }
    case 'yes-no': {
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.className = 'checkbox';
      input.checked = current === true;
      const label = document.createElement('label');
      label.className = 'form-check';
      label.append(input, field.label);
      return { field, element: label, read: async () => input.checked };
    }
    case 'date': {
      const input = textInput('datetime-local');
      input.value = localDateTime(current);
      return {
        field,
        element: labeled(field, input),
        read: async () => (input.value ? new Date(input.value).toISOString() : undefined),
      };
    }
    case 'enum': {
      const select = selectInput();
      select.add(new Option('Choose…', ''));
      for (const value of field.values ?? []) {
        const option = new Option(value, value);
        option.selected = current === value;
        select.add(option);
      }
      return { field, element: labeled(field, select), read: async () => select.value || undefined };
    }
    case 'reference': {
      const select = referenceSelect(field, current, false);
      return { field, element: labeled(field, select), read: async () => strongRefOf(field, select.value) };
    }
    case 'list-of-reference': {
      const select = referenceSelect(field, current, true);
      return {
        field,
        element: labeled(field, select),
        read: async () =>
          Array.from(select.selectedOptions)
            .map((o) => strongRefOf(field, o.value))
            .filter((r): r is StrongRef => r !== undefined),
      };
    }
    case 'blob': {
      const input = textInput('file');
      if (field.accept) input.accept = field.accept.join(',');
      return {
        field,
        element: labeled(field, input),
        read: async () => {
          const file = input.files?.[0];
          return file ? await uploadFile(file) : current;
        },
      };
    }
    case 'external-id': {
      const id = (current ?? {}) as { authority?: string; value?: string };
      const fieldset = fieldsetOf(field.label);
      const authority = field.authorities ? selectInput() : textInput();
      if (authority instanceof HTMLSelectElement) {
        authority.add(new Option('Choose…', ''));
        for (const a of field.authorities ?? []) authority.add(new Option(a, a));
      }
      authority.value = id.authority ?? '';
      const value = textInput();
      value.value = id.value ?? '';
      const authorityLabel = document.createElement('label');
      authorityLabel.className = 'form-field';
      authorityLabel.append('Authority', authority);
      const valueLabel = document.createElement('label');
      valueLabel.className = 'form-field';
      valueLabel.append('Id', value);
      fieldset.append(authorityLabel, valueLabel);
      return {
        field,
        element: fieldset,
        read: async () =>
          authority.value.trim() && value.value.trim()
            ? { authority: authority.value.trim(), value: value.value.trim() }
            : undefined,
      };
    }
    case 'object-list':
      return objectListInput(field, current);
    default: {
      const input = textInput();
      if (typeof current === 'string') input.value = current;
      return {
        field,
        element: labeled(field, input),
        read: async () => (input.value.trim() === '' ? undefined : input.value.trim()),
      };
    }
  }
}

/** A list of items, each a row of the item's fields, with rows added and removed. */
function objectListInput(field: FieldInfo, current: unknown): FieldInput {
  const fieldset = fieldsetOf(field.label);
  const rowsEl = document.createElement('div');
  const rows: { el: HTMLElement; inputs: FieldInput[] }[] = [];

  const addRow = (item: Record<string, unknown>): void => {
    const el = document.createElement('div');
    el.className = 'object-list-row';
    const inputs = (field.fields ?? []).map((sub) => fieldInput(sub, item[sub.name]));
    inputs.forEach((input) => el.appendChild(input.element));
    const row = { el, inputs };
    el.appendChild(
      createButton('Remove', 'secondary', () => {
        rows.splice(rows.indexOf(row), 1);
        el.remove();
      }),
    );
    rows.push(row);
    rowsEl.appendChild(el);
  };

  for (const item of Array.isArray(current) ? current : []) addRow(item as Record<string, unknown>);
  fieldset.append(rowsEl, createButton('Add', 'secondary', () => addRow({})));

  return {
    field,
    element: fieldset,
    read: async () => {
      const items: Record<string, unknown>[] = [];
      for (const row of rows) {
        const item: Record<string, unknown> = {};
        for (const input of row.inputs) {
          const value = await input.read();
          if (value !== undefined) item[input.field.name] = value;
        }
        items.push(item);
      }
      return items;
    },
  };
}

/** The first required field left empty, if any. */
export function missingRequired(fields: FieldInfo[], value: Record<string, unknown>): FieldInfo | undefined {
  return fields.find((f) => f.required && !f.reserved && (value[f.name] === undefined || value[f.name] === ''));
}
`;
}
