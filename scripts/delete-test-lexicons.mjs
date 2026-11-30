// Deletes test lexicons from the builder's account, the account the publish route writes
// every lexicon into. Run by hand from the repo root:
//
//   node scripts/delete-test-lexicons.mjs <name>            list what would be deleted
//   node scripts/delete-test-lexicons.mjs <name> --delete   delete, after you confirm
//
// <name> is one part of the lexicon name, such as the test account's name: "livetest"
// matches com.thelexfiles.livetest.temp.prefs. Only whole parts match, so "live" does not.
//
// Listing needs nothing. Deleting needs, in your shell (never in the repo):
//   BUILDER_PDS_HANDLE, BUILDER_PDS_APP_PASSWORD   the builder account the publish route uses
// and, to also remove a DNS entry once no lexicon is left under it (skipped if unset):
//   CF_DNS_API_TOKEN, CF_ZONE_ID
import { createInterface } from 'node:readline/promises';

const BUILDER_DID = 'did:plc:deh4u7fsoeqtrbtkf5eptizr';
const COLLECTION = 'com.atproto.lexicon.schema';

const [name, flag] = process.argv.slice(2);
if (!name || name.startsWith('-') || (flag && flag !== '--delete')) {
  console.error('Usage: node scripts/delete-test-lexicons.mjs <name> [--delete]');
  process.exit(1);
}

async function json(url, init) {
  const res = await fetch(url, init);
  if (!res.ok) throw new Error(`${init?.method ?? 'GET'} ${url} failed (${res.status}): ${await res.text()}`);
  return res.json();
}

async function findPds(did) {
  const doc = await json(`https://plc.directory/${did}`);
  const svc = doc.service?.find((s) => s.id === '#atproto_pds');
  if (!svc) throw new Error(`No PDS listed for ${did}`);
  return svc.serviceEndpoint.replace(/\/$/, '');
}

async function listAll(pds) {
  const names = [];
  let cursor;
  do {
    const q = new URLSearchParams({ repo: BUILDER_DID, collection: COLLECTION, limit: '100' });
    if (cursor) q.set('cursor', cursor);
    const page = await json(`${pds}/xrpc/com.atproto.repo.listRecords?${q}`);
    for (const r of page.records) names.push(r.uri.split('/').pop());
    cursor = page.cursor;
  } while (cursor);
  return names;
}

// com.thelexfiles.livetest.temp.prefs -> _lexicon.temp.livetest.thelexfiles.com
const authority = (nsid) => nsid.split('.').slice(0, -1).join('.');
const dnsName = (auth) => `_lexicon.${auth.split('.').reverse().join('.')}`;

const pds = await findPds(BUILDER_DID);
const all = await listAll(pds);
const matched = all.filter((nsid) => nsid.split('.').includes(name)).sort();

if (matched.length === 0) {
  console.log(`No lexicons with "${name}" in their name (${all.length} in the account).`);
  process.exit(0);
}
console.log(`${matched.length} of ${all.length} lexicons match "${name}":`);
for (const nsid of matched) console.log(`  ${nsid}`);

if (flag !== '--delete') {
  console.log('\nNothing deleted. Add --delete to delete these.');
  process.exit(0);
}

const handle = process.env.BUILDER_PDS_HANDLE;
const password = process.env.BUILDER_PDS_APP_PASSWORD;
if (!handle || !password) {
  console.error('\nSet BUILDER_PDS_HANDLE and BUILDER_PDS_APP_PASSWORD to delete.');
  process.exit(1);
}

const rl = createInterface({ input: process.stdin, output: process.stdout });
const answer = await rl.question(`\nDelete these ${matched.length}? Type "yes": `);
rl.close();
if (answer.trim() !== 'yes') {
  console.log('Nothing deleted.');
  process.exit(0);
}

const session = await json(`${pds}/xrpc/com.atproto.server.createSession`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ identifier: handle, password }),
});
if (session.did !== BUILDER_DID) {
  throw new Error(`Signed in as ${session.did}, not the builder account ${BUILDER_DID}. Nothing deleted.`);
}

for (const nsid of matched) {
  await json(`${pds}/xrpc/com.atproto.repo.deleteRecord`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.accessJwt}` },
    body: JSON.stringify({ repo: BUILDER_DID, collection: COLLECTION, rkey: nsid }),
  });
  console.log(`Deleted ${nsid}`);
}

const { CF_DNS_API_TOKEN: token, CF_ZONE_ID: zone } = process.env;
if (!token || !zone) {
  console.log('\nDNS entries left as they are (CF_DNS_API_TOKEN and CF_ZONE_ID not set).');
  process.exit(0);
}

const remaining = new Set(all.filter((n) => !matched.includes(n)).map(authority));
const emptied = [...new Set(matched.map(authority))].filter((a) => !remaining.has(a));
const cf = `https://api.cloudflare.com/client/v4/zones/${zone}/dns_records`;
const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
for (const auth of emptied) {
  const record = dnsName(auth);
  const found = await json(`${cf}?type=TXT&name=${encodeURIComponent(record)}`, { headers });
  if (found.result.length === 0) {
    console.log(`No DNS entry ${record} in this zone`);
    continue;
  }
  for (const r of found.result) await json(`${cf}/${r.id}`, { method: 'DELETE', headers });
  console.log(`Removed DNS entry ${record}`);
}
