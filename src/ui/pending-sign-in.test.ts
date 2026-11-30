// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { keepPending, takePending } from "./pending-sign-in";

describe("the pending sign-in, kept across the trip to the PDS", () => {
  beforeEach(() => sessionStorage.clear());

  it("is read back once, then gone", () => {
    keepPending({ kind: "app", handle: "alice.test", held: "A reading log" });
    expect(takePending()).toEqual({ kind: "app", handle: "alice.test", held: "A reading log" });
    expect(takePending()).toBeUndefined();
  });

  it("reads nothing from text that is not one", () => {
    sessionStorage.setItem("wizard-pending-sign-in", "{");
    expect(takePending()).toBeUndefined();
    sessionStorage.setItem("wizard-pending-sign-in", JSON.stringify({ kind: "elsewhere", handle: "a" }));
    expect(takePending()).toBeUndefined();
    sessionStorage.setItem("wizard-pending-sign-in", JSON.stringify({ kind: "file", handle: "a", fileText: 3 }));
    expect(takePending()).toBeUndefined();
  });
});
