// The import check: fails when a file in one of the engine's folders imports from the UI's
// folder. The engine must run without a browser, for the replay suite and the headless
// driver. Run from the repo root: `npm run check:imports`.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import ts from 'typescript';

const ROOT = process.cwd();
const ENGINE_FOLDERS = ['src/engine', 'src/templates', 'src/types', 'src/driver'];
const UI_FOLDER = resolve(ROOT, 'src/ui');
const SOURCE = /\.(ts|tsx|mts|cts|js|mjs|cjs)$/;

function walk(dir) {
  const found = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) found.push(...walk(path));
    else if (SOURCE.test(name)) found.push(path);
  }
  return found;
}

/** True when the path is the UI's folder or lies inside it. */
function inUiFolder(path) {
  return path === UI_FOLDER || path.startsWith(UI_FOLDER + sep);
}

const findings = [];
let checked = 0;
for (const folder of ENGINE_FOLDERS) {
  const dir = resolve(ROOT, folder);
  if (!existsSync(dir)) {
    console.error(`check-imports: ${folder}/ not found; run this from the repo root.`);
    process.exit(2);
  }
  for (const file of walk(dir)) {
    checked += 1;
    // Every `import`, `export ... from`, `import()` and `require()` in the file.
    const { importedFiles } = ts.preProcessFile(readFileSync(file, 'utf8'), true, true);
    for (const { fileName } of importedFiles) {
      // Only a relative path can reach the UI's folder: the package has no path aliases.
      if (!fileName.startsWith('.')) continue;
      if (inUiFolder(resolve(dirname(file), fileName))) {
        findings.push(`${relative(ROOT, file)} imports ${fileName}`);
      }
    }
  }
}

if (findings.length > 0) {
  console.error(`check-imports: engine code must not import from src/ui/. ${findings.length} found:`);
  for (const finding of findings) console.error(`  ${finding}`);
  process.exit(1);
}
console.log(`check-imports: ${checked} files under ${ENGINE_FOLDERS.join(', ')}; none imports from src/ui/.`);
