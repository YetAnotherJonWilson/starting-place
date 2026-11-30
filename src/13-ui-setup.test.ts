/**
 * Task 13: the browser UI's setup. The three conditions of its Done check that need no browser.
 *
 * The task leaves the names of the UI's folder, its files and the import-check script to the
 * worker, so these tests find each one from what the task does fix:
 *
 * - the UI's folder is the folder under `src/` that holds the TypeScript entry file the HTML
 *   page loads;
 * - the theme file is the stylesheet in that folder that sets `--color-bg`;
 * - the lifted reset is the stylesheet in that folder that opens `@layer reset {`;
 * - the import check is the one npm script with "import" in its name.
 *
 * The browser's side of the Done check is `e2e/13-ui-setup.spec.ts`.
 */
import { spawn, spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, appendFileSync, existsSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { basename, dirname, extname, join, posix, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** The engine's four folders, which never import from the UI's folder. */
const ENGINE_FOLDERS = ["engine", "templates", "types", "driver"];

/** Folders that hold no source of this package. */
const NOT_SOURCE = new Set(["node_modules", ".git", "dist", "test-results", "playwright-report", "blob-report", "fixtures", "sessions", "docs"]);

function walk(dir: string, skip: Set<string> = NOT_SOURCE): string[] {
  const found: string[] = [];
  for (const name of readdirSync(dir)) {
    if (skip.has(name)) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) found.push(...walk(path, skip));
    else found.push(path);
  }
  return found;
}

function toPosix(path: string): string {
  return path.split(sep).join(posix.sep);
}

interface UiPlaces {
  /** The UI's folder, as an absolute path. */
  folder: string;
  /** The folder's name under `src/`. */
  name: string;
  /** The TypeScript entry file the page loads, relative to the repo root, with forward slashes. */
  entry: string;
}

/** Finds the UI's folder from the HTML page: the folder under `src/` holding the entry file it loads. */
function findUi(): UiPlaces {
  const pages = walk(ROOT).filter((path) => extname(path) === ".html");
  for (const page of pages) {
    const html = readFileSync(page, "utf8");
    for (const tag of html.match(/<script\b[^>]*>/gi) ?? []) {
      const src = /\bsrc\s*=\s*["']([^"']+\.ts)["']/i.exec(tag)?.[1];
      if (src === undefined) continue;
      const candidates = src.startsWith("/")
        ? [join(ROOT, src), join(dirname(page), src)]
        : [resolve(dirname(page), src)];
      for (const candidate of candidates) {
        if (!existsSync(candidate)) continue;
        const entry = toPosix(relative(ROOT, candidate));
        const name = /^src\/([^/]+)\//.exec(entry)?.[1];
        if (name === undefined || ENGINE_FOLDERS.includes(name)) continue;
        return { folder: join(ROOT, "src", name), name, entry };
      }
    }
  }
  throw new Error(
    "No UI folder found: expected an HTML page whose <script src> loads a TypeScript entry file in a folder of its own under src/.",
  );
}

/** Finds the import check: the one npm script with "import" in its name. */
function findImportCheck(): string {
  const manifest = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as { scripts?: Record<string, string> };
  const names = Object.keys(manifest.scripts ?? {}).filter((name) => /import/i.test(name));
  if (names.length !== 1) {
    throw new Error(
      `Expected one npm script with "import" in its name to run the import check; package.json has ${names.length}${names.length > 0 ? ` (${names.join(", ")})` : ""}.`,
    );
  }
  return names[0] as string;
}

function runScript(script: string, cwd: string): number | null {
  return spawnSync("npm", ["run", "--silent", script], { cwd, encoding: "utf8", timeout: 60_000 }).status;
}

describe("task 13: the import check", () => {
  it("exits 0 on the tree as it is", () => {
    findUi();
    expect(runScript(findImportCheck(), ROOT)).toBe(0);
  }, 90_000);

  it("exits non-zero on a copy of the tree in which one engine file imports from the UI's folder", () => {
    const ui = findUi();
    const script = findImportCheck();
    const copy = mkdtempSync(join(tmpdir(), "appspec-wizard-import-check-"));
    try {
      cpSync(ROOT, copy, { recursive: true, filter: (source) => !["node_modules", ".git", "dist", "test-results", "playwright-report", "blob-report"].includes(basename(source)) || source === ROOT });
      symlinkSync(realpathSync(join(ROOT, "node_modules")), join(copy, "node_modules"), "dir");

      // The untouched copy passes, so the failure below comes from the one added import and nothing else.
      expect(runScript(script, copy), "the copy, before any change").toBe(0);

      const engineDir = join(copy, "src", "engine");
      const engineFile = readdirSync(engineDir)
        .filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts"))
        .sort()[0];
      expect(engineFile, "a source file under src/engine/").toBeDefined();
      const target = `../${ui.entry.replace(/^src\//, "").replace(/\.ts$/, "")}`;
      appendFileSync(join(engineDir, engineFile as string), `\nimport "${target}";\n`);

      expect(runScript(script, copy), `the copy, with src/engine/${engineFile} importing ${ui.entry}`).not.toBe(0);
    } finally {
      rmSync(copy, { recursive: true, force: true });
    }
  }, 180_000);
});

/** Removes comments, quoted url(...) contents and strings from CSS, leaving the declarations. */
function cssCode(text: string): string {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/url\([^)]*\)/gi, "url()")
    .replace(/"[^"\n]*"|'[^'\n]*'/g, '""');
}

