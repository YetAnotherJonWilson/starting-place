import { describe, expect, it } from "vitest";
import { article } from "./names";

describe("article", () => {
  it.each([
    ["item", "an"], ["Item", "an"], ["“email”", "an"], ["apple", "an"], ["hour", "an"],
    ["Grocery item", "a"], ["recipe", "a"], ["user", "a"], ["unit", "a"], ["one-off", "a"],
    ["umbrella", "an"], ["update", "an"],
  ])("%s takes %s", (word, a) => expect(article(word)).toBe(a));
});
