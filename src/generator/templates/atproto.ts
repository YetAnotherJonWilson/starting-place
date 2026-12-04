/**
 * The project's `src/config/environment.ts` and `src/atproto/` files, carried from the old
 * generator's `config/Environment.ts` and `atproto/` (`builder/generator-spec.md` § 1 point 3,
 * in appspec-design) with the input side rewritten for the AppSpec's data types.
 *
 * Sign-in (entry 40 points 4 and 6): the app derives its client from the page's address, as
 * the wizard does, with no Vite environment: on a loopback address it is the loopback client;
 * anywhere else its client is `client-metadata.json` beside `index.html`, and the sign-in
 * returns to that same address. Its scope is `atproto` plus `repo:` for each of its types, and
 * `blob:*` when a type holds a file.
 */

import type { DataType, Field, SubField } from "../../types/appspec";
import { comment, lit, prop } from "../code";
import { isReservedField } from "../lexicon";
import type { ProjectPlan, TypePlan } from "../plan";

/** The app's sign-in scope. */
export function scopeOf(plan: ProjectPlan): string {
  // Write permission only for the types the app saves to: those a form or a checklist binds
  // (build-log entry 52). Reading needs none, so a type only shown, such as the person's
  // Bluesky profile, is not asked for.
  const writers = new Set(
    plan.components.filter((c) => c.kind === "form" || c.kind === "checklist").flatMap((c) => c.types.map((t) => t.nsid)),
  );
  const written = plan.types.filter((t) => writers.has(t.nsid));
  const parts = ["atproto", ...written.map((t) => `repo:${t.nsid}`)];
  const holdsFile = (f: Field | SubField): boolean => f.type === "blob" || (f.type === "object-list" && f.fields.some(holdsFile));
  if (written.some((t) => t.type.fields.some(holdsFile))) parts.push("blob:*/*");
  return parts.join(" ");
}

export function environmentTs(scope: string): string {
  return `/**
 * Sign-in settings, derived from the address the page is served from.
 *
 * On a loopback address (\`npm run dev\` serves http://127.0.0.1:8080/) the app is the
 * loopback client and needs no published settings. Anywhere else its client is the
 * client-metadata.json file beside index.html, and the sign-in returns to that same address.
 */

export const SCOPE = ${lit(scope)};
const HANDLE_RESOLVER = 'https://bsky.social';
const LOOPBACK_HOSTS = ['127.0.0.1', '[::1]', 'localhost'];

export interface OAuthConfig {
  clientId: string;
  redirectUri: string;
  scope: string;
  handleResolver: string;
  isDev: boolean;
}

/** The loopback client id: http://localhost carrying the redirect address and the scope. */
export function loopbackClientId(redirectUri: string, scope: string): string {
  const params = new URLSearchParams([
    ['redirect_uri', redirectUri],
    ['scope', scope],
  ]);
  return \`http://localhost?\${params}\`;
}

/**
 * The address of the folder index.html is served from, ending in a slash: the page's base,
 * which a deployed copy sets to its root.
 */
export function baseAddress(): string {
  return new URL('.', document.baseURI).href;
}

/** Whether the page is served from this computer, where the loopback client is used. */
export function isLoopback(): boolean {
  return LOOPBACK_HOSTS.includes(window.location.hostname);
}

let cached: OAuthConfig | null = null;

export function getOAuthConfig(): OAuthConfig {
  if (cached) return cached;
  const base = baseAddress();
  cached = isLoopback()
    ? {
        clientId: loopbackClientId(base, SCOPE),
        redirectUri: base,
        scope: SCOPE,
        handleResolver: HANDLE_RESOLVER,
        isDev: true,
      }
    : {
        clientId: \`\${base}client-metadata.json\`,
        redirectUri: base,
        scope: SCOPE,
        handleResolver: HANDLE_RESOLVER,
        isDev: false,
      };
  return cached;
}
`;
}