const LENGTH_OR_TIME = /(?<![\w.-])(\d*\.?\d+)(px|rem|em|ch|ex|pt|pc|cm|mm|in|ms|s)\b/g;
const HEX_COLOR = /(?<![\w&])#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b/gi;
const COLOR_FUNCTION = /(?<![\w-])(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/gi;
const NAMED_COLOR =
  /(?<![\w-])(?:white|black|red|green|blue|yellow|orange|purple|pink|gray|grey|cyan|magenta|silver|navy|teal|maroon|olive|lime|aqua|fuchsia)(?![\w-])/gi;
const TAKES_A_COLOR = /color|background|border|outline|fill|stroke|shadow|decoration|caret/i;

/** Raw lengths and durations in a piece of text; a zero is not a value. */
function rawLengthsAndTimes(text: string, units: RegExp = LENGTH_OR_TIME): string[] {
  const found: string[] = [];
  for (const match of text.matchAll(units)) {
    if (Number(match[1]) !== 0) found.push(match[0]);
  }
  return found;
}

/** Every raw color, size or timing value in a stylesheet's declarations, as "property: value". */
function rawValuesInCss(text: string): string[] {
  const found: string[] = [];
  for (const declaration of cssCode(text).matchAll(/([\w-]+)\s*:\s*([^;{}]+)(?=[;}])/g)) {
    const property = declaration[1] as string;
    const value = declaration[2] as string;
    const raw = [
      ...rawLengthsAndTimes(value),
      ...(value.match(HEX_COLOR) ?? []),
      ...(value.match(COLOR_FUNCTION) ?? []),
      ...(TAKES_A_COLOR.test(property) ? (value.match(NAMED_COLOR) ?? []) : []),
    ];
    if (raw.length > 0) found.push(`${property}: ${value.trim()}`);
  }
  return found;
}

/** Every raw color, size or timing value written into script or markup. */
function rawValuesInCode(text: string): string[] {
  const code = text
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");
  const shortHexIsAColor = (hex: string): boolean =>
    hex.length > 5 || /\d/.test(hex) || /^#([0-9a-f])\1+$/i.test(hex);
  return [
    ...rawLengthsAndTimes(code, /(?<![\w.-])(\d*\.?\d+)(px|rem|em|ms)\b/g),
    ...(code.match(HEX_COLOR) ?? []).filter(shortHexIsAColor),
    ...(code.match(/(?<![\w-])(?:rgba?|hsla?|hwb|oklab|oklch)\(/gi) ?? []),
  ];
}

describe("task 13: the theme holds every raw value", () => {
  it("no file under the UI's folder holds a raw color, size or timing value outside the theme file and the lifted reset", () => {
    const ui = findUi();
    const files = walk(ui.folder).filter((path) => !/\.(test|spec)\.ts$/.test(path) && !path.endsWith(".d.ts"));
    const stylesheets = files.filter((path) => extname(path) === ".css");

    const themeFiles = stylesheets.filter((path) => /--color-bg\s*:/.test(cssCode(readFileSync(path, "utf8"))));
    expect(themeFiles.map((path) => relative(ROOT, path)), "the one theme file, the stylesheet that sets --color-bg").toHaveLength(1);
    const resetFiles = stylesheets.filter((path) => /@layer\s+reset\s*\{/.test(cssCode(readFileSync(path, "utf8"))));
    expect(resetFiles.map((path) => relative(ROOT, path)), "the lifted reset, the stylesheet that opens `@layer reset {`").toHaveLength(1);
    const exempt = new Set([...themeFiles, ...resetFiles]);

    const findings: string[] = [];
    for (const path of files) {
      if (exempt.has(path)) continue;
      const text = readFileSync(path, "utf8");
      const raw =
        extname(path) === ".css" ? rawValuesInCss(text) : [".ts", ".html"].includes(extname(path)) ? rawValuesInCode(text) : [];
      for (const value of raw) findings.push(`${toPosix(relative(ROOT, path))}: ${value}`);
    }
    expect(findings).toEqual([]);
  });
});

function freePort(): Promise<number> {
  return new Promise((resolvePort, reject) => {
    const server = createServer();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => {
        if (address !== null && typeof address === "object") resolvePort(address.port);
        else reject(new Error("no free port"));
      });
    });
  });
}

describe("task 13: the run command", () => {
  it("`npm run dev` prints an address, and a request to it returns the page", async () => {
    const port = await freePort();
    // A port of its own, so a dev server the user already has open is not in the way.
    const child = spawn("npm", ["run", "dev", "--", "--port", String(port), "--strictPort"], {
      cwd: ROOT,
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, NO_COLOR: "1", FORCE_COLOR: "0" },
    });
    let printed = "";
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const address = await new Promise<string>((found, failed) => {
        const read = (chunk: Buffer): void => {
          printed += chunk.toString("utf8").replace(/\u001b\[[0-9;]*m/g, "");
          const match = /https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\]):\d+\/?/.exec(printed);
          if (match !== null) found(match[0]);
        };
        child.stdout.on("data", read);
        child.stderr.on("data", read);
        child.on("error", failed);
        child.on("exit", (code) => failed(new Error(`npm run dev exited with ${code} before printing an address:\n${printed}`)));
        timer = setTimeout(() => failed(new Error(`npm run dev printed no address in 45 seconds:\n${printed}`)), 45_000);
      });

      const response = await fetch(address);
      expect(response.status).toBe(200);
      expect(response.headers.get("content-type") ?? "").toContain("text/html");
      const body = await response.text();
      expect(body.toLowerCase()).toContain("<!doctype html>");
      expect(body, "the page loads its TypeScript entry file").toMatch(/<script\b[^>]*\bsrc\s*=\s*["'][^"']+\.ts["']/i);
    } finally {
      clearTimeout(timer);
      if (child.pid !== undefined) {
        try {
          process.kill(-child.pid, "SIGTERM");
        } catch {
          child.kill("SIGTERM");
        }
      }
    }
  }, 60_000);
});
