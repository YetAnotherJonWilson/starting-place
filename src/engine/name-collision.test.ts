/**
 * Carried from the old wizard's `tests/views/resolveNameCollision.test.ts`: the proposal
 * cases and the duplicate-adoption cases, read from the AppSpec's data types.
 */

import { describe, expect, it } from "vitest";
import type { DataType } from "../types/appspec";
import { findDuplicateNsidAdoption, resolveNameCollision } from "./name-collision";

type NamedType = Pick<DataType, "id" | "name" | "source" | "lexicon">;

function type(given: { id: string; name?: string }): NamedType {
  return { id: given.id, name: given.name ?? "", source: "new" };
}

function adopted(id: string, name: string, nsid: string): NamedType {
  return { id, name, source: "existing-lexicon", lexicon: { nsid } };
}

describe("resolveNameCollision", () => {
  it("returns lastSegment unchanged when no collision exists", () => {
    const types = [type({ id: "existing", name: "recipe" })];

    const result = resolveNameCollision("post", "app.bsky.feed.post", "new", types);

    expect(result).toEqual({ candidateName: "post", needsPrompt: false });
  });

  it("proposes the second-to-last segment and the last, as words, on a collision with a type the app defines", () => {
    const types = [type({ id: "custom", name: "post" })];

    const result = resolveNameCollision("post", "app.bsky.feed.post", "new", types);

    expect(result).toEqual({ candidateName: "feed post", needsPrompt: false });
  });

  it("proposes the same way on a collision with an adopted type, and leaves that type's name alone", () => {
    const types = [adopted("existing", "post", "com.example.post")];
    const before = JSON.stringify(types);

    const result = resolveNameCollision("post", "app.bsky.feed.post", "new", types);

    expect(result).toEqual({ candidateName: "feed post", needsPrompt: false });
    expect(JSON.stringify(types)).toBe(before);
  });

  it("handles three-way collision: custom + adopted + new adopted", () => {
    const types = [type({ id: "custom", name: "post" }), adopted("adopted1", "Post", "com.example.post")];

    const result = resolveNameCollision("post", "app.bsky.feed.post", "new", types);

    expect(result).toEqual({ candidateName: "feed post", needsPrompt: false });
  });

  it("sets needsPrompt when the proposal still collides", () => {
    const types = [type({ id: "blocker", name: "feedPost" }), type({ id: "custom", name: "post" })];

    const result = resolveNameCollision("post", "app.bsky.feed.post", "new", types);

    // "feed post" is the same name as the existing type named "feedPost"
    expect(result).toEqual({ candidateName: "feed post", needsPrompt: true });
  });

  it("uses second-to-last NSID segment for different namespace depths", () => {
    const types = [adopted("existing", "post", "xyz.social.post")];

    const result = resolveNameCollision("post", "com.example.post", "new", types);

    expect(result.candidateName).toBe("example post");
  });

  it("detects collisions under the name rule: case, spacing and punctuation do not tell names apart", () => {
    for (const name of ["Post", "p-o-s-t", " post "]) {
      const result = resolveNameCollision("post", "app.bsky.feed.post", "new", [type({ id: "existing", name })]);
      expect(result).toEqual({ candidateName: "feed post", needsPrompt: false });
    }
  });

  it("leaves the type being adopted out of the collision check", () => {
    const types = [type({ id: "new", name: "post" }), type({ id: "other", name: "recipe" })];

    const result = resolveNameCollision("post", "app.bsky.feed.post", "new", types);

    expect(result).toEqual({ candidateName: "post", needsPrompt: false });
  });

  it("writes a segment of several words as words", () => {
    const types = [type({ id: "existing", name: "list item" })];

    const result = resolveNameCollision("listItem", "app.bsky.graph.listItem", "new", types);

    expect(result).toEqual({ candidateName: "graph list item", needsPrompt: false });
  });

  it("handles NSID with only two segments", () => {
    const types = [type({ id: "existing", name: "post" })];

    const result = resolveNameCollision("post", "example.post", "new", types);

    expect(result).toEqual({ candidateName: "example post", needsPrompt: false });
  });
});

describe("findDuplicateNsidAdoption", () => {
  it("returns undefined when no other type uses the NSID", () => {
    const types = [type({ id: "current" }), adopted("other", "recipe", "com.example.recipe")];

    expect(findDuplicateNsidAdoption("app.bsky.graph.listitem", "current", types)).toBeUndefined();
  });

  it("returns the conflicting type when another type uses the same NSID", () => {
    const types = [type({ id: "current" }), adopted("other", "list item", "app.bsky.graph.listitem")];

    const result = findDuplicateNsidAdoption("app.bsky.graph.listitem", "current", types);
    expect(result?.id).toBe("other");
    expect(result?.name).toBe("list item");
  });

  it("ignores the current type when it already has the same NSID (re-adopt)", () => {
    const types = [
      adopted("current", "list item", "app.bsky.graph.listitem"),
      adopted("other", "post", "com.example.post"),
    ];

    expect(findDuplicateNsidAdoption("app.bsky.graph.listitem", "current", types)).toBeUndefined();
  });
});
