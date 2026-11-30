// The generator and the worker's publish route agree on names: every new type a signed-in
// author's app has, named by `recordTypeName`, passes the route's `isUnderHandle` check.
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { AppSpec } from "../types/appspec";
import { isUnderHandle } from "../net/handle-names";
import { newLexicons } from "./names";
import { appScope } from "./project";

const FIXTURES = join(__dirname, "../../fixtures");
const files = readdirSync(FIXTURES).filter((f) => f.endsWith(".appspec.json")).sort();

describe("the generator's names and the publish route's check", () => {
  for (const handle of ["alice.example.com", "@Bob.Bsky.Social"]) {
    it(`every fixture's new types are under ${handle}`, () => {
      for (const file of files) {
        const spec = JSON.parse(readFileSync(join(FIXTURES, file), "utf8")) as AppSpec;
        for (const { nsid } of newLexicons(spec, { handle })) expect(isUnderHandle(nsid, handle.replace(/^@/, "").toLowerCase()), `${file}: ${nsid}`).toBe(true);
      }
    });
  }

  it("a placeholder name is never under a handle", () => {
    const spec = JSON.parse(readFileSync(join(FIXTURES, files[0]!), "utf8")) as AppSpec;
    for (const { nsid } of newLexicons(spec, { placeholder: "q7m2x9c4h1t8b5wk" })) expect(isUnderHandle(nsid, "alice.example.com")).toBe(false);
  });

  it("the deployed sign-in scope names each type the app uses", () => {
    const spec = JSON.parse(readFileSync(join(FIXTURES, files[0]!), "utf8")) as AppSpec;
    const scope = appScope(spec, { handle: "alice.example.com" }).split(" ");
    expect(scope[0]).toBe("atproto");
    for (const { nsid } of newLexicons(spec, { handle: "alice.example.com" })) expect(scope).toContain(`repo:${nsid}`);
  });
});
