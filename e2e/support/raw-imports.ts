/**
 * Loads `import x from "./file?raw"` as the file's text, as Vite does, in the browser tests'
 * own process. Playwright's loader turns every stylesheet into an empty module, so a built
 * app's stylesheet came out as an empty object and the deployed copies in `e2e/` served no
 * styles (triage B12). Called from `playwright.config.ts`, after Playwright has added its own
 * hooks, so these run first.
 */
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

export function loadRawImportsAsText(): void {
  registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier.endsWith('?raw') && context.parentURL?.startsWith('file:')) {
        return { url: new URL(specifier, context.parentURL).href, shortCircuit: true };
      }
      return nextResolve(specifier, context);
    },
    load(url, context, nextLoad) {
      if (url.startsWith('file:') && url.endsWith('?raw')) {
        const text = readFileSync(fileURLToPath(url.slice(0, -'?raw'.length)), 'utf8');
        return { format: 'module', source: `export default ${JSON.stringify(text)};`, shortCircuit: true };
      }
      return nextLoad(url, context);
    },
  });
}
