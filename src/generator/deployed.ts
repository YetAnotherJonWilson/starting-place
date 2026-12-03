/**
 * The deployed copy (`builder/generator-spec.md` § 1 points 1 and 2, in appspec-design): only
 * what a browser loads. `index.html` loading `./src/main.js` with an import map, `daisyui.css`, `styles.css`,
 * and every file under `src/` with its types stripped by Sucrase. Sucrase is loaded here with a
 * dynamic import, so the wizard fetches it only at Generate.
 *
 * The packed library files are not copied into each app: the import map points at the shared
 * files the wizard's build puts at `/gen-libs/<name>.js` on its own origin, so every app loads
 * the same files. An app is served at the root of a subdomain of its own (`notes/build-log.md`
 * entry 54), so the map's addresses are whole, naming the wizard's origin, and the page's base is
 * its root, so a path that names no file, answered with `index.html`, still finds its files and
 * signs in at the root.
 */

import type { GeneratedFile } from "./files";
import { DEFAULT_THEME, indexHtml } from "./templates/page";
import { packedImportMap } from "./libraries";

/**
 * The deployed copy of a source project. `wizardOrigin` is the origin the packed libraries are
 * loaded from, such as `https://starting.place`; every path in the result is relative to the
 * app's root.
 */
export async function deployedCopy(project: GeneratedFile[], wizardOrigin: string): Promise<GeneratedFile[]> {
  if (!/^https?:\/\/[^/]+$/.test(wizardOrigin)) {
    throw new Error(`The wizard's origin must be a scheme and host with no path: ${wizardOrigin}`);
  }
  const { transform } = await import("sucrase");
  const page = project.find((f) => f.path === "index.html");
  const styles = project.find((f) => f.path === "styles.css");
  const daisyui = project.find((f) => f.path === "daisyui.css");
  if (!page || !styles || !daisyui) throw new Error("The project has no index.html, styles.css or daisyui.css.");
  const html = String(page.content);

  const files: GeneratedFile[] = [
    { path: "index.html", content: indexHtml({ title: titleOf(html), theme: themeOf(html), script: "./src/main.js", importMap: packedImportMap(wizardOrigin), base: "/" }) },
    { path: "daisyui.css", content: daisyui.content },
    { path: "styles.css", content: styles.content },
  ];
  for (const file of project) {
    if (!file.path.startsWith("src/") || !file.path.endsWith(".ts") || file.path.endsWith(".d.ts")) continue;
    const { code } = transform(String(file.content), {
      transforms: ["typescript"],
      disableESTransforms: true,
      filePath: file.path,
    });
    files.push({ path: file.path.replace(/\.ts$/, ".js"), content: code });
  }
  return files;
}

/** The app's name, read back from the project page's `<title>`. */
function titleOf(html: string): string {
  const match = /<title>([\s\S]*?)<\/title>/.exec(html);
  if (!match) throw new Error("The project's index.html has no title.");
  return (match[1] ?? "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&amp;/g, "&");
}

/** The page's daisyUI theme, read back from the project page's `data-theme`. */
function themeOf(html: string): string {
  return /<html[^>]*\sdata-theme="([^"]*)"/.exec(html)?.[1] ?? DEFAULT_THEME;
}
