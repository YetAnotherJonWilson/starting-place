/**
 * The name rule's folding, and the two case helpers it is built from. The helpers' cases are
 * carried from the old wizard's `tests/utils/text.test.ts`.
 */

import { describe, expect, it } from "vitest";
import { foldName, sameName, toCamelCase, toPascalCase } from "./names";

describe("toPascalCase", () => {
  it("converts space-separated words", () => {
    expect(toPascalCase("hello world")).toBe("HelloWorld");
  });

  it("converts hyphen-separated words", () => {
    expect(toPascalCase("my-app-name")).toBe("MyAppName");
  });

  it("handles single word", () => {
    expect(toPascalCase("hello")).toBe("Hello");
  });

  it("strips non-alphanumeric characters", () => {
    expect(toPascalCase("hello@world!")).toBe("HelloWorld");
  });

  it("handles empty string", () => {
    expect(toPascalCase("")).toBe("");
  });
});

describe("toCamelCase", () => {
  it("converts space-separated words", () => {
    expect(toCamelCase("hello world")).toBe("helloWorld");
  });

  it("lowercases first character", () => {
    expect(toCamelCase("MyApp")).toBe("myapp");
  });

  it("handles single word", () => {
    expect(toCamelCase("Hello")).toBe("hello");
  });
});

describe("foldName", () => {
  it("trims, lowercases, and drops every character that is not a letter or a digit", () => {
    expect(foldName("  Grocery Item  ")).toBe("groceryitem");
    expect(foldName("grocery-item")).toBe("groceryitem");
    expect(foldName("groceryItem")).toBe("groceryitem");
    expect(foldName("Top 10!")).toBe("top10");
  });

  it("agrees with the case helpers, lowercased", () => {
    for (const name of ["Grocery Item", "grocery-item", "groceryItem", "hello@world!", ""]) {
      expect(foldName(name)).toBe(toPascalCase(name).toLowerCase());
      expect(foldName(name)).toBe(toCamelCase(name).toLowerCase());
    }
  });

  it("turns an accented letter into its plain form", () => {
    expect(foldName("Café")).toBe("cafe");
    expect(foldName("Cafe\u0301")).toBe("cafe");
    expect(foldName("Über niño façade")).toBe("uberninofacade");
    expect(toPascalCase("café bar")).toBe("CafeBar");
    expect(toCamelCase("café bar")).toBe("cafeBar");
  });

  it("drops a letter that has no plain form", () => {
    expect(foldName("smørbrød")).toBe("smrbrd");
    expect(foldName("straße")).toBe("strae");
    expect(foldName("æ ł")).toBe("");
  });

  it("folds a name with no letter or digit to nothing", () => {
    expect(foldName("")).toBe("");
    expect(foldName("   ")).toBe("");
    expect(foldName("!?")).toBe("");
  });
});

describe("sameName", () => {
  it("says names that fold alike are the same, and others are not", () => {
    expect(sameName("Grocery Item", "groceryItem")).toBe(true);
    expect(sameName("Post", "post")).toBe(true);
    expect(sameName("post", "posts")).toBe(false);
    expect(sameName("café", "cafe")).toBe(true);
    expect(sameName("café", "caf")).toBe(false);
  });
});
