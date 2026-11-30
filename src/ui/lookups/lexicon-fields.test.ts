import { describe, expect, it } from "vitest";
import type { LexiconDoc } from "./lexicon-garden";
import { lexiconRecordFields } from "./lexicon-fields";

function recordDoc(key: string | undefined, properties: Record<string, Record<string, unknown>>, required: string[] = []): LexiconDoc {
  return {
    lexicon: 1,
    id: "com.example.recipe",
    defs: { main: { type: "record", ...(key ? { key } : {}), record: { type: "object", required, properties } } },
  };
}

describe("lexiconRecordFields", () => {
  it("reads cardinality from the record key: literal:self is one, anything else many", () => {
    expect(lexiconRecordFields(recordDoc("literal:self", {}))?.cardinality).toBe("singleton");
    expect(lexiconRecordFields(recordDoc("tid", {}))?.cardinality).toBe("collection");
    expect(lexiconRecordFields(recordDoc("any", {}))?.cardinality).toBe("collection");
    expect(lexiconRecordFields(recordDoc(undefined, {}))?.cardinality).toBe("collection");
  });

  it("gives null when the main definition is not a record", () => {
    expect(lexiconRecordFields({ id: "a.b.get", defs: { main: { type: "query" } } })).toBeNull();
    expect(lexiconRecordFields({ id: "a.b.defs", defs: {} })).toBeNull();
  });

  it("maps the simple kinds and keeps required", () => {
    const result = lexiconRecordFields(
      recordDoc(
        "tid",
        {
          title: { type: "string", maxLength: 300 },
          servings: { type: "integer" },
          vegan: { type: "boolean" },
          createdAt: { type: "string", format: "datetime" },
          source: { type: "string", format: "uri" },
          course: { type: "string", enum: ["starter", "main", "dessert"] },
          cuisine: { type: "string", knownValues: ["thai", "french"] },
        },
        ["title", "createdAt"],
      ),
    );
    expect(result?.fields).toEqual([
      { name: "title", required: true, type: "text" },
      { name: "servings", required: false, type: "number" },
      { name: "vegan", required: false, type: "yes-no" },
      { name: "createdAt", required: true, type: "date" },
      { name: "source", required: false, type: "text" },
      { name: "course", required: false, type: "enum", values: ["starter", "main", "dessert"] },
      { name: "cuisine", required: false, type: "text" },
    ]);
    expect(result?.unmapped).toEqual([]);
  });

  it("maps a blob with its accept list and size limit", () => {
    const result = lexiconRecordFields(recordDoc("tid", { photo: { type: "blob", accept: ["image/*"], maxSize: 1000000 } }));
    expect(result?.fields).toEqual([{ name: "photo", required: false, type: "blob", accept: ["image/*"], maxSize: 1000000 }]);
  });

  it("maps an array of inline objects to a list of sub-objects", () => {
    const result = lexiconRecordFields(
      recordDoc("tid", {
        steps: {
          type: "array",
          items: {
            type: "object",
            required: ["text"],
            properties: { text: { type: "string" }, minutes: { type: "integer" }, link: { type: "ref", ref: "#x" } },
          },
        },
      }),
    );
    expect(result?.fields).toEqual([
      {
        name: "steps",
        required: false,
        type: "object-list",
        fields: [
          { name: "text", required: true, type: "text" },
          { name: "minutes", required: false, type: "number" },
        ],
      },
    ]);
  });

  it("lists what no field kind holds, with the lexicon type", () => {
    const result = lexiconRecordFields(
      recordDoc("tid", {
        subject: { type: "ref", ref: "com.atproto.repo.strongRef" },
        embed: { type: "union", refs: ["#a", "#b"] },
        meta: { type: "object", properties: {} },
        tags: { type: "array", items: { type: "string" } },
        raw: { type: "bytes" },
        link: { type: "cid-link" },
        anything: { type: "unknown" },
      }),
    );
    expect(result?.fields).toEqual([]);
    expect(result?.unmapped.map((u) => [u.name, u.lexiconType])).toEqual([
      ["subject", "ref"],
      ["embed", "union"],
      ["meta", "object"],
      ["tags", "array of string"],
      ["raw", "bytes"],
      ["link", "cid-link"],
      ["anything", "unknown"],
    ]);
  });
});
