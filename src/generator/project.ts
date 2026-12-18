/**
 * The generator: a finished AppSpec to the source project the ZIP holds
 * (`builder/generator-spec.md` § 1 points 1 to 3, in appspec-design;
 * `notes/build-log.md` entry 40). TypeScript, one file per view and per component, with
 * the file list of § 1 point 2:
 *
 * `package.json`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `.env.example`,
 * `index.html`, `basecoat.css`, `theme.css`, `styles.css`, `src/main.ts`, `src/router.ts`, `src/store.ts`, `src/ui.ts`,
 * `src/config/environment.ts`, `src/atproto/{auth,session,api,types}.ts`, `src/views/*`,
 * `src/components/*`, `lexicons/*`, `README.md`, `tests/store.test.ts` and `appspec.json`; and
 * `src/inlay.ts` when a component is a compiled Inlay component.
 *
 * Every import of the app's own files ends in `.js`, nothing reads Vite's environment, and
 * the TypeScript is only what can be stripped without rewriting code, so the deployed copy
 * is the same source with its types stripped.
 */

import type { AppSpec } from "../types/appspec";
import type { GeneratedFile } from "./files";
import { newLexicons, type Naming } from "./names";
import { STRONG_REF_DOC, STRONG_REF_NSID, usesStrongRef } from "./lexicon";
import { planProject } from "./plan";
import { fetchInlayRecords, type FetchFn, type InlayRecords } from "./inlay";
import { inlayCss, inlayTs } from "./templates/inlay";
import { envExample, packageJson, tsconfigJson, viteConfig, vitestConfig } from "./templates/config";
import { basecoatCss, indexHtml, stylesCss } from "./templates/page";
import { themeCss } from "./theme";
import { mainTs, routerTs, storeTs, uiTs } from "./templates/app";
import { apiTs, authTs, environmentTs, scopeOf, sessionTs, typesTs } from "./templates/atproto";
import { viewTs } from "./templates/view";
import { componentTs } from "./templates/components";
import { readmeMd, storeTestTs } from "./templates/readme";

/** Where a lexicon document sits in the project: its name's segments as folders. */
export function lexiconPath(nsid: string): string {
  return `lexicons/${nsid.split(".").join("/")}.json`;
}

/** The app's sign-in scope, as its generated sign-in asks for it; the deploy sends the same to the worker's client metadata. */
export function appScope(spec: AppSpec, naming: Naming): string {
  return scopeOf(planProject(spec, naming));
}

/**
 * The source project, its Inlay components compiled from `inlay`, the component records by
 * AT-URI; without them each Inlay component is a placeholder. `generateProject` fetches them.
 */
export function sourceProject(spec: AppSpec, naming: Naming, inlay?: InlayRecords): GeneratedFile[] {
  const plan = planProject(spec, naming, inlay);
  const hasInlay = plan.components.some((p) => p.kind === "inlay");
  const scope = scopeOf(plan);
  const files: GeneratedFile[] = [];
  const add = (path: string, content: string): void => {
    files.push({ path, content });
  };

  add("package.json", packageJson(spec));
  add("tsconfig.json", tsconfigJson());
  add("vite.config.ts", viteConfig(spec.app.name, scope));
  add("vitest.config.ts", vitestConfig());
  add(".env.example", envExample());
  add("index.html", indexHtml({ title: spec.app.name, script: "./src/main.ts" }));
  add("basecoat.css", basecoatCss());
  add("theme.css", themeCss());
  add("styles.css", stylesCss() + (hasInlay ? inlayCss() : ""));

  add("src/main.ts", mainTs());
  add("src/router.ts", routerTs(plan));
  add("src/store.ts", storeTs(plan));
  add("src/ui.ts", uiTs());
  if (hasInlay) add("src/inlay.ts", inlayTs());

  add("src/config/environment.ts", environmentTs(scope));
  add("src/atproto/auth.ts", authTs());
  add("src/atproto/session.ts", sessionTs(plan));
  add("src/atproto/api.ts", apiTs(plan));
  add("src/atproto/types.ts", typesTs(plan));

  for (const v of plan.views) add(`src/views/${v.file}.ts`, viewTs(plan, v));
  for (const p of plan.components) add(`src/components/${p.file}.ts`, componentTs(plan, p));

  for (const { nsid, doc } of newLexicons(spec, naming)) add(lexiconPath(nsid), JSON.stringify(doc, null, 2) + "\n");
  if ((spec.dataTypes ?? []).some((t) => t.source === "new" && usesStrongRef(t))) {
    add(lexiconPath(STRONG_REF_NSID), JSON.stringify(STRONG_REF_DOC, null, 2) + "\n");
  }

  add("README.md", readmeMd(plan));
  add("tests/store.test.ts", storeTestTs());
  add("appspec.json", JSON.stringify(spec, null, 2) + "\n");

  return files;
}

/**
 * The source project at Generate: the Inlay component records the AppSpec refers to are
 * fetched from their authors' servers first, so the generator still works from the AppSpec
 * alone.
 */
export async function generateProject(spec: AppSpec, naming: Naming, fetchFn?: FetchFn): Promise<GeneratedFile[]> {
  return sourceProject(spec, naming, await fetchInlayRecords(spec, fetchFn));
}