export function authTs(): string {
  return `import {
  BrowserOAuthClient,
  atprotoLoopbackClientMetadata,
  type OAuthSession,
} from '@atproto/oauth-client-browser';
import { getOAuthConfig } from '../config/environment.js';

// OAuth client and session state
let oauthClient: BrowserOAuthClient | null = null;
let session: OAuthSession | null = null;

// User profile data interface
export interface UserProfile {
  displayName: string;
  handle: string;
  did: string;
}

// Session restoration result
export interface SessionRestoreResult {
  session: OAuthSession;
  state?: string;
}

/**
 * Initialize the OAuth client: the loopback client on this computer, the published
 * client-metadata.json anywhere else. The sign-in return comes back in the query, leaving
 * the address's fragment to the app's views.
 */
export async function initOAuthClient(): Promise<void> {
  const config = getOAuthConfig();

  if (config.isDev) {
    oauthClient = new BrowserOAuthClient({
      handleResolver: config.handleResolver,
      clientMetadata: atprotoLoopbackClientMetadata(config.clientId),
      responseMode: 'query',
    });
  } else {
    oauthClient = await BrowserOAuthClient.load({
      clientId: config.clientId,
      handleResolver: config.handleResolver,
      responseMode: 'query',
    });
  }
}

function client(): BrowserOAuthClient {
  if (!oauthClient) throw new Error('Sign-in is not ready yet.');
  return oauthClient;
}

/**
 * Sign in with an AT Protocol handle. The page leaves for the person's server.
 */
export async function signIn(handle: string): Promise<void> {
  if (!handle) {
    throw new Error('Handle is required');
  }

  await client().signIn(handle, {
    state: JSON.stringify({ returnTo: window.location.href }),
    signal: new AbortController().signal,
  });
}

/**
 * Sign out the current user
 */
export async function signOut(): Promise<void> {
  if (session) {
    await client().revoke(session.sub);
  }
  session = null;
}

/**
 * Restore session from browser storage, or finish a sign-in that just returned
 */
export async function restoreSession(): Promise<SessionRestoreResult | null> {
  const result = await client().init();

  if (result) {
    session = result.session;
    return result.state ? { session: result.session, state: result.state } : { session: result.session };
  }

  return null;
}

/**
 * Get the current user's profile information.
 * Uses unauthenticated fetch since getProfile is a public endpoint.
 */
export async function getUserProfile(): Promise<UserProfile> {
  if (!session) {
    throw new Error('No active session');
  }

  const did = session.sub;

  try {
    // getProfile is public via the AppView — no auth needed
    const res = await fetch(
      \`https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile?actor=\${encodeURIComponent(did)}\`,
    );
    if (!res.ok) throw new Error(\`\${res.status}\`);
    const data = await res.json() as { displayName?: string; handle: string };
    return {
      displayName: data.displayName ?? '',
      handle: data.handle,
      did,
    };
  } catch {
    // Fallback for loopback mode
    return {
      displayName: '',
      handle: did,
      did,
    };
  }
}

/**
 * Get the current session
 */
export function getSession(): OAuthSession | null {
  return session;
}
`;
}

