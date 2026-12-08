import { describe, expect, it } from "vitest";
import { appHost, appLabel, appLabelOfHost, currentAddress, didSuffix, handleLabel, LABEL, stageOf } from "./app-address";

/** True when a label has `--` in its third and fourth places, kept for international names. */
const idnShaped = (label: string): boolean => label.slice(2, 4) === "--";

describe("an app's address", () => {
  it("is the slug, two hyphens and the handle's first label, all lowercase", () => {
    expect(handleLabel("AliceExample.bsky.social")).toBe("aliceexample");
    expect(appLabel("grocery-test", "AliceExample.bsky.social")).toBe("grocery-test--aliceexample");
    expect(appHost(appLabel("grocery-test", "aliceexample.bsky.social"), "starting.place")).toBe("grocery-test--aliceexample.starting.place");
    expect(appHost("grocery-test--alice", "127.0.0.1:8080")).toBe("grocery-test--alice.localhost:8080");
    expect(appHost("grocery-test--alice", "[::1]:8080")).toBe("grocery-test--alice.localhost:8080");
    expect(appHost("grocery-test--alice", "localhost:5173")).toBe("grocery-test--alice.localhost:5173");
  });

  it("takes a suffix after a hyphen", () => {
    expect(appLabel("grocery-test", "aliceexample.bsky.social", "k3f9")).toBe("grocery-test--aliceexample-k3f9");
  });

  it("adds -app to a slug shorter than three characters, so no label is shaped like an international name", () => {
    expect(appLabel("go", "alice.example.com")).toBe("go-app--alice");
    expect(appLabel("x", "alice.example.com")).toBe("x-app--alice");
    expect(appLabel("abc", "alice.example.com")).toBe("abc--alice");
    for (const slug of ["a", "ab", "abc", "ab-cd-ef"]) expect(idnShaped(appLabel(slug, "alice.example.com")), slug).toBe(false);
  });

  it("fits in 63 characters: the slug shortened first, then the handle's label, never ending in a hyphen", () => {
    const longSlug = "a-very-long-app-name-that-goes-on-and-on-well-past-what-fits-he";
    const longHandle = `${"h".repeat(30)}-${"i".repeat(32)}.example.com`;
    for (const [slug, handle, suffix] of [
      [longSlug, "alice.example.com", ""],
      [longSlug, "alice.example.com", "k3f9k3f9k3f9k3f9"],
      [longSlug, longHandle, ""],
      [longSlug, longHandle, "k3f9"],
      ["go", longHandle, "k3f9"],
      ["recipe-box", longHandle, ""],
    ] as const) {
      const label = appLabel(slug, handle, suffix);
      expect(label.length, label).toBeLessThanOrEqual(63);
      expect(LABEL.test(label), label).toBe(true);
      expect(idnShaped(label), label).toBe(false);
      if (suffix !== "") expect(label.endsWith(`-${suffix}`), label).toBe(true);
    }
    expect(appLabel(longSlug, "alice.example.com")).toBe("a-very-long-app-name-that-goes-on-and-on-well-past-what--alice");
    // A cut that would end in a hyphen drops it.
    expect(appLabel("abcdefghij-klmnop", "h".repeat(50))).toBe(`abcdefghij--${"h".repeat(50)}`);
    // The handle's label gives way once the slug is down to six characters.
    expect(appLabel("recipe-box", longHandle)).toBe(`recipe--${"h".repeat(30)}-${"i".repeat(24)}`);
  });

  it("takes its suffix from the DID: the same every time, letters and digits 2 to 7", async () => {
    const a = await didSuffix("did:plc:aaaaaaaaaaaaaaaaaaaaaaaa");
    expect(a).toMatch(/^[a-z2-7]{4}$/);
    expect(await didSuffix("did:plc:aaaaaaaaaaaaaaaaaaaaaaaa")).toBe(a);
    expect(await didSuffix("did:plc:bbbbbbbbbbbbbbbbbbbbbbbb")).not.toBe(a);
    expect((await didSuffix("did:plc:aaaaaaaaaaaaaaaaaaaaaaaa", 8)).startsWith(a)).toBe(true);
  });

  it("is read back from a host: one subdomain of starting.place or localhost", () => {
    expect(appLabelOfHost("grocery-test--alice.starting.place")).toBe("grocery-test--alice");
    expect(appLabelOfHost("Grocery-Test--Alice.Starting.Place")).toBe("grocery-test--alice");
    expect(appLabelOfHost("grocery-test--alice.localhost")).toBe("grocery-test--alice");
    expect(appLabelOfHost("starting.place")).toBeUndefined();
    expect(appLabelOfHost("localhost")).toBeUndefined();
    expect(appLabelOfHost("wizard.example")).toBeUndefined();
    expect(appLabelOfHost("notstarting.place")).toBeUndefined();
    expect(appLabelOfHost("a.b.starting.place")).toBe("");
  });

  it("on staging, ends in --stg after any suffix, and still fits in 63 characters", () => {
    expect(appLabel("recipes", "alice.example.com", "", "staging")).toBe("recipes--alice--stg");
    expect(appLabel("recipes", "alice.example.com", "k3f9", "staging")).toBe("recipes--alice-k3f9--stg");
    expect(appLabel("go", "alice.example.com", "", "staging")).toBe("go-app--alice--stg");
    const label = appLabel("a-very-long-app-name-that-goes-on-and-on-well-past-what-fits-he", `${"h".repeat(40)}.example.com`, "k3f9", "staging");
    expect(label.length, label).toBeLessThanOrEqual(63);
    expect(LABEL.test(label), label).toBe(true);
    expect(label.endsWith("-k3f9--stg"), label).toBe(true);
  });

  it("from the staging wizard, sits under starting.place beside the live apps", () => {
    expect(appHost("recipes--alice--stg", "staging.starting.place")).toBe("recipes--alice--stg.starting.place");
    expect(appHost("recipes--alice", "starting.place")).toBe("recipes--alice.starting.place");
    expect(appHost("recipes--alice", "staging.example.com")).toBe("recipes--alice.staging.example.com");
  });

  it("is read back by each copy only from its own labels: --stg ones on staging, never on the live site", () => {
    expect(appLabelOfHost("recipes--alice--stg.starting.place")).toBe("");
    expect(appLabelOfHost("recipes--alice--stg.starting.place", "staging")).toBe("recipes--alice--stg");
    expect(appLabelOfHost("recipes--alice.starting.place", "staging")).toBe("");
    expect(appLabelOfHost("staging.starting.place", "staging")).toBeUndefined();
    expect(appLabelOfHost("a.b.starting.place", "staging")).toBe("");
  });

  it("takes its stage from a setting: staging, or live for anything else", () => {
    expect(stageOf("staging")).toBe("staging");
    expect(stageOf(undefined)).toBe("live");
    expect(stageOf("")).toBe("live");
    expect(stageOf("production")).toBe("live");
  });

  it("is shown only in its current kind; an address of the first kind is no longer the app's", () => {
    expect(currentAddress("grocery-test--alice.starting.place")).toBe("grocery-test--alice.starting.place");
    expect(currentAddress("starting.place/apps/alice.example.com/grocery-test")).toBeUndefined();
    expect(currentAddress(undefined)).toBeUndefined();
  });
});
