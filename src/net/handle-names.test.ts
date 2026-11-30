import { describe, expect, it } from "vitest";
import { handlePrefix, isUnderHandle } from "./handle-names";

describe("names under a handle", () => {
  it("puts the handle's labels, reversed, between the wizard's domain and the temporary marker", () => {
    expect(handlePrefix("alice.example.com")).toBe("place.starting.com.example.alice.temp.");
    expect(handlePrefix("Bob.BSKY.social")).toBe("place.starting.social.bsky.bob.temp.");
  });

  it("accepts one name under the handle and nothing else", () => {
    expect(isUnderHandle("place.starting.com.example.alice.temp.recipe", "alice.example.com")).toBe(true);
    expect(isUnderHandle("place.starting.com.example.alice.temp.recipeStep2", "alice.example.com")).toBe(true);
    expect(isUnderHandle("place.starting.com.example.alice.temp.", "alice.example.com")).toBe(false);
    expect(isUnderHandle("place.starting.com.example.alice.temp.a.b", "alice.example.com")).toBe(false);
    expect(isUnderHandle("place.starting.com.example.alice.temp.my-type", "alice.example.com")).toBe(false);
    expect(isUnderHandle("place.starting.com.example.alice.temp.recipe", "alice.example.org")).toBe(false);
    expect(isUnderHandle("place.starting.example.alice.temp.recipe", "alice.example.com")).toBe(false);
  });
});
