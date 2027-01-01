import { describe, expect, it } from "vitest";
import { buildPath, isRecordKey, routeOf } from "./routes";

describe("routeOf: the page each address shows", () => {
  it("the root is the landing signed out and the dashboard signed in", () => {
    expect(routeOf("/", false)).toEqual({ page: "landing" });
    expect(routeOf("/", true)).toEqual({ page: "dashboard" });
    expect(routeOf("", false)).toEqual({ page: "landing" });
  });

  it("/build is the browser's one app signed out, and the dashboard signed in", () => {
    expect(routeOf("/build", false)).toEqual({ page: "browser-app" });
    expect(routeOf("/build/", false)).toEqual({ page: "browser-app" });
    expect(routeOf("/build", true)).toEqual({ page: "dashboard" });
  });

  it("/build/<key> opens the record signed in, and the sign-in card signed out", () => {
    expect(routeOf("/build/3lbbxyz2abc2k", true)).toEqual({ page: "app", key: "3lbbxyz2abc2k" });
    expect(routeOf("/build/3lbbxyz2abc2k/", true)).toEqual({ page: "app", key: "3lbbxyz2abc2k" });
    expect(routeOf("/build/3lbbxyz2abc2k", false)).toEqual({ page: "sign-in-to-open", key: "3lbbxyz2abc2k" });
  });

  it("every key gets the same card signed out, whatever it names", () => {
    expect(routeOf("/build/nothing-here", false)).toEqual({ page: "sign-in-to-open", key: "nothing-here" });
  });

  it("/privacy is the privacy page, signed in or out", () => {
    for (const path of ["/privacy", "/privacy/"]) {
      expect(routeOf(path, false), path).toEqual({ page: "privacy" });
      expect(routeOf(path, true), path).toEqual({ page: "privacy" });
    }
  });

  it("anything else is the not-found page, signed in or out", () => {
    for (const path of ["/about", "/build/a/b", "/builder", "/build//", "/build/..", "/build/%20x", "/@alice.bsky.social"]) {
      expect(routeOf(path, false), path).toEqual({ page: "not-found" });
      expect(routeOf(path, true), path).toEqual({ page: "not-found" });
    }
  });
});

describe("record keys", () => {
  it("takes atproto's key characters and refuses . and ..", () => {
    expect(isRecordKey("self")).toBe(true);
    expect(isRecordKey("a.b:c~d_e-f")).toBe(true);
    expect(isRecordKey(".")).toBe(false);
    expect(isRecordKey("..")).toBe(false);
    expect(isRecordKey("")).toBe(false);
    expect(isRecordKey("x".repeat(513))).toBe(false);
    expect(isRecordKey("a b")).toBe(false);
  });
});

describe("buildPath", () => {
  it("is /build with no key and /build/<key> with one", () => {
    expect(buildPath()).toBe("/build");
    expect(buildPath("k1")).toBe("/build/k1");
  });
});
