// Compiles the stylesheet every built app carries, `src/generator/templates/basecoat.css`:
// Basecoat's Vega style (MIT, https://basecoat.dev) through Tailwind 4, trimmed to the pieces
// the generated apps use. Run it once per wizard release, when Basecoat is updated or a built-in
// starts using another piece (`npm run basecoat`), and commit the result: the wizard's build and
// its tests read the committed file. The colors and sizes are not here: Generate writes them
// into each app's `theme.css` from a token file (`src/generator/tokens/`).
import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import postcss from 'postcss';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'src/generator/templates/basecoat.css');
const ENTRY = join(ROOT, '.basecoat-entry.css');
const COMPILED = join(ROOT, '.basecoat-compiled.css');

/** The Basecoat pieces the built-ins use, by their file names in `basecoat-css/dist/components`. */
const PIECES = ['alert', 'button', 'card', 'checkbox', 'field', 'input', 'item', 'label', 'native-select', 'table', 'textarea'];

const require = createRequire(import.meta.url);
const pkgDir = dirname(require.resolve('basecoat-css/package.json'));
const version = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8')).version;

/** Every class named in a selector. */
const classesOf = (selector) => [...selector.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)].map((m) => m[1]);

// The classes the chosen pieces own; a selector naming any other class belongs to a piece left out.
const keep = new Set();
for (const piece of PIECES) {
  const source = readFileSync(join(pkgDir, 'dist/components', `${piece}.css`), 'utf8');
  for (const name of classesOf(source.replace(/\/\*[\s\S]*?\*\//g, ''))) keep.add(name);
}
keep.delete('dark'); // built apps stay light (ruled 2026-12-17)

writeFileSync(ENTRY, '@import "tailwindcss" source(none);\n@import "basecoat-css/vega.css";\n');
try {
  execFileSync(join(ROOT, 'node_modules/.bin/tailwindcss'), ['-i', ENTRY, '-o', COMPILED, '--minify'], { cwd: ROOT, stdio: 'inherit' });
  const root = postcss.parse(readFileSync(COMPILED, 'utf8'));

  /** Drops each selector that names a class outside `keep`, then every rule and block left empty. */
  const trim = (container) => {
    container.each((node) => {
      if (node.type === 'rule') {
        const kept = node.selectors.filter((s) => classesOf(s).every((c) => keep.has(c)));
        if (kept.length === 0) return void node.remove();
        node.selectors = kept;
      }
      if (node.nodes) {
        trim(node);
        if (node.nodes.length === 0) node.remove();
      }
    });
  };
  trim(root);

  const header = `/* Basecoat ${version} (MIT License, https://basecoat.dev), Vega style, compiled with Tailwind 4 by scripts/build-basecoat.mjs; do not edit. Trimmed to: ${PIECES.join(', ')}. */\n`;
  writeFileSync(OUT, header + root.toString() + '\n');
  console.log(`basecoat.css: ${readFileSync(OUT).length} bytes`);
} finally {
  rmSync(ENTRY, { force: true });
  rmSync(COMPILED, { force: true });
}