export function sessionTs(plan: ProjectPlan): string {
  const loaded = plan.loaded.map((t) => lit(t.key)).join(", ");
  return `/**
 * Session management for user authentication and data loading
 */

import { getOwnRecord, listRecords, loadOwnServer } from './api.js';
import { TYPES, type TypeKey } from './types.js';
import { storeManager } from '../store.js';
import {
  restoreSession as restoreAuthSession,
  getUserProfile,
  getSession,
} from './auth.js';

/** The record types loaded from the person's repo when the app opens. */
const LOADED_TYPES: TypeKey[] = [${loaded}];

export async function updateUserInfo(): Promise<void> {
  try {
    const profile = await getUserProfile();

    const userDisplayNameEl = document.getElementById('userDisplayName') as HTMLElement;
    const userHandleEl = document.getElementById('userHandle') as HTMLElement;
    const userDidEl = document.getElementById('userDid') as HTMLElement;

    userDisplayNameEl.textContent = profile.displayName;
    userHandleEl.textContent = profile.handle;
    userDidEl.textContent = profile.did;
  } catch (error) {
    console.error('Failed to update user info:', error);
  }
}

export async function loadUserData(): Promise<void> {
  if (!getSession()) return;

  await loadOwnServer();
  await Promise.all(
    LOADED_TYPES.map(async (key) => {
      try {
        // A type each person keeps one of is the one record "self"; any other, every record.
        const records = TYPES[key].singleton ? await getOwnRecord(key) : await listRecords(key);
        storeManager.setRecords(key, records);
        console.log(\`Loaded \${records.length} \${key} records\`);
      } catch (error) {
        const errorMsg = error instanceof Error ? error.message : 'Unknown error';
        console.error(\`Failed to load \${key} records:\`, errorMsg);
      }
    }),
  );
}

export async function restoreSession(): Promise<{
  session: { sub: string };
  state?: string;
} | null> {
  try {
    return await restoreAuthSession();
  } catch (error) {
    console.error('Session restoration error:', error);
    return null;
  }
}
`;
}

/** A field's value type in the generated code. */
function valueType(field: Field | SubField, plan: ProjectPlan, owner: string): string {
  switch (field.type) {
    case "text":
    case "id":
    case "date":
    case "created":
    case "enum":
      return "string";
    case "number":
      return "number";
    case "yes-no":
      return "boolean";
    case "reference":
      return "StrongRef";
    case "list-of-reference":
      return "StrongRef[]";
    case "blob":
      return "BlobValue";
    case "external-id":
      return "ExternalId";
    case "provenance":
      return "Provenance";
    case "object-list":
      return `${owner}${pascalOf(field.name)}Item[]`;
    case "record-snapshot": {
      const target = plan.types.find((t) => t.type.id === field.snapshotOf);
      return target ? `Partial<${target.pascal}Value>` : "Record<string, unknown>";
    }
  }
}

function pascalOf(name: string): string {
  const p = name.replace(/[^A-Za-z0-9]+(.)?/g, (_m, c: string | undefined) => (c ? c.toUpperCase() : ""));
  return p.charAt(0).toUpperCase() + p.slice(1);
}

function fieldLines(fields: readonly (Field | SubField)[], plan: ProjectPlan, owner: string): string {
  return fields.map((f) => `  ${prop(f.name)}${f.required ? "" : "?"}: ${valueType(f, plan, owner)};`).join("\n");
}

/** A field's description for the generated components: its kind and settings. */
function fieldInfo(type: DataType, field: Field | SubField, plan: ProjectPlan, indent: string): string {
  const parts = [`name: ${lit(field.name)}`, `label: ${lit(labelOf(field.name))}`, `kind: ${lit(field.type)}`, `required: ${field.required}`];
  if (field.type === "enum") parts.push(`values: ${JSON.stringify(field.values)}`);
  if (field.type === "reference" || field.type === "list-of-reference") {
    const target = plan.types.find((t) => t.type.id === field.refTarget);
    if (target) parts.push(`refTarget: ${lit(target.key)}`);
  }
  if (field.type === "blob" && field.accept) parts.push(`accept: ${JSON.stringify(field.accept)}`);
  if (field.type === "external-id" && field.authorities) parts.push(`authorities: ${JSON.stringify(field.authorities)}`);
  if (field.type === "object-list") {
    const inner = field.fields.map((s) => `${indent}    ${fieldInfo(type, s, plan, indent + "  ")},`).join("\n");
    parts.push(`fields: [\n${inner}\n${indent}  ]`);
  }
  if ("snapshotOf" in field) {
    const target = plan.types.find((t) => t.type.id === field.snapshotOf);
    if (target) parts.push(`snapshotOf: ${lit(target.key)}`);
  }
  if (field.type !== "object-list" && isReservedField(type, field as Field)) parts.push("reserved: true");
  return `{ ${parts.join(", ")} }`;
}

