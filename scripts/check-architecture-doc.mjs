// The write-up check: fails when `docs/architecture.md` no longer fits the code. Every file and
// folder it names must exist, and its table of addresses must give the pages `src/ui/routes.ts`
// gives. Run from the repo root: `npm run check:docs`.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import ts from 'typescript';

const ROOT = process.cwd();
const DOC = 'docs/architecture.md';
const ROUTES = 'src/ui/routes.ts';
const PAGES_HEADING = '## 4. The pages';

for (const file of [DOC, ROUTES]) {
  if (!existsSync(resolve(ROOT, file))) {
    console.error(`check-architecture-doc: ${file} not found; run this from the repo root.`);
    process.exit(2);
  }
}

const lines = readFileSync(resolve(ROOT, DOC), 'utf8').split('\n');
const findings = [];

// ---- Every file and folder named exists ----------------------------------------------------

/** `src/ui/`, `worker/index.ts` or `wrangler.jsonc`, and no address, command or name. */
const PATH = /^(?:[\w.-]+\/)+(?:[\w.-]+)?$|^[\w-]+\.(?:html|json|jsonc|md|mjs|ts)$/;

/** What a line names: its code spans, or inside a diagram the lines of its boxes. */
function namedOn(line, inDiagram) {
  const pattern = inDiagram ? /"([^"]*)"/g : /`([^`]+)`/g;
  return [...line.matchAll(pattern)].flatMap(([, text]) => text.split('<br>')).map((text) => text.trim());
}

const paths = new Set();
let fence = null;
lines.forEach((line, at) => {
  const opened = /^```(\w*)/.exec(line);
  if (opened) {
    fence = fence === null ? opened[1] : null;
    return;
  }
  if (fence !== null && fence !== 'mermaid') return;
  for (const name of namedOn(line, fence === 'mermaid')) {
    if (!PATH.test(name)) continue;
    paths.add(name);
    if (!existsSync(resolve(ROOT, name))) findings.push(`line ${at + 1} names ${name}, which does not exist`);
  }
});

// ---- The table of addresses is what the code does ------------------------------------------

const source = readFileSync(resolve(ROOT, ROUTES), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
});
const { routeOf } = await import(`data:text/javascript,${encodeURIComponent(outputText)}`);

/** Addresses to try for a row: the row's own, with a key filled in, or some that nothing serves. */
const tried = (address) =>
  address === 'anything else' ? ['/elsewhere', '/build/a/b', '/@alice.example.com'] : [address.replace('<key>', '3k2abc')];

const headingAt = lines.indexOf(PAGES_HEADING);
const tableAt = lines.findIndex((line, at) => at > headingAt && line.startsWith('| Address '));
const rows = [];
if (headingAt !== -1 && tableAt !== -1) {
  for (let at = tableAt + 2; lines[at]?.startsWith('|'); at++) {
    rows.push({ at, cells: lines[at].split('|').slice(1, -1).map((cell) => cell.trim().replace(/^`|`$/g, '')) });
  }
}
if (rows.length === 0) findings.push(`no table of addresses was found under "${PAGES_HEADING}"`);

const pagesNamed = new Set();
for (const { at, cells: [address, signedOut, signedIn] } of rows) {
  for (const [written, isSignedIn] of [[signedOut, false], [signedIn, true]]) {
    pagesNamed.add(written);
    for (const path of tried(address)) {
      const { page } = routeOf(path, isSignedIn);
      if (page === written) continue;
      const who = isSignedIn ? 'signed in' : 'not signed in';
      findings.push(`line ${at + 1} says ${address} shows ${written} when ${who}; ${ROUTES} gives ${page} for ${path}`);
    }
  }
}
// A page added to the `Route` type under an address the table does not have yet.
if (rows.length > 0) {
  for (const [, page] of source.matchAll(/^\s*\| \{ page: "([\w-]+)"/gm)) {
    if (!pagesNamed.has(page)) findings.push(`${ROUTES} has a page the table of addresses does not: ${page}`);
  }
}

if (findings.length > 0) {
  console.error(`check-architecture-doc: ${DOC} does not fit the code. ${findings.length} found:`);
  for (const finding of findings) console.error(`  ${finding}`);
  process.exit(1);
}
console.log(`check-architecture-doc: ${paths.size} files and folders named in ${DOC} exist; ${rows.length} addresses match ${ROUTES}.`);
