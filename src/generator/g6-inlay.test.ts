// @vitest-environment jsdom
/**
 * G6: Inlay components compiled, and the signed-in person's own record read from their repo
 * when its read is declared as drawing from the network. The Inlay records are the stored
 * ones under `e2e/responses/d-inlay`, danabra.mov's real definitions.
 */

import { describe, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import ts from "typescript";
import { transform } from "sucrase";
import type { AppSpec, Read } from "../types/appspec";
import { validate } from "../engine/validate";
import type { Naming } from "./names";
import { planProject, ownRecordRead, NOT_BUILT } from "./plan";
import { compileInlay, fetchInlayRecords, inlayRefs } from "./inlay";
import { generateProject, sourceProject } from "./project";
import { inlayTs } from "./templates/inlay";
import type { GeneratedFile } from "./files";

const RESPONSES = join(__dirname, "../../e2e/responses/d-inlay");
const DANABRA = "did:plc:fpruhuo22xkm5o7ttr2ktxdo";
const listed = JSON.parse(readFileSync(join(RESPONSES, "lr-danabra.json"), "utf8")) as { records: { uri: string; cid: string; value: unknown }[] };
const uriOf = (nsid: string): string => `at://${DANABRA}/at.inlay.component/${nsid}`;
const recordOf = (nsid: string): unknown => listed.records.find((r) => r.uri === uriOf(nsid))!.value;
const AVI_HANDLE = uriOf("mov.danabra.AviHandle");
const PROFILE_HEADER = uriOf("mov.danabra.ProfileHeader");
const PROFILE = uriOf("mov.danabra.Profile");
const INLAY = new Map([AVI_HANDLE, PROFILE_HEADER, PROFILE].map((uri) => [uri, listed.records.find((r) => r.uri === uri)!.value]));

const SIGNED_IN: Naming = { handle: "alice.example.com" };

const NETWORK_READ: Read = {
  id: "rd1",
  from: "network",
  answeredBy: { contract: "declared" },
  returns: { dataTypeId: "dt1", list: false },
};

/**
 * The user's app: one view, one component "Show the user's name" realized as danabra.mov's
 * AviHandle, bound to the published app.bsky.actor.profile, read from the network as one record.
 */
function userApp(change: (spec: AppSpec) => void = () => {}): AppSpec {
  const spec: AppSpec = {
    appspec: "0",
    app: { name: "Who am I" },
    archetype: "do-led",
    answers: [{ id: "a1", text: "Show the user's name" }],
    requirements: [{ id: "r1", type: "read", answerIds: ["a1"], description: "show the user's name", dataTypeIds: ["dt1"], readIds: ["rd1"] }],
    dataTypes: [
      {
        id: "dt1",
        name: "profile",
        cardinality: "singleton",
        source: "existing-lexicon",
        lexicon: { nsid: "app.bsky.actor.profile" },
        fields: [
          { name: "avatar", type: "blob", required: false },
          { name: "displayName", type: "text", required: false },
        ],
      },
    ],
    reads: [structuredClone(NETWORK_READ)],
    components: [
      {
        id: "c1",
        name: "Show the user's name",
        inlayComponentRef: AVI_HANDLE,
        origin: "inlay",
        bindings: { requirementIds: ["r1"], dataTypeIds: ["dt1"], readIds: ["rd1"] },
      },
    ],
    views: [{ id: "v1", name: "Home", componentIds: ["c1"] }],
  } as AppSpec;
  change(spec);
  return spec;
}

const text = (files: GeneratedFile[], path: string): string => {
  const file = files.find((f) => f.path === path);
  if (!file) throw new Error(`no file ${path}`);
  return String(file.content);
};

const kindOf = (spec: AppSpec, inlay = INLAY): string => planProject(spec, SIGNED_IN, inlay).components[0]!.kind;

describe("the user's app", () => {
  it("is a valid AppSpec", () => {
    const definitions = new Map([[AVI_HANDLE, { slots: [], recordFields: ["avatar", "displayName"] }]]);
    expect(validate(userApp(), { inlayDefinitions: definitions })).toEqual([]);
  });

  it("compiles the AviHandle component and loads the person's profile at start", () => {
    const plan = planProject(userApp(), SIGNED_IN, INLAY);
    const c = plan.components[0]!;
    expect(c.kind).toBe("inlay");
    expect(c.types.map((t) => t.nsid)).toEqual(["app.bsky.actor.profile"]);
    expect(c.inlay!.viewProp).toBe("uri");
    expect(plan.loaded.map((t) => t.nsid)).toEqual(["app.bsky.actor.profile"]);
  });

  it("writes the component, the Inlay helper and the primitives' styles", () => {
    const files = sourceProject(userApp(), SIGNED_IN, INLAY);
    const plan = planProject(userApp(), SIGNED_IN, INLAY);
    const component = text(files, `src/components/${plan.components[0]!.file}.ts`);
    expect(component).toContain("renderInlay(container, TEMPLATE, record, VIEW_PROP)");
    expect(component).toContain("storeManager.getRecords(KEY)[0] ?? null");
    expect(component).not.toContain(NOT_BUILT);
    expect(text(files, "src/inlay.ts")).toContain("export function renderInlay");
    expect(text(files, "styles.css")).toContain("org-atsui-avatar");
    // The profile is read as the one record "self" of the person's own repo.
    expect(text(files, "src/atproto/session.ts")).toContain("TYPES[key].singleton ? await getOwnRecord(key)");
    expect(text(files, "src/atproto/api.ts")).toContain("rkey: 'self'");
    expect(text(files, "src/atproto/api.ts")).toContain("com.atproto.sync.getBlob");
  });

  it("asks no write permission: it only shows the profile, so neither the profile nor files (entry 52)", () => {
    expect(text(sourceProject(userApp(), SIGNED_IN, INLAY), "src/config/environment.ts")).toContain('export const SCOPE = "atproto";');
  });

  it("leaves out the Inlay helper and styles when no component is compiled", () => {
    const files = sourceProject(userApp(), SIGNED_IN);
    expect(files.map((f) => f.path)).not.toContain("src/inlay.ts");
    expect(text(files, "styles.css")).not.toContain("org-atsui");
    expect(text(files, `src/components/${planProject(userApp(), SIGNED_IN).components[0]!.file}.ts`)).toContain(JSON.stringify(NOT_BUILT));
  });

  it("passes tsc --noEmit, with the Inlay component and with a detail over the same read", { timeout: 120_000 }, () => {
    const root = mkdtempSync(join(tmpdir(), "g6-tsc-"));
    try {
      const detail = userApp((s) => {
        s.components[0] = { id: "c1", name: "Show the user's name", componentType: "detail", origin: "first-party", bindings: s.components[0]!.bindings };
      });
      for (const [name, spec] of [["inlay", userApp()], ["detail", detail]] as const) {
        const dir = join(root, name);
        for (const file of sourceProject(spec, SIGNED_IN, INLAY)) {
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

describe("Inlay components", () => {
  it("compiles a template of known primitives, its bindings as markers", () => {
    const avi = compileInlay(recordOf("mov.danabra.AviHandle"))!;
    expect(avi.viewProp).toBe("uri");
    expect(avi.html).toContain('<org-atsui-link><a data-inlay-bind-href="props.uri">');
    expect(avi.html).toContain('<org-atsui-avatar size="small" data-inlay-bind-src="record.avatar"><img alt=""></org-atsui-avatar>');
    expect(avi.html).toContain('<org-atsui-heading role="heading" aria-level="2"><span data-inlay-bind="record.displayName"></span></org-atsui-heading>');
    expect(avi.html).toContain('<div data-inlay-branch="fallback" hidden>');
    expect(avi.html).not.toContain("inlay-bind-did");
    expect(compileInlay(recordOf("mov.danabra.ProfileHeader"))!.html).toContain('data-inlay-bind-src="record.banner"');
  });

  it("leaves a placeholder for a template using another component, tabs or a loading state", () => {
    expect(compileInlay(recordOf("mov.danabra.Profile"))).toBeUndefined();
    expect(kindOf(userApp((s) => (s.components[0]!.inlayComponentRef = PROFILE)))).toBe("placeholder");
    expect(kindOf(userApp((s) => (s.components[0]!.inlayComponentRef = PROFILE_HEADER)))).toBe("inlay");
  });

  it("leaves a placeholder for a definition not fetched, or not a template", () => {
    expect(kindOf(userApp(), new Map())).toBe("placeholder");
    expect(compileInlay({ body: { $type: "at.inlay.component#bodyExternal" } })).toBeUndefined();
    expect(compileInlay(undefined)).toBeUndefined();
  });

  it("keeps a composite's placeholder, with the components placed in it", () => {
    const spec = userApp((s) => {
      s.components.push({ id: "c2", name: "Words", contentNodes: [{ kind: "paragraph", text: "Hello" }], origin: "first-party", bindings: {} } as never);
      s.components[0]!.bindings.slots = { children: { componentIds: ["c2"] } };
    });
    const plan = planProject(spec, SIGNED_IN, INLAY);
    expect(plan.components.map((p) => [p.component.id, p.kind])).toEqual([
      ["c1", "placeholder"],
      ["c2", "text"],
    ]);
    expect(plan.components[0]!.children).toEqual(["c2"]);
  });

  it("fetches each referenced record from its author's server, without sign-in", async () => {
    const plc = readFileSync(join(RESPONSES, `plc-${DANABRA.replace(/:/g, "-")}.json`), "utf8");
    const asked: string[] = [];
    const fetchFn = async (url: string): Promise<Response> => {
      asked.push(url);
      if (url === `https://plc.directory/${encodeURIComponent(DANABRA)}`) return new Response(plc);
      const u = new URL(url);
      if (u.pathname === "/xrpc/com.atproto.repo.getRecord") {
        const uri = `at://${u.searchParams.get("repo")}/${u.searchParams.get("collection")}/${u.searchParams.get("rkey")}`;
        const found = listed.records.find((r) => r.uri === uri);
        return found ? new Response(JSON.stringify(found)) : new Response('{"error":"RecordNotFound"}', { status: 400 });
      }
      return new Response("", { status: 404 });
    };
    const spec = userApp((s) => {
      s.components.push({ ...s.components[0]!, id: "c3", inlayComponentRef: `at://${DANABRA}/at.inlay.component/mov.danabra.Nothing` });
      s.components.push({ ...s.components[0]!, id: "c4", inlayComponentRef: "at://did:plc:templatehub/community.appspec.inlay/tabs" });
    });
    expect(inlayRefs(spec)).toHaveLength(3);
    const got = await fetchInlayRecords(spec, fetchFn);
    expect([...got.keys()]).toEqual([AVI_HANDLE]);
    expect(asked.every((u) => u.startsWith("https://plc.directory/") || u.startsWith("https://eurosky.social/xrpc/com.atproto.repo.getRecord?"))).toBe(true);
    const files = await generateProject(userApp(), SIGNED_IN, fetchFn);
    expect(files.map((f) => f.path)).toContain("src/inlay.ts");
  });

  it("fills the template from the record at run time, the Maybe falling back when a value is missing", () => {
    const code = transform(inlayTs(), { transforms: ["typescript"], disableESTransforms: true }).code
      .replace(/^import .*$/gm, "")
      .replace(/^export /gm, "");
    type Render = (c: HTMLElement, html: string, record: unknown, viewProp: string | null) => void;
    const renderInlay = new Function("blobUrl", `${code}\nreturn renderInlay;`)((uri: string, blob: { ref: { $link: string } }) =>
      `https://pds.example/xrpc/com.atproto.sync.getBlob?did=${uri.split("/")[2]}&cid=${blob.ref.$link}`,
    ) as Render;
    const { html } = compileInlay(recordOf("mov.danabra.AviHandle"))!;
    const uri = "at://did:plc:alice/app.bsky.actor.profile/self";

    const full = document.createElement("section");
    renderInlay(full, html, { uri, cid: "c", value: { displayName: "Alice", avatar: { $type: "blob", ref: { $link: "bafyavatar" }, mimeType: "image/jpeg", size: 1 } } }, "uri");
    expect(full.querySelector("img")!.getAttribute("src")).toBe("https://pds.example/xrpc/com.atproto.sync.getBlob?did=did:plc:alice&cid=bafyavatar");
    const shownHeading = (c: HTMLElement): string =>
      [...c.querySelectorAll('[role="heading"]')].filter((h) => !h.closest("[hidden]")).map((h) => h.textContent).join("|");
    expect(shownHeading(full)).toBe("Alice");
    expect(full.querySelector("a")!.hasAttribute("href")).toBe(false);
    expect(full.classList.contains("inlay-root")).toBe(true);

    const bare = document.createElement("section");
    renderInlay(bare, html, { uri, cid: "c", value: {} }, "uri");
    expect(shownHeading(bare)).toBe("did:plc:alice");
    expect(bare.querySelector("img")!.hasAttribute("src")).toBe(false);
  });
});

describe("the person's own record, read from the network", () => {
  const read = (change: Partial<Read>): Read => ({ ...structuredClone(NETWORK_READ), ...change }) as Read;

  it("is one record of a type each person keeps one of, with nothing saying whose", () => {
    const spec = userApp();
    expect(ownRecordRead(spec, read({}))).toBe(true);
    expect(ownRecordRead(spec, read({ returns: { dataTypeId: "dt1", list: true } }))).toBe(false);
    expect(ownRecordRead(spec, read({ inputs: [{ name: "who", type: { record: "dt1" } }] } as never))).toBe(false);
    expect(ownRecordRead(spec, read({ from: { set: "configured" } }))).toBe(false);
    expect(ownRecordRead(spec, read({ from: "self" }))).toBe(false);
    const { from: _from, ...derived } = read({ derived: true });
    expect(ownRecordRead(spec, derived as Read)).toBe(false);
    const collection = userApp((s) => (s.dataTypes![0]!.cardinality = "collection"));
    expect(ownRecordRead(collection, read({}))).toBe(false);
  });

  it("makes a detail and a card over it real code, loaded from the person's repo", () => {
    for (const componentType of ["detail", "card"] as const) {
      const spec = userApp((s) => {
        s.components[0] = { id: "c1", name: "Show the user's name", componentType, origin: "first-party", bindings: s.components[0]!.bindings };
      });
      const plan = planProject(spec, SIGNED_IN);
      expect(plan.components[0]!.kind).toBe(componentType);
      expect(plan.loaded.map((t) => t.nsid)).toEqual(["app.bsky.actor.profile"]);
    }
  });

  it("shows a picture field as an image in a detail or card", () => {
    const ui = text(sourceProject(userApp(), SIGNED_IN), "src/ui.ts");
    expect(ui).toContain("const image = fieldPicture(field, record, 'record-image');");
    expect(ui).toContain("if (field.kind !== 'blob' || !isPicture(value)) return null;");
  });

  it("keeps a placeholder for a read of other people's records", () => {
    const list = userApp((s) => (s.reads![0]!.returns = { dataTypeId: "dt1", list: true }));
    expect(kindOf(list)).toBe("placeholder");
    const detail = userApp((s) => {
      s.reads![0]!.returns = { dataTypeId: "dt1", list: true };
      s.components[0] = { id: "c1", name: "Everyone", componentType: "list", origin: "first-party", bindings: s.components[0]!.bindings };
    });
    expect(kindOf(detail)).toBe("placeholder");
  });
});