/** A field's label on screen: its name split into words, the first capitalized ("createdAt" gives "Created at"). */
export function labelOf(name: string): string {
  const words = name
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim()
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function typeBlock(t: TypePlan, plan: ProjectPlan): string {
  const objectLists = t.type.fields.filter((f) => f.type === "object-list");
  const items = objectLists
    .map((f) => (f.type === "object-list" ? `export type ${t.pascal}${pascalOf(f.name)}Item = {\n${fieldLines(f.fields, plan, t.pascal)}\n};\n\n` : ""))
    .join("");
  return `${items}/** A ${comment(t.type.name)} record's contents (${t.nsid}). */
export type ${t.pascal}Value = {
${fieldLines(t.type.fields, plan, t.pascal)}
};

export interface ${t.pascal}Record {
  uri: string;
  cid: string;
  value: ${t.pascal}Value;
}
`;
}

export function typesTs(plan: ProjectPlan): string {
  const keys = plan.types.map((t) => lit(t.key));
  // An app with no records still compiles its record code, over no keys at all.
  const typeKey = keys.length > 0 ? keys.join(" | ") : "string";
  const infos = plan.types
    .map((t) => {
      const editedMark = t.type.fields.find((f) => f.name === "userEdited" && isReservedField(t.type, f));
      const idField = t.type.fields.find((f) => f.type === "id");
      const createdField = t.type.fields.find((f) => f.type === "created");
      const lines = [
        `    key: ${lit(t.key)},`,
        `    name: ${lit(t.type.name)},`,
        `    collection: ${lit(t.nsid)},`,
        `    singleton: ${t.type.cardinality === "singleton"},`,
        ...(idField ? [`    idField: ${lit(idField.name)},`] : []),
        ...(createdField ? [`    createdField: ${lit(createdField.name)},`] : []),
        ...(editedMark ? [`    editedMark: ${lit(editedMark.name)},`] : []),
        `    fields: [`,
        ...t.type.fields.map((f) => `      ${fieldInfo(t.type, f, plan, "    ")},`),
        `    ],`,
      ];
      return `  ${prop(t.key)}: {\n${lines.join("\n")}\n  },`;
    })
    .join("\n");

  return `/**
 * Shared type definitions for the app: each record type's contents, and the description of
 * its fields the components build their screens from.
 */

/** A pointer to one record, by its address and content hash (com.atproto.repo.strongRef). */
export interface StrongRef {
  uri: string;
  cid: string;
}

/** An uploaded file, as a record holds it. */
export interface BlobValue {
  ref: unknown;
  mimeType: string;
  size: number;
}

/** An id in an outside catalog, under its authority (tmdb, isbn...). */
export interface ExternalId {
  authority: string;
  value: string;
}

/** Where a copied record came from. */
export interface Provenance {
  sourceUri: string;
  author: string;
}

${plan.types.map((t) => typeBlock(t, plan)).join("\n")}
/** Any record of the app's types. */
export interface AppRecord {
  uri: string;
  cid: string;
  value: Record<string, unknown>;
}

export type FieldKind =
  | 'text'
  | 'number'
  | 'yes-no'
  | 'date'
  | 'reference'
  | 'list-of-reference'
  | 'enum'
  | 'id'
  | 'created'
  | 'blob'
  | 'object-list'
  | 'external-id'
  | 'provenance'
  | 'record-snapshot';

export interface FieldInfo {
  name: string;
  label: string;
  kind: FieldKind;
  required: boolean;
  /** An enum's choices. */
  values?: string[];
  /** The type a reference points at. */
  refTarget?: TypeKey;
  /** A file's accepted types. */
  accept?: string[];
  /** An external id's authorities. */
  authorities?: string[];
  /** A list's item fields. */
  fields?: FieldInfo[];
  /** The type a snapshot copies. */
  snapshotOf?: TypeKey;
  /** Filled by the app itself, never shown in a form. */
  reserved?: boolean;
}

export interface TypeInfo {
  key: TypeKey;
  name: string;
  /** The record type name. */
  collection: string;
  /** One record per person, under the key "self". */
  singleton: boolean;
  /** The field holding the record's own key. */
  idField?: string;
  /** The field holding the time the record was first saved. */
  createdField?: string;
  /** The field marking a record the person has edited. */
  editedMark?: string;
  fields: FieldInfo[];
}

export type TypeKey = ${typeKey};

export const TYPES: Record<TypeKey, TypeInfo> = {
${infos}
};

export type StoreType = Record<TypeKey, AppRecord[]>;
`;
}

export function apiTs(plan: ProjectPlan): string {
  const wrappers = plan.types
    .map(
      (t) => `/** Every ${comment(t.type.name)} record in the person's repo. */
export async function list${t.pascal}Records(): Promise<${t.pascal}Record[]> {
  return (await listRecords(${lit(t.key)})) as ${t.pascal}Record[];
}

/** Save a ${comment(t.type.name)} record: a new one, or the one at \`uri\`. */
export async function save${t.pascal}(value: ${t.pascal}Value, uri?: string): Promise<${t.pascal}Record> {
  return (await saveRecord(${lit(t.key)}, value, uri)) as ${t.pascal}Record;
}

/** Delete the ${comment(t.type.name)} record at \`uri\`. */
export async function delete${t.pascal}(uri: string): Promise<void> {
  await deleteRecord(${lit(t.key)}, uri);
}
`,
    )
    .join("\n");
  const typeImports = plan.types.map((t) => `\n  type ${t.pascal}Record,\n  type ${t.pascal}Value,`).join("");

  return `/**
 * Reading and writing the person's records, in their own repo.
 */

import { Agent } from '@atproto/api';
import { getSession } from './auth.js';
import {
  TYPES,
  type AppRecord,
  type TypeKey,${typeImports}
} from './types.js';

// Helper: the signed-in agent and the person's DID
function signedIn(): { agent: Agent; did: string } {
  const session = getSession();
  if (!session) {
    throw new Error('User not logged in. Please sign in first.');
  }
  return { agent: new Agent(session), did: session.sub };
}

/** A record's key: the last part of its address. */
export function rkeyOf(uri: string): string {
  return uri.split('/').pop() ?? '';
}

const SORTABLE_BASE32 = '234567abcdefghijklmnopqrstuvwxyz';
let lastMicros = 0;

/** A new record key: a timestamp id, later keys sorting after earlier ones. */
export function nextTid(): string {
  let micros = Date.now() * 1000;
  if (micros <= lastMicros) micros = lastMicros + 1;
  lastMicros = micros;
  let value = (BigInt(micros) << 10n) | BigInt(Math.floor(Math.random() * 1024));
  let tid = '';
  for (let i = 0; i < 13; i++) {
    tid = SORTABLE_BASE32.charAt(Number(value & 31n)) + tid;
    value >>= 5n;
  }
  return tid;
}

/** Every record of a type in the person's repo. */
export async function listRecords(key: TypeKey): Promise<AppRecord[]> {
  const { agent, did } = signedIn();
  const records: AppRecord[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 20; page++) {
    const response = await agent.com.atproto.repo.listRecords({
      repo: did,
      collection: TYPES[key].collection,
      limit: 100,
      ...(cursor ? { cursor } : {}),
    });
    for (const record of response.data.records) {
      records.push({ uri: record.uri, cid: record.cid, value: record.value as Record<string, unknown> });
    }
    cursor = response.data.cursor;
    if (!cursor) break;
  }
  return records;
}

/**
 * The person's one record of a type they keep one of, under the key "self", or none. Reading
 * needs no permission beyond signing in.
 */
export async function getOwnRecord(key: TypeKey): Promise<AppRecord[]> {
  const { agent, did } = signedIn();
  try {
    const response = await agent.com.atproto.repo.getRecord({ repo: did, collection: TYPES[key].collection, rkey: 'self' });
    return [{ uri: response.data.uri, cid: response.data.cid ?? '', value: response.data.value as Record<string, unknown> }];
  } catch (error) {
    const e = error as { error?: string; message?: string };
    if (e.error === 'RecordNotFound' || /Could not locate record/i.test(e.message ?? '')) return [];
    throw error;
  }
}

/** The person's own server, where their files are kept; known once \`loadOwnServer\` has run. */
let ownServer: string | null = null;

/** Find the person's own server from the sign-in. */
export async function loadOwnServer(): Promise<void> {
  const session = getSession();
  if (!session) return;
  try {
    ownServer = (await session.getTokenInfo()).aud.replace(/[/]$/, '');
  } catch (error) {
    console.error('Could not find your server:', error);
  }
}

/** A file's content id, from the shapes a record's file value comes in. */
function blobCid(value: unknown): string | null {
  if (value === null || typeof value !== 'object') return null;
  const v = value as { ref?: unknown; cid?: unknown; toJSON?: () => unknown };
  const ref = v.ref as { $link?: unknown; toString?: () => string } | null | undefined;
  if (ref && typeof ref.$link === 'string') return ref.$link;
  if (typeof v.toJSON === 'function') {
    const j = v.toJSON() as { ref?: { $link?: unknown }; cid?: unknown } | null;
    if (j && j.ref && typeof j.ref.$link === 'string') return j.ref.$link;
    if (j && typeof j.cid === 'string') return j.cid;
  }
  if (ref && typeof ref.toString === 'function') {
    const text = ref.toString();
    if (text && text !== '[object Object]') return text;
  }
  return typeof v.cid === 'string' ? v.cid : null;
}

/**
 * The address of a file held in the person's own record at \`uri\`: their server's
 * com.atproto.sync.getBlob, which needs no sign-in. Null for anyone else's record.
 */
export function blobUrl(uri: string, value: unknown): string | null {
  const did = /^at:[/][/]([^/]+)[/]/.exec(uri)?.[1];
  const cid = blobCid(value);
  if (!did || !cid || !ownServer || did !== getSession()?.sub) return null;
  return \`\${ownServer}/xrpc/com.atproto.sync.getBlob?did=\${encodeURIComponent(did)}&cid=\${encodeURIComponent(cid)}\`;
}

/** Save a record: a new one, or the one at \`uri\`. A singleton is always the record "self". */
export async function saveRecord(key: TypeKey, value: Record<string, unknown>, uri?: string): Promise<AppRecord> {
  const { agent, did } = signedIn();
  const info = TYPES[key];
  const rkey = uri ? rkeyOf(uri) : info.singleton ? 'self' : nextTid();
  const record: Record<string, unknown> = { ...value, $type: info.collection };
  if (info.idField && record[info.idField] === undefined) record[info.idField] = rkey;
  if (info.createdField && record[info.createdField] === undefined) record[info.createdField] = new Date().toISOString();

  const response = await agent.com.atproto.repo.putRecord({
    repo: did,
    collection: info.collection,
    rkey,
    record,
  });

  return { uri: response.data.uri, cid: response.data.cid, value: record };
}

/** Delete the record at \`uri\`. */
export async function deleteRecord(key: TypeKey, uri: string): Promise<void> {
  const { agent, did } = signedIn();
  await agent.com.atproto.repo.deleteRecord({
    repo: did,
    collection: TYPES[key].collection,
    rkey: rkeyOf(uri),
  });
}

/** Upload a file; the returned value goes in a record's file field. */
export async function uploadFile(file: File): Promise<unknown> {
  const { agent } = signedIn();
  const response = await agent.uploadBlob(file, { encoding: file.type || 'application/octet-stream' });
  return response.data.blob;
}
${wrappers ? "\n" + wrappers : ""}`;
}
