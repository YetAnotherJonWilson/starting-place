/**
 * An in-memory R2 bucket with the calls the worker makes, for the worker's unit tests and the
 * browser tests that serve a deployed app through the worker (`e2e/support/deployed-app.ts`).
 * Free of Vitest, so Playwright can load it.
 */

interface Stored { body: Uint8Array; contentType?: string; etag: string }

/** An in-memory R2 bucket: get (with If-None-Match), put, list (paged by `pageSize`), delete. */
export function fakeBucket(pageSize = 2): R2Bucket & { store: Map<string, Stored> } {
  const store = new Map<string, Stored>();
  let n = 0;
  const objectOf = (key: string, s: Stored, withBody: boolean) => ({
    key,
    httpEtag: `"${s.etag}"`,
    writeHttpMetadata(headers: Headers) {
      if (s.contentType) headers.set("Content-Type", s.contentType);
    },
    ...(withBody
      ? {
          body: new Response(s.body).body,
          text: async () => new TextDecoder().decode(s.body),
          json: async () => JSON.parse(new TextDecoder().decode(s.body)),
        }
      : {}),
  });
  const bucket = {
    store,
    async get(key: string, opts?: { onlyIf?: Headers }) {
      const s = store.get(key);
      if (!s) return null;
      const match = opts?.onlyIf instanceof Headers ? opts.onlyIf.get("If-None-Match") : null;
      return objectOf(key, s, match !== `"${s.etag}"`);
    },
    async put(key: string, value: string | Uint8Array, opts?: { httpMetadata?: { contentType?: string } }) {
      const body = typeof value === "string" ? new TextEncoder().encode(value) : value;
      const s: Stored = { body, etag: `e${++n}`, ...(opts?.httpMetadata?.contentType ? { contentType: opts.httpMetadata.contentType } : {}) };
      store.set(key, s);
      return objectOf(key, s, false);
    },
    async list(opts: { prefix?: string; cursor?: string }) {
      const keys = [...store.keys()].filter((k) => k.startsWith(opts.prefix ?? "")).sort();
      const start = Number(opts.cursor ?? 0);
      const page = keys.slice(start, start + pageSize);
      const truncated = start + pageSize < keys.length;
      return { objects: page.map((k) => ({ key: k })), truncated, ...(truncated ? { cursor: String(start + pageSize) } : {}), delimitedPrefixes: [] };
    },
    async delete(keys: string | string[]) {
      for (const k of Array.isArray(keys) ? keys : [keys]) store.delete(k);
    },
  };
  return bucket as unknown as R2Bucket & { store: Map<string, Stored> };
}
