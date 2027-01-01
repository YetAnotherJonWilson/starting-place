/**
 * A deployed app served at its own host by the worker itself (`worker/index.ts`), as on
 * starting.place (build-log entry 54): the app's files stored in an in-memory bucket the
 * way a deploy stores them, the page's requests to the app's origin, and to the wizard's
 * `/gen-libs/`, answered by the worker, which hands the library files to the dev server.
 *
 * Playwright adds a cross-origin header to every answer it gives a request from another
 * origin, so whether the worker sends its own on `/gen-libs/` is checked by the worker's unit
 * tests, not here.
 *
 * The worker's modules are loaded by address, not imported by name, so the browser tests'
 * type check does not take in the worker's Cloudflare types.
 */
import type { Page } from '@playwright/test';
import type { GeneratedFile } from '../../src/generator/files';

interface Site { did: string; handle: string; slug: string; appId: string; scope: string }
interface Fetcher { fetch(request: Request): Promise<Response> }
interface Bucket { put(key: string, value: string): Promise<unknown> }
interface WorkerModules {
  worker: { fetch(request: Request, env: unknown, ctx: unknown): Promise<Response> };
  fakeBucket(pageSize?: number): Bucket;
  siteKey(label: string): string;
  versionPrefix(label: string, version: string): string;
  writeFiles(env: unknown, prefix: string, files: { path: string; bytes: string | Uint8Array }[]): Promise<void>;
}

async function workerModules(): Promise<WorkerModules> {
  const load = (path: string): Promise<Record<string, unknown>> => import(new URL(path, import.meta.url).href);
  const [index, bucket, apps] = await Promise.all([load('../../worker/index.ts'), load('../../worker/memory-bucket.ts'), load('../../worker/apps.ts')]);
  return {
    worker: index.default as WorkerModules['worker'],
    fakeBucket: bucket.fakeBucket as WorkerModules['fakeBucket'],
    siteKey: apps.siteKey as WorkerModules['siteKey'],
    writeFiles: apps.writeFiles as WorkerModules['writeFiles'],
    versionPrefix: apps.versionPrefix as WorkerModules['versionPrefix'],
  };
}

export interface Served {
  /** Console errors, uncaught errors and failed requests the page saw. */
  errors: string[];
  /** The packed library files loaded, as `<status> <path>`. */
  libraries: string[];
}

/**
 * Serves `files` at `appOrigin` (such as `https://grocery-list--alice.starting.place`) as the
 * app `site`, and the wizard's packed libraries at `wizardOrigin`, both through the worker;
 * the worker's page files come from the dev server at `serverOrigin`. `answer` answers a
 * request itself first (a stand-in library), sent to any origin.
 */
export async function serveDeployed(
  page: Page,
  options: {
    serverOrigin: string;
    appOrigin: string;
    wizardOrigin: string;
    files: GeneratedFile[];
    site: Site;
    answer?: (url: URL) => { contentType: string; body: string } | undefined;
  },
): Promise<Served> {
  const { worker, fakeBucket, siteKey, versionPrefix, writeFiles } = await workerModules();
  const assets: Fetcher = {
    fetch: (request) => {
      const url = new URL(request.url);
      return fetch(options.serverOrigin + url.pathname + url.search);
    },
  };
  const bucket = fakeBucket(100);
  const env = { APPS: bucket, ASSETS: assets };
  // Nothing is counted here: the work left for after the answer (`worker/count.ts`) is let go.
  const ctx = { waitUntil: () => {} };
  const label = new URL(options.appOrigin).hostname.split('.')[0]!;
  await bucket.put(siteKey(label), JSON.stringify({ ...options.site, version: 'test' }));
  await writeFiles(env, versionPrefix(label, 'test'), options.files.map((f) => ({ path: f.path, bytes: typeof f.content === 'string' ? f.content : new Uint8Array(f.content) })));

  const served: Served = { errors: [], libraries: [] };
  page.on('console', (m) => {
    if (m.type() === 'error') served.errors.push(m.text());
  });
  page.on('pageerror', (e) => served.errors.push(e.message));
  page.on('requestfailed', (r) => served.errors.push('FAILED ' + r.url()));
  page.on('response', (r) => {
    const url = new URL(r.url());
    if (url.origin === options.wizardOrigin && url.pathname.startsWith('/gen-libs/')) served.libraries.push(`${r.status()} ${url.pathname}`);
  });

  const ours = (url: URL): boolean => url.origin === options.appOrigin || (url.origin === options.wizardOrigin && url.pathname.startsWith('/gen-libs/'));
  await page.route(ours, async (route) => {
    const url = new URL(route.request().url());
    const answered = options.answer?.(url);
    if (answered) {
      return route.fulfill({ status: 200, contentType: answered.contentType, headers: { 'access-control-allow-origin': '*' }, body: answered.body });
    }
    const request = new Request(url, { method: route.request().method(), headers: await route.request().allHeaders() });
    const response = await worker.fetch(request, env, ctx);
    await route.fulfill({
      status: response.status,
      headers: Object.fromEntries(response.headers),
      body: Buffer.from(await response.arrayBuffer()),
    });
  });
  return served;
}

/**
 * A stand-in for the sign-in library: already signed in as `did`, whose server is `pds`, so a
 * deployed app can be seen signed in without a real sign-in.
 */
export function standInSignIn(did: string, pds: string): string {
  return `
const session = {
  sub: '${did}',
  did: '${did}',
  async getTokenInfo() { return { aud: '${pds}/', sub: '${did}', iss: '${pds}', scope: 'atproto' }; },
  fetchHandler(pathname, init) { return fetch(new URL(pathname, '${pds}'), init); },
};
export class BrowserOAuthClient {
  static async load() { return new BrowserOAuthClient(); }
  async init() { return { session }; }
  async signIn() {}
  async revoke() {}
}
export function atprotoLoopbackClientMetadata(clientId) { return { client_id: clientId }; }
`;
}
