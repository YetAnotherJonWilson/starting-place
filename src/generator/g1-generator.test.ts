/**
 * G1, the generator (`notes/stage4-inventory.md` § 1 G1 and `notes/build-log.md` entry 40,
 * in appspec-design): record type names, the new types' lexicons, and the source project.
 */

import { describe, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import ts from "typescript";
import { transform } from "sucrase";
import { Lexicons, parseLexiconDoc } from "@atproto/lexicon";
import { isValidNsid } from "@atproto/syntax";
import type { AppSpec } from "../types/appspec";
import { newLexicons, recordTypeName, type Naming } from "./names";
import { STRONG_REF_DOC } from "./lexicon";
import { planProject, type ComponentKind } from "./plan";
import { lexiconPath, sourceProject } from "./project";
import type { GeneratedFile } from "./files";

const FIXTURES = join(__dirname, "../../fixtures");
const fixtureNames = readdirSync(FIXTURES).filter((f) => f.endsWith(".appspec.json")).sort();
const fixture = (name: string): AppSpec => {
  const file = fixtureNames.find((f) => f.startsWith(name));
  if (!file) throw new Error(`no fixture ${name}`);
  return JSON.parse(readFileSync(join(FIXTURES, file), "utf8")) as AppSpec;
};

const SIGNED_IN: Naming = { handle: "alice.example.com" };
const SIGNED_OUT: Naming = { placeholder: "k3j9x2m4q8w1z7c5" };

const text = (files: GeneratedFile[], path: string): string => {
  const file = files.find((f) => f.path === path);
  if (!file) throw new Error(`no file ${path}`);
  return String(file.content);
};

describe("recordTypeName", () => {
  const spec = fixture("01");

  it("names a signed-in author's new type under the reversed handle and temp", () => {
    expect(recordTypeName(spec, "dt-item", SIGNED_IN)).toBe("place.starting.com.example.alice.temp.groceryItem");
    expect(recordTypeName(spec, "dt-list", { handle: "@Alice.Example.COM" })).toBe("place.starting.com.example.alice.temp.list");
  });

  it("names a signed-out person's new type under the placeholder and unpublished", () => {
    expect(recordTypeName(spec, "dt-item", SIGNED_OUT)).toBe("place.starting.k3j9x2m4q8w1z7c5.unpublished.groceryItem");
  });

  it("keeps a name's inner capitals as word breaks", () => {
    expect(recordTypeName(fixture("18"), "dt-pending-update", SIGNED_IN)).toBe("place.starting.com.example.alice.temp.proposedUpdate");
  });

  it("prefers the handle when both are given", () => {
    expect(recordTypeName(spec, "dt-item", { ...SIGNED_IN, ...SIGNED_OUT })).toContain(".temp.");
  });

  it("keeps an adopted type's published name", () => {
    expect(recordTypeName(fixture("05"), "dt-post", SIGNED_IN)).toBe("app.bsky.feed.post");
    expect(recordTypeName(fixture("05"), "dt-post", {})).toBe("app.bsky.feed.post");
  });

  it("refuses a new type with neither a handle nor a placeholder, and an unknown id", () => {
    expect(() => recordTypeName(spec, "dt-item", {})).toThrow(/handle or a placeholder/);
    expect(() => recordTypeName(spec, "dt-nope", SIGNED_IN)).toThrow(/No data type/);
  });

  it("gives a valid NSID for every type of every fixture", () => {
    for (const name of fixtureNames) {
      const s = fixture(name);
      for (const t of s.dataTypes ?? []) {
        for (const naming of [SIGNED_IN, SIGNED_OUT]) expect(isValidNsid(recordTypeName(s, t.id, naming))).toBe(true);
      }
    }
  });
});

describe("newLexicons", () => {
  it("makes one document per new type, none for an adopted one", () => {
    const docs = newLexicons(fixture("09"), SIGNED_IN);
    expect(docs.map((d) => d.nsid)).toEqual([
      "place.starting.com.example.alice.temp.rating",
      "place.starting.com.example.alice.temp.media",
    ]);
  });

  it("validates as lexicon documents for every fixture, with the strong reference beside them", () => {
    let count = 0;
    for (const name of fixtureNames) {
      for (const naming of [SIGNED_IN, SIGNED_OUT]) {
        const docs = newLexicons(fixture(name), naming);
        for (const { nsid, doc } of docs) {
          const parsed = parseLexiconDoc(JSON.parse(JSON.stringify(doc)));
          expect(parsed.id).toBe(nsid);
          count++;
        }
        // Every ref resolves once the documents are loaded together.
        const lexicons = new Lexicons([STRONG_REF_DOC as never, ...docs.map((d) => d.doc as never)]);
        for (const { nsid } of docs) expect(lexicons.getDef(nsid)).toBeDefined();
      }
    }
    expect(count).toBeGreaterThan(40);
  });

  it("follows the schema's mapping, objects as named definitions", () => {
    const docs = newLexicons(fixture("08"), SIGNED_IN);
    const event = docs.find((d) => d.nsid.endsWith(".event"))!.doc as any;
    const settings = docs.find((d) => d.nsid.endsWith(".settings"))!.doc as any;
    expect(event.defs.main.key).toBe("tid");
    expect(settings.defs.main.key).toBe("literal:self");
    const props = event.defs.main.record.properties;
    expect(props.date).toEqual({ type: "string", format: "datetime" });
    expect(props.createdAt).toEqual({ type: "string", format: "datetime" });
    expect(event.defs.main.record.required).toContain("createdAt");
    expect(props.interest).toEqual({ type: "ref", ref: "com.atproto.repo.strongRef" });

    const preset = (newLexicons(fixture("03"), SIGNED_IN).find((d) => d.nsid.endsWith(".preset"))!.doc as any).defs;
    expect(preset.main.record.properties.intervals).toEqual({ type: "array", items: { type: "ref", ref: "#intervalsItem" } });
    expect(preset.intervalsItem.type).toBe("object");

    const media = (newLexicons(fixture("09"), SIGNED_IN).find((d) => d.nsid.endsWith(".media"))!.doc as any).defs;
    expect(media.main.record.properties.externalId).toEqual({ type: "ref", ref: "#externalId" });
    expect(media.externalId.required).toEqual(["authority", "value"]);

    const recipe = (newLexicons(fixture("17"), SIGNED_IN)[0]!.doc as any).defs;
    expect(recipe.importedFrom.properties.sourceUri).toEqual({ type: "string", format: "at-uri" });

    const proposed = (newLexicons(fixture("18"), SIGNED_IN).find((d) => d.nsid.endsWith(".proposedUpdate"))!.doc as any).defs;
    const snapshot = proposed.main.record.properties.incoming;
    expect(snapshot.type).toBe("ref");
    const target = proposed[snapshot.ref.slice(1)];
    expect(target.required).toBeUndefined();
    expect(Object.keys(target.properties)).not.toContain("importedFrom");
    expect(Object.keys(target.properties)).not.toContain("userEdited");

    const rating = (newLexicons(fixture("09"), SIGNED_IN)[0]!.doc as any).defs.main.record.properties;
    expect(rating.score).toEqual({ type: "integer" });
  });
});

describe("sourceProject", () => {
  const RULED_FILES = [
    "package.json",
    "tsconfig.json",
    "vite.config.ts",
    "vitest.config.ts",
    ".env.example",
    "index.html",
    "styles.css",
    "src/main.ts",
    "src/router.ts",
    "src/store.ts",
    "src/ui.ts",
    "src/config/environment.ts",
    "src/atproto/auth.ts",
    "src/atproto/session.ts",
    "src/atproto/api.ts",
    "src/atproto/types.ts",
    "README.md",
    "tests/store.test.ts",
    "appspec.json",
  ];

  it("generates every fixture, signed in and signed out, with the ruled files and one file per view and component", () => {
    for (const name of fixtureNames) {
      const spec = fixture(name);
      for (const naming of [SIGNED_IN, SIGNED_OUT]) {
        const files = sourceProject(spec, naming);
        const paths = files.map((f) => f.path);
        for (const path of RULED_FILES) expect(paths, `${name} ${path}`).toContain(path);
        expect(new Set(paths).size).toBe(paths.length);
        expect(paths.filter((p) => p.startsWith("src/views/"))).toHaveLength(spec.views.length);
        const plan = planProject(spec, naming);
        expect(paths.filter((p) => p.startsWith("src/components/"))).toHaveLength(plan.components.length);
        for (const { nsid } of newLexicons(spec, naming)) expect(paths).toContain(lexiconPath(nsid));
        expect(JSON.parse(text(files, "appspec.json"))).toEqual(spec);
      }
    }
  });

  it("ships the strong reference beside the lexicons only when a type refers to another record", () => {
    expect(sourceProject(fixture("01"), SIGNED_IN).map((f) => f.path)).toContain("lexicons/com/atproto/repo/strongRef.json");
    expect(sourceProject(fixture("14"), SIGNED_IN).map((f) => f.path)).not.toContain("lexicons/com/atproto/repo/strongRef.json");
  });

  it("obeys the template rules: .js imports, no Vite environment, strippable TypeScript", () => {
    for (const name of fixtureNames) {
      const files = sourceProject(fixture(name), SIGNED_IN).filter((f) => f.path.startsWith("src/") && f.path.endsWith(".ts"));
      for (const file of files) {
        const source = String(file.content);
        expect(source, file.path).not.toContain("import.meta.env");
        for (const { fileName } of ts.preProcessFile(source, true, true).importedFiles) {
          if (fileName.startsWith(".")) expect(fileName, `${name} ${file.path}`).toMatch(/\.js$/);
        }
        // Stripped with no ES transform, the result parses as plain JavaScript.
        const stripped = transform(source, { transforms: ["typescript"], disableESTransforms: true }).code;
        const js = ts.createSourceFile("x.js", stripped, ts.ScriptTarget.ES2022, false, ts.ScriptKind.JS);
        expect((js as unknown as { parseDiagnostics: unknown[] }).parseDiagnostics, `${name} ${file.path}`).toEqual([]);
      }
    }
  });

  it("names each record type in the code with the one naming function", () => {
    const spec = fixture("01");
    const types = text(sourceProject(spec, SIGNED_IN), "src/atproto/types.ts");
    expect(types).toContain(`collection: "${recordTypeName(spec, "dt-item", SIGNED_IN)}"`);
    const env = text(sourceProject(spec, SIGNED_IN), "src/config/environment.ts");
    expect(env).toContain(
      "atproto repo:place.starting.com.example.alice.temp.groceryItem repo:place.starting.com.example.alice.temp.list",
    );
  });

  it("fills a type's created date at the first save, keeps it out of forms and shows it on a record", () => {
    const files = sourceProject(fixture("01"), SIGNED_IN);
    const types = text(files, "src/atproto/types.ts");
    expect(types).toContain(`createdField: "createdAt",`);
    expect(types).toContain(`{ name: "createdAt", label: "Created at", kind: "created", required: true, reserved: true }`);
    const save = files.map((f) => String(f.content)).find((c) => c.includes("export async function saveRecord"))!;
    expect(save).toContain("if (info.createdField && record[info.createdField] === undefined) record[info.createdField] = new Date().toISOString();");
    expect(text(files, "src/ui.ts")).toContain("!f.reserved || f.kind === 'created'");
  });

  it("asks to upload files only when a type holds one", () => {
    expect(text(sourceProject(fixture("03"), SIGNED_IN), "src/config/environment.ts")).toContain("blob:*/*");
    expect(text(sourceProject(fixture("01"), SIGNED_IN), "src/config/environment.ts")).not.toContain("blob:");
  });

  it("makes real code of the built kinds and placeholders of the rest", () => {
    const kinds = (name: string): Record<string, ComponentKind> =>
      Object.fromEntries(planProject(fixture(name), SIGNED_IN).components.map((p) => [p.component.id, p.kind]));
    expect(kinds("01")).toEqual({ c4: "text", c1: "list", c5: "form", c3: "list", c2: "form" });
    expect(kinds("10")).toEqual({ "c-profile-display": "detail", "c-profile-edit": "form" });
    expect(Object.values(kinds("11"))).toContain("menu");
    expect(Object.values(kinds("12"))).toContain("forward-back");
    expect(Object.values(kinds("13"))).toContain("direct");
    expect(kinds("08")["c-calendar"]).toBe("list");
    expect(kinds("20")).toMatchObject({ "c-chores": "checklist", "c-tabs": "placeholder", "c-add-chore": "form" });
    expect(kinds("21")).toMatchObject({ "c-feed-viewer": "group", "c-feed": "placeholder", "c-handle-picker": "placeholder" });
    // A read beyond the person's own records, an open component, a reconcile form.
    expect(kinds("06")).toMatchObject({ "c-place-list": "placeholder", "c-place-detail": "placeholder", "c-write-review": "form" });
    expect(kinds("18")["c-conflict-resolver"]).toBe("placeholder");
  });

  it("writes an open component's description into its placeholder", () => {
    const files = sourceProject(fixture("06"), SIGNED_IN);
    const plan = planProject(fixture("06"), SIGNED_IN);
    const detail = plan.components.find((p) => p.component.id === "c-place-detail")!;
    expect(text(files, `src/components/${detail.file}.ts`)).toContain(JSON.stringify(detail.component.openDescription));
    const list = plan.components.find((p) => p.component.id === "c-place-list")!;
    expect(text(files, `src/components/${list.file}.ts`)).toContain('"Not built in this version"');
  });

  it("lays out a view by its three layout trees", () => {
    const spec = fixture("16");
    const view = spec.views[0]!;
    const [a, b, ...rest] = view.componentIds;
    view.layout = {
      desktop: [[{ componentId: a! }, { componentId: b!, width: 2 }], ...rest.map((id) => [{ componentId: id }])],
      tablet: view.componentIds.map((id) => [{ componentId: id }]),
      mobile: view.componentIds.map((id) => [{ componentId: id }]),
    };
    const files = sourceProject(spec, SIGNED_IN);
    const plan = planProject(spec, SIGNED_IN);
    const source = text(files, `src/views/${plan.views[0]!.file}.ts`);
    expect(source).toContain('"width": 2');
    expect(text(files, "src/router.ts")).toContain("responsive: true");
  });

  // The generated project passes TypeScript's own check (entry 40 point 11): three fixtures,
  // one with several views and a menu, one with a form and a list, one with a union, a
  // singleton and every simple field kind.
  it("passes tsc --noEmit for three fixtures", { timeout: 120_000 }, () => {
    const root = mkdtempSync(join(tmpdir(), "g1-tsc-"));
    try {
      for (const name of ["11", "01", "08"]) {
        const dir = join(root, name);
        for (const file of sourceProject(fixture(name), SIGNED_IN)) {
          mkdirSync(dirname(join(dir, file.path)), { recursive: true });
          writeFileSync(join(dir, file.path), file.content);
        }
        symlinkSync(join(__dirname, "../../node_modules"), join(dir, "node_modules"));
        const config = ts.getParsedCommandLineOfConfigFile(join(dir, "tsconfig.json"), {}, {
          ...ts.sys,
          onUnRecoverableConfigFileDiagnostic: (d) => {
            throw new Error(ts.flattenDiagnosticMessageText(d.messageText, "\n"));
          },
        })!;
        const program = ts.createProgram(config.fileNames, config.options);
        const errors = ts.getPreEmitDiagnostics(program).map((d) => {
          const where = d.file ? `${d.file.fileName.slice(dir.length + 1)}(${d.file.getLineAndCharacterOfPosition(d.start ?? 0).line + 1})` : "";
          return `${where}: ${ts.flattenDiagnosticMessageText(d.messageText, " ")}`;
        });
        expect(errors, name).toEqual([]);
      }
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
