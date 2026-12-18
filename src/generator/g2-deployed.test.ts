/**
 * G2, the deployed copy (`notes/stage4-inventory.md` G2, in appspec-design): only what a
 * browser loads, types stripped, every import resolving to a file in the copy or to the
 * import map's packed libraries.
 */

import { describe, expect, it } from "vitest";
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, posix } from "node:path";
import ts from "typescript";
import type { AppSpec } from "../types/appspec";
import type { Naming } from "./names";
import { sourceProject } from "./project";
import { deployedCopy } from "./deployed";
import type { GeneratedFile } from "./files";
import { PACKED_LIBRARIES, packedImportMap } from "./libraries";

const FIXTURES = join(__dirname, "../../fixtures");
const fixtureNames = readdirSync(FIXTURES).filter((f) => f.endsWith(".appspec.json")).sort();
const fixture = (name: string): AppSpec => {
  const file = fixtureNames.find((f) => f.startsWith(name));
  if (!file) throw new Error(`no fixture ${name}`);
  return JSON.parse(readFileSync(join(FIXTURES, file), "utf8")) as AppSpec;
};

const SIGNED_IN: Naming = { handle: "alice.example.com" };
const WIZARD = "https://starting.place";

const importsOf = (code: string): string[] => ts.preProcessFile(code, true, true).importedFiles.map((f) => f.fileName);

const importMapOf = (html: string): Record<string, string> => {
  const match = /<script type="importmap">([\s\S]*?)<\/script>/.exec(html);
  if (!match) throw new Error("no import map");
  return (JSON.parse(match[1] ?? "") as { imports: Record<string, string> }).imports;
};

/** Syntax errors a JavaScript parser finds, TypeScript-only syntax among them. */
function syntaxErrors(files: GeneratedFile[]): string[] {
  const dir = mkdtempSync(join(tmpdir(), "g2-deployed-"));
  try {
    const paths = files.filter((f) => f.path.endsWith(".js")).map((f) => {
      const path = join(dir, f.path);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, String(f.content));
      return path;
    });
    const program = ts.createProgram(paths, { allowJs: true, checkJs: false, noEmit: true, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 });
    return paths.flatMap((p) =>
      program.getSyntacticDiagnostics(program.getSourceFile(p)).map((d) => `${p.slice(dir.length)}: ${ts.flattenDiagnosticMessageText(d.messageText, "\n")}`),
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("deployedCopy", () => {
  for (const name of ["01", "03", "06", "15", "18"]) {
    describe(`fixture ${name}`, async () => {
      const project = sourceProject(fixture(name), SIGNED_IN);
      const copy = await deployedCopy(project, WIZARD);
      const paths = new Set(copy.map((f) => f.path));

      it("holds only index.html, basecoat.css, theme.css, styles.css and the stripped files under src/", () => {
        expect(paths.has("index.html")).toBe(true);
        expect(paths.has("basecoat.css")).toBe(true);
        expect(paths.has("theme.css")).toBe(true);
        expect(paths.has("styles.css")).toBe(true);
        const own = ["index.html", "basecoat.css", "theme.css", "styles.css"];
        for (const p of paths) expect(own.includes(p) || /^src\/.+\.js$/.test(p), p).toBe(true);
        const sources = project.filter((f) => f.path.startsWith("src/") && f.path.endsWith(".ts")).map((f) => f.path.replace(/\.ts$/, ".js"));
        expect([...paths].filter((p) => p.startsWith("src/")).sort()).toEqual(sources.sort());
      });

      it("loads main.js with an import map of the packed libraries, its base the root", () => {
        const html = String(copy.find((f) => f.path === "index.html")!.content);
        expect(html).toContain('<script type="module" src="./src/main.js"></script>');
        expect(html).not.toMatch(/\.ts"/);
        expect(importMapOf(html)).toEqual(packedImportMap(WIZARD));
        expect(html).toContain('<base href="/" />');
        expect(html.indexOf("<base ")).toBeLessThan(html.indexOf('rel="stylesheet"'));
        expect(html.indexOf('type="importmap"')).toBeLessThan(html.indexOf('type="module"'));
      });

      it("resolves every import to a file in the copy or the import map", () => {
        const map = packedImportMap(WIZARD);
        for (const file of copy.filter((f) => f.path.endsWith(".js"))) {
          for (const spec of importsOf(String(file.content))) {
            if (spec.startsWith(".")) expect(paths.has(posix.join(posix.dirname(file.path), spec)), `${file.path} -> ${spec}`).toBe(true);
            else expect(map[spec], `${file.path} -> ${spec}`).toBeDefined();
          }
        }
      });

      it("leaves no TypeScript", () => {
        expect(syntaxErrors(copy)).toEqual([]);
        for (const file of copy) expect(String(file.content)).not.toMatch(/\bimport type\b|\binterface \w+ \{/);
      });
    });
  }

  it("keeps the app's name in the page, special characters and all", async () => {
    const spec = fixture("01");
    const named = { ...spec, app: { ...spec.app, name: `Tom & Jerry's <List>` } };
    const copy = await deployedCopy(sourceProject(named, SIGNED_IN), WIZARD);
    const html = String(copy.find((f) => f.path === "index.html")!.content);
    expect(html).toContain("<title>Tom &amp; Jerry&#039;s &lt;List&gt;</title>");
  });

  it("refuses a wizard origin with a path or no scheme", async () => {
    const project = sourceProject(fixture("01"), SIGNED_IN);
    await expect(deployedCopy(project, "starting.place")).rejects.toThrow();
    await expect(deployedCopy(project, "https://starting.place/")).rejects.toThrow();
    await expect(deployedCopy(project, "https://starting.place/gen-libs")).rejects.toThrow();
  });
});

describe("the packed libraries", () => {
  it("cover every library any fixture's source imports", () => {
    const named = new Set<string>();
    for (const file of fixtureNames) {
      const spec = JSON.parse(readFileSync(join(FIXTURES, file), "utf8")) as AppSpec;
      for (const naming of [SIGNED_IN, { placeholder: "k3j9x2m4q8w1z7c5" }]) {
        for (const f of sourceProject(spec, naming)) {
          if (!f.path.startsWith("src/")) continue;
          for (const s of importsOf(String(f.content))) if (!s.startsWith(".")) named.add(s);
        }
      }
    }
    expect([...named].sort()).toEqual([...PACKED_LIBRARIES].sort());
  });

  it("are addressed on the wizard's origin, the same for every app", () => {
    expect(packedImportMap(WIZARD)).toEqual({
      "@atproto/api": "https://starting.place/gen-libs/@atproto/api.js",
      "@atproto/oauth-client-browser": "https://starting.place/gen-libs/@atproto/oauth-client-browser.js",
    });
  });
});
