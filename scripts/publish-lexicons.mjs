// Publishes the builder's own lexicons (lexicons/place/starting/*.json) into the
// starting.place account, which `_lexicon.starting.place` points to. Run by hand from the
// repo root:
//
//   node scripts/publish-lexicons.mjs            show what would change
//   PUBLISH_LOGIN_FILE=<path> node scripts/publish-lexicons.mjs --publish  publish it
//
// Publishing reads the account's app password from the file PUBLISH_LOGIN_FILE names,
// kept outside the repo.
// A lexicon already published with the same content is left alone.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const HANDLE = 'starting.place';
const DID = 'did:plc:fofe6qxqwtvkcxiq5nladeck';
const COLLECTION = 'com.atproto.lexicon.schema';
const DIR = 'lexicons/place/starting';

const flag = process.argv[2];
if (flag !== undefined && flag !== '--publish') {
  console.error('Usage: node scripts/publish-lexicons.mjs [--publish]');
  process.exit(1);
}

async function json(url, init) {
  const res = await fetch(url, init);
  if (!res.ok) throw new Error(`${init?.method ?? 'GET'} ${url} failed (${res.status}): ${await res.text()}`);
  return res.json();
}

const doc = await json(`https://plc.directory/${DID}`);
const pds = doc.service.find((s) => s.id === '#atproto_pds').serviceEndpoint.replace(/\/$/, '');

// The same JSON, keys in a fixed order, for comparing with what is published.
const canonical = (v) =>
  Array.isArray(v) ? v.map(canonical)
  : v !== null && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canonical(v[k])]))
  : v;
const same = (a, b) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));

const changes = [];
for (const file of readdirSync(DIR).filter((f) => f.endsWith('.json')).sort()) {
  const schema = JSON.parse(readFileSync(join(DIR, file), 'utf8'));
  if (schema.lexicon !== 1 || typeof schema.id !== 'string' || !schema.id.startsWith('place.starting.')) {
    throw new Error(`${file}: not a place.starting lexicon`);
  }
  const q = new URLSearchParams({ repo: DID, collection: COLLECTION, rkey: schema.id });
  const res = await fetch(`${pds}/xrpc/com.atproto.repo.getRecord?${q}`);
  let published;
  if (res.ok) {
    const { $type: _t, ...rest } = (await res.json()).value;
    published = rest;
  } else if (res.status !== 400 && res.status !== 404) {
    throw new Error(`getRecord ${schema.id} failed (${res.status}): ${await res.text()}`);
  }
  const state = published === undefined ? 'new' : same(published, schema) ? 'unchanged' : 'changed';
  console.log(`  ${schema.id}: ${state}`);
  if (state !== 'unchanged') changes.push(schema);
}

if (changes.length === 0) {
  console.log('Nothing to publish.');
  process.exit(0);
}
if (flag !== '--publish') {
  console.log(`\n${changes.length} to publish. Add --publish to publish.`);
  process.exit(0);
}

const loginFile = process.env.PUBLISH_LOGIN_FILE;
if (!loginFile) {
  console.error('Set PUBLISH_LOGIN_FILE to the file holding the account\'s app password.');
  process.exit(1);
}
const password = readFileSync(loginFile, 'utf8').trim();
const session = await json(`${pds}/xrpc/com.atproto.server.createSession`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ identifier: HANDLE, password }),
});
if (session.did !== DID) throw new Error(`Signed in as ${session.did}, not ${DID}. Nothing published.`);

for (const schema of changes) {
  await json(`${pds}/xrpc/com.atproto.repo.putRecord`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.accessJwt}` },
    body: JSON.stringify({ repo: DID, collection: COLLECTION, rkey: schema.id, record: { $type: COLLECTION, ...schema } }),
  });
  console.log(`Published ${schema.id}`);
}
