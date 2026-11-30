// Packs each atproto library a generated app imports into one ES module file, listing its
// named exports (the libraries are published in the older module format), at
// `public/gen-libs/<name>.js`; Vite copies the public files into the build, so the wizard
// serves them at `/gen-libs/<name>.js`, the same files for every deployed app
// (`builder/generator-spec.md` § 1 point 1, in appspec-design). `npm run build` runs this
// first. `--if-missing` skips a library whose file is already there (the browser tests'
// server uses it).
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { build } from 'vite';
import { PACKED_FOLDER, PACKED_LIBRARIES } from '../src/generator/libraries';

const ROOT = resolve(__dirname, '..');
const OUT = join(ROOT, 'public', PACKED_FOLDER);
const ENTRIES = join(ROOT, '.pack-libs');
const ifMissing = process.argv.includes('--if-missing');

/** The library's named exports, read by loading it in a plain Node process. */
function exportNames(name: string): string[] {
  const code = `const m = await import(${JSON.stringify(name)});
(await import('node:fs')).writeSync(1, 'NAMES' + JSON.stringify(Object.keys(m)));
process.exit(0);`;
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', code], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const names = JSON.parse(out.slice(out.indexOf('NAMES') + 5)) as string[];
  return names.filter((n) => n !== 'default' && n !== '__esModule' && /^[A-Za-z_$][\w$]*$/.test(n)).sort();
}

mkdirSync(ENTRIES, { recursive: true });
for (const name of PACKED_LIBRARIES) {
  const file = join(OUT, `${name}.js`);
  if (ifMissing && existsSync(file)) continue;
  const names = exportNames(name);
  const entry = join(ENTRIES, `${name.replace(/[@/]/g, '_')}.js`);
  writeFileSync(entry, `export {\n${names.map((n) => `  ${n},`).join('\n')}\n} from ${JSON.stringify(name)};\n`);
  mkdirSync(dirname(file), { recursive: true });
  rmSync(file, { force: true });
  await build({
    configFile: false,
    root: ROOT,
    logLevel: 'warn',
    publicDir: false,
    cacheDir: join(ENTRIES, '.vite'),
    define: { 'process.env.NODE_ENV': JSON.stringify('production') },
    build: {
      outDir: dirname(file),
      emptyOutDir: false,
      copyPublicDir: false,
      minify: true,
      lib: { entry, formats: ['es'], fileName: () => `${name.split('/').pop()}.js` },
      rollupOptions: { output: { inlineDynamicImports: true } },
    },
  });
  console.log(`pack-libs: ${name} (${names.length} exports) -> public/${PACKED_FOLDER}/${name}.js`);
}
