/**
 * The image and gallery components, and list and table showing a picture (triage F1 and B2;
 * `notes/build-log.md` entry 64, in appspec-design).
 */

import { describe, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import ts from "typescript";
import type { AppSpec, Component, ComponentType } from "../types/appspec";
import { validate } from "../engine/validate";
import { holdsPicture } from "../engine/pictures";
import type { Naming } from "./names";
import { planProject, NOT_BUILT } from "./plan";
import { sourceProject } from "./project";
import type { GeneratedFile } from "./files";

const SIGNED_IN: Naming = { handle: "alice.example.com" };

const text = (files: GeneratedFile[], path: string): string => {
  const file = files.find((f) => f.path === path);
  if (!file) throw new Error(`no file ${path}`);
  return String(file.content);
};

const component = (id: string, componentType: ComponentType, extra: Partial<Component> = {}): Component => ({
  id,
  name: id,
  componentType,
  origin: "first-party",
  bindings: { requirementIds: ["r1"], dataTypeIds: ["dt-photo"] },
  ...extra,
});

/** A photo album: an image, a gallery, a list and a table over one type with a picture. */
function album(change: (spec: AppSpec) => void = () => {}): AppSpec {
  const spec: AppSpec = {
    appspec: "0",
    app: { name: "Album" },
    archetype: "do-led",
    answers: [{ id: "a1", text: "See my photos" }],
    requirements: [{ id: "r1", type: "read", answerIds: ["a1"], description: "see my photos", dataTypeIds: ["dt-photo"] }],
    dataTypes: [
      {
        id: "dt-photo",
        name: "Photo",
        cardinality: "collection",
        source: "new",
        fields: [
          { name: "title", type: "text", required: true },
          { name: "picture", type: "blob", required: true, accept: ["image/*"] },
          { name: "createdAt", type: "created", required: true },
        ],
      },
    ],
    components: [
      component("c-image", "image", { componentConfig: { imageField: "picture", captionField: "title" } }),
      component("c-gallery", "gallery", { componentConfig: { imageField: "picture" }, parameterizes: "v-photo" }),
      component("c-list", "list"),
      component("c-table", "table"),
    ],
    views: [
      { id: "v-home", name: "Home", componentIds: ["c-gallery", "c-list", "c-table"] },
      { id: "v-photo", name: "Photo", componentIds: ["c-image"] },
    ],
  } as AppSpec;
  change(spec);
  return spec;
}

const config = (spec: AppSpec, id: string): Record<string, unknown> => spec.components.find((c) => c.id === id)!.componentConfig!;

describe("which file fields can hold a picture", () => {
  it("a file field with no list of kinds, or one taking an image kind", () => {
    expect(holdsPicture({ type: "blob" })).toBe(true);
    expect(holdsPicture({ type: "blob", accept: ["image/*"] })).toBe(true);
    expect(holdsPicture({ type: "blob", accept: ["audio/*", "image/png"] })).toBe(true);
    expect(holdsPicture({ type: "blob", accept: ["*/*"] })).toBe(true);
    expect(holdsPicture({ type: "blob", accept: ["audio/*"] })).toBe(false);
    expect(holdsPicture({ type: "text" })).toBe(false);
  });
});

describe("the picture setting's rules (114 to 116)", () => {
  it("the album is a valid AppSpec", () => {
    expect(validate(album())).toEqual([]);
  });

  it("refuses a setting with no picture field", () => {
    const problems = validate(album((s) => delete config(s, "c-gallery").imageField));
    expect(problems.map((p) => p.sentence).join("\n")).toContain("c-gallery");
  });

  it("refuses a picture field that cannot hold a picture, and a caption that is not text", () => {
    const spec = album((s) => {
      config(s, "c-image").imageField = "title";
      config(s, "c-gallery").captionField = "createdAt";
    });
    const messages = validate(spec).map((p) => p.sentence);
    expect(messages.some((m) => m.includes("as its picture, which is not a file field"))).toBe(true);
    expect(messages.some((m) => m.includes("under its picture, which is not a text field"))).toBe(true);
  });
});

describe("the album, built", () => {
  const plan = planProject(album(), SIGNED_IN);
  const files = sourceProject(album(), SIGNED_IN);
  const code = (id: string): string => text(files, `src/components/${plan.components.find((c) => c.component.id === id)!.file}.ts`);

  it("plans an image and a gallery with their fields", () => {
    const byId = (id: string) => plan.components.find((c) => c.component.id === id)!;
    expect(byId("c-image")).toMatchObject({ kind: "image", picture: { imageField: "picture", captionField: "title" } });
    expect(byId("c-gallery")).toMatchObject({ kind: "gallery", picture: { imageField: "picture" }, opensView: "v-photo" });
  });

  it("takes the first picture field when the setting is missing, and is a placeholder with none", () => {
    const unset = album((s) => delete s.components[0]!.componentConfig);
    expect(planProject(unset, SIGNED_IN).components.find((c) => c.component.id === "c-image")!.picture).toEqual({ imageField: "picture" });
    const none = album((s) => (s.dataTypes![0]!.fields[1] = { name: "picture", type: "blob", required: true, accept: ["audio/*"] }));
    const image = planProject(none, SIGNED_IN).components.find((c) => c.component.id === "c-image")!;
    expect(image).toMatchObject({ kind: "placeholder", note: NOT_BUILT });
  });

  it("writes the image and gallery components", () => {
    expect(code("c-image")).toContain(`const IMAGE_FIELD = "picture";`);
    expect(code("c-image")).toContain(`const CAPTION_FIELD: string | null = "title";`);
    expect(code("c-image")).toContain("recordFigure(info, record, IMAGE_FIELD, CAPTION_FIELD, 'record-image-large')");
    expect(code("c-gallery")).toContain(`const CAPTION_FIELD: string | null = null;`);
    expect(code("c-gallery")).toContain("link.href = ctx.router.href(OPENS_VIEW, record);");
    expect(code("c-gallery")).toContain("grid.childElementCount > 0 ? grid : emptyNote()");
  });

  it("shows a picture, not its kind, in a list and a table (B2)", () => {
    expect(code("c-list")).toContain("const thumb = recordThumb(info, record);");
    expect(code("c-table")).toContain("const picture = fieldPicture(column, record, 'record-thumb');");
    const ui = text(files, "src/ui.ts");
    expect(ui).toContain(".filter((f) => !(f.kind === 'blob' && isPicture(record.value[f.name])))");
    expect(text(files, "styles.css")).toContain(".record-gallery-image");
  });

  it("passes tsc --noEmit", { timeout: 120_000 }, () => {
    const dir = mkdtempSync(join(tmpdir(), "f1-tsc-"));
    try {
      for (const file of files) {
        mkdirSync(dirname(join(dir, file.path)), { recursive: true });
        writeFileSync(join(dir, file.path), file.content);
      }
      symlinkSync(join(__dirname, "../../node_modules"), join(dir, "node_modules"));
      const parsed = ts.getParsedCommandLineOfConfigFile(join(dir, "tsconfig.json"), {}, {
        ...ts.sys,
        onUnRecoverableConfigFileDiagnostic: (d) => {
          throw new Error(ts.flattenDiagnosticMessageText(d.messageText, "\n"));
        },
      })!;
      const program = ts.createProgram(parsed.fileNames, parsed.options);
      const errors = ts.getPreEmitDiagnostics(program).map((d) => {
        const where = d.file ? `${d.file.fileName.slice(dir.length + 1)}(${d.file.getLineAndCharacterOfPosition(d.start ?? 0).line + 1})` : "";
        return `${where}: ${ts.flattenDiagnosticMessageText(d.messageText, " ")}`;
      });
      expect(errors).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
