/**
 * The check of the whole working document (`builder/ui-spec.md` § 3 item 8, "One validator",
 * in appspec-design). One function, `validate`, takes a working document and returns the list
 * of records, empty when the document passes.
 *
 * It is written by hand against `schema/v0.md` § Validity, "The working document": one check
 * per numbered rule, each with a comment citing the rule's number, and then the name rule
 * (§ Validity, "The name rule").
 *
 * Two limits the schema states, kept throughout:
 *
 * - A reference to an item that does not exist is accepted. The reference rules check the
 *   kind of an item that is there.
 * - What is only missing is not refused: a value a later question will supply is for the
 *   finished AppSpec's check, not this one.
 *
 * The document is read as plain data, since a document handed in from outside the engine may
 * hold anything; nothing here throws.
 */

import { foldName, sameName } from "./names";
import { holdsPicture } from "./pictures";
import type { Problem } from "./problems";
import type { InlayDefinition } from "../templates/support";

type Path = (string | number)[];
type Obj = Record<string, unknown>;

type Kind = "answers" | "requirements" | "dataTypes" | "reads" | "methods" | "components" | "views";

const KINDS: readonly Kind[] = ["answers", "requirements", "dataTypes", "reads", "methods", "components", "views"];

/** The word for one item of a kind, with its article. */
const A_KIND: Record<Kind, string> = {
  answers: "an answer",
  requirements: "a requirement",
  dataTypes: "a data type",
  reads: "a read",
  methods: "a method",
  components: "a component",
  views: "a view",
};

/** The schema's number this builder reads (rule 31). */
const APPSPEC = "0";

const FIELD_TYPES = [
  "text",
  "number",
  "yes-no",
  "date",
  "reference",
  "list-of-reference",
  "enum",
  "id",
  "created",
  "blob",
  "object-list",
  "external-id",
  "provenance",
  "record-snapshot",
];
const NESTED_FIELD_TYPES = ["text", "number", "yes-no", "date", "reference", "list-of-reference", "enum", "blob", "external-id"];
const COMPONENT_TYPES = [
  "list",
  "detail",
  "form",
  "table",
  "card",
  "menu",
  "text",
  "checklist",
  "image",
  "gallery",
  "search",
  "filter",
  "calendar",
  "forward-back",
  "direct",
  "group",
  "open",
];
const TEXT_NODES = ["heading", "paragraph", "caption", "infoBox", "banner"];
const NODE_TYPES = [...TEXT_NODES, "image", "external-media"];

/** The field settings and the kinds each may sit on (rule 98). */
const FIELD_SETTINGS: readonly [string, readonly string[]][] = [
  ["refTarget", ["reference", "list-of-reference"]],
  ["snapshotOf", ["record-snapshot"]],
  ["values", ["enum"]],
  ["tombstoneValue", ["enum"]],
  ["accept", ["blob"]],
  ["maxSize", ["blob"]],
  ["fields", ["object-list"]],
  ["authorities", ["external-id"]],
];

function isObj(v: unknown): v is Obj {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function has(o: Obj, key: string): boolean {
  return o[key] !== undefined;
}

function listOf(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}

function strings(v: unknown): string[] {
  return listOf(v).filter((s): s is string => typeof s === "string");
}

function quote(v: unknown): string {
  return `“${typeof v === "string" ? v : JSON.stringify(v)}”`;
}

function orList(values: readonly string[]): string {
  const quoted = values.map((v) => `"${v}"`);
  if (quoted.length <= 1) return quoted.join("");
  return `${quoted.slice(0, -1).join(", ")} or ${quoted[quoted.length - 1]}`;
}

/** Whether two plain values hold the same thing, whatever order their keys were written in. */
function same(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => same(v, b[i]));
  }
  if (isObj(a) && isObj(b)) {
    const keys = Object.keys(a).filter((k) => a[k] !== undefined);
    return keys.length === Object.keys(b).filter((k) => b[k] !== undefined).length && keys.every((k) => same(a[k], b[k]));
  }
  return a === b;
}

/** A DID: `did:`, a method name, and the method's own identifier. */
function isDid(v: unknown): boolean {
  return typeof v === "string" && /^did:[a-z0-9]+:[A-Za-z0-9._:%-]*[A-Za-z0-9._-]$/.test(v);
}

/** What an input's `type` asks for, as far as the document can tell. */
type InputKind =
  | { kind: "record"; target: string }
  | { kind: "enum"; values: unknown[]; open: boolean }
  | { kind: "reference" | "list-of-reference"; target: unknown }
  | { kind: "unknown" };

/**
 * Checks a working document against every rule of `schema/v0.md` § Validity, "The working
 * document", and the name rule. Returns one record per thing that is wrong, each about the
 * document, with the path to the place; an empty list when the document passes.
 *
 * `known` holds what the session knows beside the document: the Inlay definitions handed in
 * at T12 (`builder/ui-spec.md` § 3 item 6), against which a composite's slot names are
 * checked. A composite whose definition is not known has its slot names unchecked.
 */
export function validate(doc: unknown, known: { inlayDefinitions?: ReadonlyMap<string, InlayDefinition> } = {}): Problem[] {
  const out: Problem[] = [];
  const bad = (path: Path, sentence: string): void => {
    out.push({ where: "document", path, sentence });
  };

  if (!isObj(doc)) {
    bad([], "The document is not an object.");
    return out;
  }

  // Rule 31, for a number past this builder's: a newer builder made the document, and its
  // other slots may follow rules this one does not know, so that is the one record.
  if (typeof doc.appspec === "string" && /^[0-9]+$/.test(doc.appspec) && Number(doc.appspec) > Number(APPSPEC)) {
    bad(["appspec"], "This app was made by a newer version of the builder, which this one cannot open.");
    return out;
  }

  // -------------------------------------------------------------------------
  // The items by id, and the tools the rules share
  // -------------------------------------------------------------------------

  const byId = {} as Record<Kind, Map<string, Obj>>;
  for (const kind of KINDS) {
    byId[kind] = new Map();
    for (const item of listOf(doc[kind])) {
      if (isObj(item) && typeof item.id === "string" && !byId[kind].has(item.id)) byId[kind].set(item.id, item);
    }
  }
  const exists = (id: string): boolean => KINDS.some((kind) => byId[kind].has(id));

  /** Calls `fn` for each entry of a list, a non-object entry read as an empty one. */
  const each = (value: unknown, path: Path, fn: (item: Obj, at: Path, index: number) => void): void => {
    listOf(value).forEach((item, i) => fn(isObj(item) ? item : {}, [...path, i], i));
  };

  /** How an item is called in a sentence: by its name, else its id, else its place. */
  const called = (word: string, item: Obj, at: Path): string => {
    if (typeof item.name === "string" && item.name.trim() !== "") return `The ${word} ${quote(item.name)}`;
    if (typeof item.id === "string") return `The ${word} ${quote(item.id)}`;
    return `The ${word} at position ${String(at[at.length - 1])}`;
  };

  /** Required keys: one record per key that is absent, at where the key would be. */
  const need = (o: Obj, at: Path, keys: readonly string[], who: string): void => {
    for (const key of keys) if (!has(o, key)) bad([...at, key], `${who} has no ${key}.`);
  };

  /**
   * A slot `## Shape` writes as a list (or as an object) holds one, when present. The rules
   * read past a slot of the wrong kind, but the engine walks these, so one is refused.
   */
  const shaped = (o: Obj, at: Path, keys: readonly string[], who: string, kind: "list" | "object" = "list"): void => {
    for (const key of keys) {
      if (!has(o, key)) continue;
      const ok = kind === "list" ? Array.isArray(o[key]) : isObj(o[key]);
      if (!ok) bad([...at, key], `${who}: its ${key} must be ${kind === "list" ? "a list" : "an object"}.`);
    }
  };

  /** A closed set: the slot's value, when present, is one of the values listed. */
  const oneOf = (o: Obj, at: Path, key: string, allowed: readonly string[], who: string): void => {
    if (has(o, key) && !(typeof o[key] === "string" && allowed.includes(o[key] as string))) {
      bad([...at, key], `${who} has ${key} ${quote(o[key])}; it must be ${orList(allowed)}.`);
    }
  };

  /**
   * A reference slot: the id names an item of the kind given. An id that names nothing in
   * the document is accepted (the first limit); one that names an item of another kind is
   * refused.
   */
  const refers = (id: unknown, at: Path, kind: Kind, slot: string): boolean => {
    if (typeof id !== "string") {
      bad(at, `${slot} must hold the id of ${A_KIND[kind]}.`);
      return false;
    }
    if (!byId[kind].has(id) && exists(id)) {
      bad(at, `${slot} names ${quote(id)}, which is not ${A_KIND[kind]}.`);
      return false;
    }
    return true;
  };

  const typeOf = (id: unknown): Obj | undefined => (typeof id === "string" ? byId.dataTypes.get(id) : undefined);
  const fieldsOf = (type: Obj): Obj[] => listOf(type.fields).filter(isObj);
  const fieldOf = (type: Obj, name: unknown): Obj | undefined => fieldsOf(type).find((f) => f.name === name);
  /** Whether a field type holds a date: a date the person enters, or the created date. */
  const isDate = (type: unknown): boolean => type === "date" || type === "created";
  const isReferenceField = (f: Obj): boolean => f.type === "reference" || f.type === "list-of-reference";

  /** The ids a read returns, in either form of `returns`. */
  const returnedIds = (read: Obj): string[] => {
    const returns = read.returns;
    if (!isObj(returns)) return [];
    if (typeof returns.dataTypeId === "string") return [returns.dataTypeId];
    return strings(returns.dataTypeIds);
  };
  /** The returned types that are in the document. */
  const returnedTypes = (read: Obj): Obj[] =>
    returnedIds(read)
      .map((id) => byId.dataTypes.get(id))
      .filter((t): t is Obj => t !== undefined);

  /** The data types a `do-data` requirement names: the types the app writes. */
  const written = new Set<string>();
  for (const r of listOf(doc.requirements)) {
    if (isObj(r) && r.type === "do-data") for (const id of strings(r.dataTypeIds)) written.add(id);
  }

  const inputKind = (type: unknown): InputKind => {
    if (!isObj(type)) return { kind: "unknown" };
    if (typeof type.dataTypeId === "string") return { kind: "record", target: type.dataTypeId };
    if (Array.isArray(type.enum)) return { kind: "enum", values: type.enum, open: false };
    if (isObj(type.field)) {
      const owner = typeOf(type.field.dataTypeId);
      const field = owner === undefined ? undefined : fieldOf(owner, type.field.field);
      if (field === undefined) return { kind: "unknown" };
      // An enum field's values may still be an empty list, to be filled by a later question.
      if (field.type === "enum") return { kind: "enum", values: listOf(field.values), open: listOf(field.values).length === 0 };
      if (field.type === "reference" || field.type === "list-of-reference") return { kind: field.type, target: field.refTarget };
    }
    return { kind: "unknown" };
  };

  /** The inputs of a node whose type is a record of a data type. */
  const recordInputs = (node: Obj): Obj[] =>
    listOf(node.inputs).filter((i): i is Obj => isObj(i) && isObj(i.type) && typeof i.type.dataTypeId === "string");

  /** Rules 10, 42, 60 and 61, for the `inputs` of a read, a component or a view. */
  const checkInputs = (node: Obj, at: Path, who: string): void => {
    each(node.inputs, [...at, "inputs"], (input, p) => {
      const what = typeof input.name === "string" ? `The input ${quote(input.name)} of ${who}` : `An input of ${who}`;
      // Rule 10: an entry of `inputs` has `name` and `type`.
      need(input, p, ["name", "type"], what);
      const type = input.type;
      if (isObj(type)) {
        if (has(type, "field")) {
          const field = isObj(type.field) ? type.field : {};
          // Rule 10: a `type` of the `field` form carries `dataTypeId` and `field`.
          need(field, [...p, "type", "field"], ["dataTypeId", "field"], `${what}: its type`);
          if (has(field, "dataTypeId") && has(field, "field")) {
            // Rule 60: the `field` form names an enum, a reference or a list-of-references
            // field of the named type; a free-text field is refused. Accepted when it names no
            // field of the type, in a working document: a gone field (rule 61's note).
            if (refers(field.dataTypeId, [...p, "type", "field", "dataTypeId"], "dataTypes", `${what}: its type`)) {
              const owner = typeOf(field.dataTypeId);
              if (owner !== undefined) {
                const named = fieldOf(owner, field.field);
                if (named !== undefined && named.type !== "enum" && !isReferenceField(named)) {
                  bad([...p, "type", "field", "field"], `${what} takes its values from the field ${quote(field.field)}, which is not a list of choices or a link to a record.`);
                }
              }
            }
          }
        }
        // Rule 60: `dataTypeId` names a data type.
        if (has(type, "dataTypeId")) refers(type.dataTypeId, [...p, "type", "dataTypeId"], "dataTypes", `${what}: its type`);
        // Rule 42: the `enum` form is a non-empty list of distinct values.
        if (has(type, "enum")) {
          const values = type.enum;
          if (!Array.isArray(values) || values.length === 0) {
            bad([...p, "type", "enum"], `${what} needs at least one value in its list.`);
          } else if (new Set(values).size !== values.length) {
            bad([...p, "type", "enum"], `${what} lists the same value twice.`);
          }
        }
      }

      if (!has(input, "startsFrom")) return;
      const start = isObj(input.startsFrom) ? input.startsFrom : {};
      const sp = [...p, "startsFrom"];
      const asked = inputKind(type);
      if (has(start, "constant")) {
        // Rule 61: `constant` is one of a closed-list input's legal values, never a record.
        if (asked.kind === "enum") {
          if (!asked.open && !asked.values.includes(start.constant)) {
            bad([...sp, "constant"], `${what} starts from ${quote(start.constant)}, which is not one of its values.`);
          }
        } else if (asked.kind !== "unknown") {
          bad([...sp, "constant"], `${what} holds a record, so it cannot start from a fixed value.`);
        }
        return;
      }
      // Rule 10: a `startsFrom` carries `dataTypeId` and `field`, or `constant`.
      if (!has(start, "dataTypeId") || !has(start, "field")) {
        bad(sp, `${what}: its starting value needs a data type and a field, or a fixed value.`);
        return;
      }
      // Rule 61: the `dataTypeId` and `field` form names a field of a singleton type whose
      // kind and value set fit the input's type.
      if (!refers(start.dataTypeId, [...sp, "dataTypeId"], "dataTypes", `${what}: its starting value`)) return;
      const owner = typeOf(start.dataTypeId);
      if (owner === undefined) return;
      if (owner.cardinality === "collection") {
        bad(sp, `${what} starts from a data type that holds many records; it must be one that holds a single record.`);
        return;
      }
      // A field that names no field of the type is a gone field: a working document may
      // carry one, as it may a reference to a gone item; the incomplete list reports it
      // (decisions 2026-11-23, second: a list sorted by, filtered by or started from a
      // field that is gone). Every other slot naming a field accepts a gone one the same way.
      const from = fieldOf(owner, start.field);
      if (from === undefined) return;
      const misfit = (): void => bad(sp, `${what} starts from the field ${quote(start.field)}, which does not fit the input's type.`);
      if (asked.kind === "enum") {
        if (from.type !== "enum") misfit();
        else if (!asked.open && !listOf(from.values).every((v) => asked.values.includes(v))) {
          bad(sp, `${what} starts from the field ${quote(start.field)}, which has a value the input does not allow.`);
        }
      } else if (asked.kind === "record") {
        if (from.type !== "reference" || from.refTarget !== asked.target) misfit();
      } else if (asked.kind === "reference" || asked.kind === "list-of-reference") {
        if (from.type !== asked.kind || from.refTarget !== asked.target) misfit();
      }
    });
  };

  /** Rules 77, 78 and 79: input names are unique on one node, compared as spelled. */
  const checkInputNames = (node: Obj, at: Path, who: string, taken: ReadonlySet<string> = new Set()): void => {
    const seen = new Set<string>();
    each(node.inputs, [...at, "inputs"], (input, p) => {
      if (typeof input.name !== "string") return;
      if (seen.has(input.name)) bad([...p, "name"], `${who} has two inputs called ${quote(input.name)}.`);
      else if (taken.has(input.name)) {
        // Rule 78, second half.
        bad([...p, "name"], `${who} has an input called ${quote(input.name)}, and so does a read it shows.`);
      }
      seen.add(input.name);
    });
  };

  /** Rule 44 and rule 107 for one `from`, a read's own or a `derivesFrom` entry's. */
  const checkFrom = (from: unknown, at: Path, who: string): void => {
    if (from === "self" || from === "network") return;
    // Rule 44: `"self"`, `"network"`, or `{ "set": … }`.
    if (!isObj(from) || !has(from, "set")) {
      bad(at, `${who} has from ${quote(from)}; it must be "self", "network" or a set of people.`);
      return;
    }
    const set = from.set;
    if (set === "configured") return;
    if (Array.isArray(set)) {
      // Rule 107: each identity in a literal `set` of a `from` is a DID.
      set.forEach((identity, i) => {
        if (!isDid(identity)) bad([...at, "set", i], `${who} lists ${quote(identity)} among its people, which is not a DID.`);
      });
      return;
    }
    // Rule 44: the set is a list of identities, `"configured"`, or the `{ "of": "input", … }` form.
    if (!isObj(set) || set.of !== "input") {
      bad(isObj(set) ? [...at, "set", "of"] : [...at, "set"], `${who} has a set of people that is not a list of identities, "configured", or taken from an input.`);
    }
  };

  /** Rules 6, 22 to 25, 39, 40, 56, 57, 98 and 99, for one list of fields. */
  const checkFields = (fields: unknown, at: Path, typeName: string, nested: boolean): void => {
    each(fields, at, (field, p) => {
      const what = typeof field.name === "string" ? `The field ${quote(field.name)} of ${typeName}` : `A field of ${typeName}`;
      // Rule 6: an entry of a data type's `fields`, at both levels: `name`, `type`, `required`.
      need(field, p, ["name", "type", "required"], what);
      const type = field.type;
      if (nested) {
        // Rule 40: a field inside an `object-list` field's `fields` is one of nine kinds.
        if (has(field, "type") && !(typeof type === "string" && NESTED_FIELD_TYPES.includes(type))) {
          bad([...p, "type"], `${what} has type ${quote(type)}; inside a list of objects it must be ${orList(NESTED_FIELD_TYPES)}.`);
        }
      } else {
        // Rule 39: a field's `type` is one of the thirteen.
        oneOf(field, p, "type", FIELD_TYPES, what);
      }
      // Rule 22: `refTarget` is required when a field's `type` is `reference` or `list-of-reference`.
      if (isReferenceField(field) && !has(field, "refTarget")) bad([...p, "refTarget"], `${what} links to a record and does not say of which data type.`);
      // Rule 23: `snapshotOf` is required when a field's `type` is `record-snapshot`.
      if (type === "record-snapshot" && !has(field, "snapshotOf")) bad([...p, "snapshotOf"], `${what} holds a copy of a record and does not say of which data type.`);
      // Rule 24: `values` is required when a field's `type` is `enum`.
      if (type === "enum" && !has(field, "values")) bad([...p, "values"], `${what} is a list of choices and has no values.`);
      // Rule 25: the nested `fields` is required when a field's `type` is `object-list`.
      if (type === "object-list" && !has(field, "fields")) bad([...p, "fields"], `${what} is a list of objects and has no fields.`);
      // Rule 98: a field's settings sit only on their kinds.
      for (const [setting, kinds] of FIELD_SETTINGS) {
        if (has(field, setting) && !(typeof type === "string" && kinds.includes(type))) {
          bad([...p, setting], `${what} carries ${setting}, which belongs only on a field of type ${orList(kinds)}.`);
        }
      }
      // Rule 56: `refTarget` names a data type's id; a type may target itself.
      if (has(field, "refTarget")) refers(field.refTarget, [...p, "refTarget"], "dataTypes", `${what}: refTarget`);
      // Rule 57: `snapshotOf` names a data type's id.
      if (has(field, "snapshotOf")) refers(field.snapshotOf, [...p, "snapshotOf"], "dataTypes", `${what}: snapshotOf`);
      // Rule 99: `tombstoneValue`, when present, equals one of the field's `values`.
      if (has(field, "tombstoneValue") && !listOf(field.values).includes(field.tombstoneValue)) {
        bad([...p, "tombstoneValue"], `${what} has the tombstone value ${quote(field.tombstoneValue)}, which is not one of its values.`);
      }
      if (!nested && type === "object-list") checkFields(field.fields, [...p, "fields"], typeName, true);
    });
  };

  // -------------------------------------------------------------------------
  // The document
  // -------------------------------------------------------------------------

  // Rule 1: the document has `appspec`, `answers`, `requirements`, `components`, `views`.
  need(doc, [], ["appspec", "answers", "requirements", "components", "views"], "The document");
  // The shape: the document's lists are lists.
  shaped(doc, [], KINDS, "The document");
  // Rule 31: `appspec` is `"0"`.
  oneOf(doc, [], "appspec", [APPSPEC], "The document");
  // Rule 32: `archetype`, when present, is one of the three.
  oneOf(doc, [], "archetype", ["do-led", "know-led", "mixed"], "The document");
  // Rule 2: the document's `app`, when present, has `name`.
  if (has(doc, "app")) need(isObj(doc.app) ? doc.app : {}, ["app"], ["name"], "The app");
  // The placeholder segment, when present, is sixteen lowercase letters and digits, the first a letter.
  if (isObj(doc.app) && has(doc.app, "unpublishedSegment") && !(typeof doc.app.unpublishedSegment === "string" && /^[a-z][a-z0-9]{15}$/.test(doc.app.unpublishedSegment))) {
    bad(["app", "unpublishedSegment"], "The app’s placeholder name part must be sixteen lowercase letters and digits, the first a letter.");
  }

  // -------------------------------------------------------------------------
  // Answers
  // -------------------------------------------------------------------------

  each(doc.answers, ["answers"], (answer, p) => {
    // Rule 3: an entry of `answers` has `id` and `text`.
    need(answer, p, ["id", "text"], called("answer", answer, p));
  });

  // -------------------------------------------------------------------------
  // Requirements
  // -------------------------------------------------------------------------

  each(doc.requirements, ["requirements"], (requirement, p) => {
    const who = called("requirement", requirement, p);
    // Rule 4: an entry of `requirements` has `id`, `type`, `answerIds`, `description`.
    need(requirement, p, ["id", "type", "answerIds", "description"], who);
    shaped(requirement, p, ["answerIds", "dataTypeIds", "readIds"], who);
    // Rule 33: a requirement's `type` is one of the four.
    oneOf(requirement, p, "type", ["show", "do-ui", "do-data", "read"], who);
    // Rule 34: a requirement's `realization`, when present, is `"implicit"`.
    oneOf(requirement, p, "realization", ["implicit"], who);
    // Rule 54: a requirement's `answerIds` names entries of `answers`.
    listOf(requirement.answerIds).forEach((id, i) => refers(id, [...p, "answerIds", i], "answers", `${who}: answerIds`));
    // Rule 55: a requirement's `dataTypeIds` and `readIds` name data types and reads.
    listOf(requirement.dataTypeIds).forEach((id, i) => refers(id, [...p, "dataTypeIds", i], "dataTypes", `${who}: dataTypeIds`));
    listOf(requirement.readIds).forEach((id, i) => refers(id, [...p, "readIds", i], "reads", `${who}: readIds`));
    // Rule 81: `dataTypeIds` and `readIds` sit only on the data-bound types (`do-data`, `read`).
    if (requirement.type === "show" || requirement.type === "do-ui") {
      for (const key of ["dataTypeIds", "readIds"]) {
        if (has(requirement, key)) bad([...p, key], `${who} is of type "${requirement.type}" and carries ${key}, which only a "do-data" or "read" requirement may.`);
      }
    }
  });

  // -------------------------------------------------------------------------
  // Data types
  // -------------------------------------------------------------------------

  each(doc.dataTypes, ["dataTypes"], (type, p) => {
    const who = called("data type", type, p);
    const adopted = type.source === "existing-lexicon";
    // Rule 5: an entry of `dataTypes` has `id`, `name`, `source`, `fields`.
    need(type, p, ["id", "name", "source", "fields"], who);
    shaped(type, p, ["fields"], who);
    // Rule 35: a data type's `cardinality`, when present, is one of the two.
    oneOf(type, p, "cardinality", ["collection", "singleton"], who);
    // Rule 36: a data type's `source` is one of the two.
    oneOf(type, p, "source", ["new", "existing-lexicon"], who);
    // Rule 37: `mergeIdentity`, when present, is one of the two.
    oneOf(type, p, "mergeIdentity", ["per-record", "system-id"], who);
    // Rule 21: `lexicon`, with its `nsid`, is required when a data type's `source` is `existing-lexicon`.
    if (adopted) {
      if (!isObj(type.lexicon)) bad([...p, "lexicon"], `${who} is adopted from a published lexicon and does not say which.`);
      else need(type.lexicon, [...p, "lexicon"], ["nsid"], `${who}: its lexicon`);
    }
    // Rule 82: `mergeIdentity:"system-id"` not on a data type whose `source` is `existing-lexicon`.
    if (adopted && type.mergeIdentity === "system-id") {
      bad([...p, "mergeIdentity"], `${who} is adopted from a published lexicon, so it cannot be given an id of the app builder's own.`);
    }

    if (has(type, "origin")) {
      const origin = isObj(type.origin) ? type.origin : {};
      const op = [...p, "origin"];
      // Rule 7: a data type's `origin`, when present, has `kind`, and `source` with its `name`.
      need(origin, op, ["kind", "source"], `${who}: its origin`);
      if (has(origin, "source")) need(isObj(origin.source) ? origin.source : {}, [...op, "source"], ["name"], `${who}: its origin's source`);
      // Rule 38: the closed sets of a data type's `origin`.
      oneOf(origin, op, "kind", ["seeded", "generated", "community"], `${who}: its origin`);
      oneOf(origin, op, "provenance", ["per-record"], `${who}: its origin`);
      oneOf(origin, op, "refresh", ["once", "recurring"], `${who}: its origin`);
      oneOf(origin, op, "onConflict", ["keep-user-edit", "prefer-source", "ask-user"], `${who}: its origin`);
      // Rule 58: `derivesFrom` holds owned data types' ids.
      listOf(origin.derivesFrom).forEach((id, i) => {
        if (!refers(id, [...op, "derivesFrom", i], "dataTypes", `${who}: its origin's derivesFrom`)) return;
        if (typeOf(id)?.source === "existing-lexicon") {
          bad([...op, "derivesFrom", i], `${who} is made from ${quote(id)}, which is not a data type the app defines.`);
        }
      });
      // Rule 82: `origin.provenance` not on a data type whose `source` is `existing-lexicon`.
      if (adopted && has(origin, "provenance")) {
        bad([...op, "provenance"], `${who} is adopted from a published lexicon, so it cannot record where each record came from.`);
      }
    }

    checkFields(type.fields, [...p, "fields"], who.replace(/^The /, "the "), false);

    if (!Array.isArray(type.fields)) return;
    const origin = isObj(type.origin) ? type.origin : {};
    const fields = type.fields.map((f, i) => ({ field: isObj(f) ? f : {}, at: [...p, "fields", i] as Path }));

    // Rule 103: a field of `type` `"id"` is named `id`, `required: true`, only on a data type
    // with `mergeIdentity:"system-id"`; such a type has one.
    const idFields = fields.filter(({ field }) => field.type === "id");
    for (const { field, at } of idFields) {
      if (has(field, "name") && field.name !== "id") bad([...at, "name"], `${who} has an id field called ${quote(field.name)}; it must be called "id".`);
      if (has(field, "required") && field.required !== true) bad([...at, "required"], `${who} has an id field that is not required.`);
      if (type.mergeIdentity !== "system-id") bad(at, `${who} has an id field, which only a data type whose records share one id may have.`);
    }
    if (type.mergeIdentity === "system-id" && idFields.length !== 1) {
      bad(p, `${who} gives its records one shared id and ${idFields.length === 0 ? "has no id field" : "has more than one id field"}.`);
    }

    // Rule 113: a field of `type` `"created"` is named `createdAt`, `required: true`, only on a
    // data type the app defines; such a type has at most one. Not every such type has one:
    // types saved before it was added keep their fields (build-log entry 62).
    const createdFields = fields.filter(({ field }) => field.type === "created");
    for (const { field, at } of createdFields) {
      if (has(field, "name") && field.name !== "createdAt") bad([...at, "name"], `${who} has a created-time field called ${quote(field.name)}; it must be called "createdAt".`);
      if (has(field, "required") && field.required !== true) bad([...at, "required"], `${who} has a created-time field that is not required.`);
      if (type.source !== "new") bad(at, `${who} has a created-time field, which only a data type the app defines may have.`);
    }
    if (createdFields.length > 1) bad(p, `${who} has more than one created-time field.`);

    // Rule 104: a field of `type` `"provenance"` is named `importedFrom`, `required: false`,
    // only on a data type whose `origin` has `provenance:"per-record"`; such a type has one.
    const sourceFields = fields.filter(({ field }) => field.type === "provenance");
    for (const { field, at } of sourceFields) {
      if (has(field, "name") && field.name !== "importedFrom") bad([...at, "name"], `${who} has a source field called ${quote(field.name)}; it must be called "importedFrom".`);
      if (has(field, "required") && field.required !== false) bad([...at, "required"], `${who} has a source field that is required; it must not be.`);
      if (origin.provenance !== "per-record") bad(at, `${who} has a source field, which only a data type that records where each record came from may have.`);
    }
    if (origin.provenance === "per-record" && sourceFields.length !== 1) {
      bad(p, `${who} records where each record came from and ${sourceFields.length === 0 ? "has no source field" : "has more than one source field"}.`);
    }

    // Rule 105: the field `userEdited` has `type` `"yes-no"`, `required: false`, only on a
    // data type whose `origin` has `onConflict` set and whose `source` is `new`; such a type
    // has one.
    const flags = fields.filter(({ field }) => field.name === "userEdited");
    const keepsFlag = has(origin, "onConflict") && type.source === "new";
    for (const { field, at } of flags) {
      if (has(field, "type") && field.type !== "yes-no") bad([...at, "type"], `${who} has a field "userEdited" of type ${quote(field.type)}; it must be "yes-no".`);
      if (has(field, "required") && field.required !== false) bad([...at, "required"], `${who} has a field "userEdited" that is required; it must not be.`);
      if (!keepsFlag) bad(at, `${who} has a field "userEdited", which only a data type the app defines, with a rule for conflicting imports, may have.`);
    }
    if (keepsFlag && flags.length !== 1) {
      bad(p, `${who} has a rule for conflicting imports and ${flags.length === 0 ? 'has no "userEdited" field' : 'has more than one "userEdited" field'}.`);
    }
  });

  // -------------------------------------------------------------------------
  // Reads
  // -------------------------------------------------------------------------

  each(doc.reads, ["reads"], (read, p) => {
    const who = called("read", read, p);
    const derived = read.derived === true;
    const answeredBy = isObj(read.answeredBy) ? read.answeredBy : {};
    // Rule 8: an entry of `reads` has `id`.
    need(read, p, ["id"], who);

    if (has(read, "returns")) {
      const returns = isObj(read.returns) ? read.returns : {};
      const rp = [...p, "returns"];
      // Rule 9: a read's `returns`, when present, has `dataTypeId` and `list`, or `dataTypeIds` and `list`.
      need(returns, rp, ["list"], `${who}: what it returns`);
      if (!has(returns, "dataTypeId") && !has(returns, "dataTypeIds")) bad(rp, `${who} does not say which data type it returns.`);
      // Rule 59: `dataTypeId` names a data type.
      if (has(returns, "dataTypeId")) refers(returns.dataTypeId, [...rp, "dataTypeId"], "dataTypes", `${who}: what it returns`);
      if (has(returns, "dataTypeIds")) {
        const ids = listOf(returns.dataTypeIds);
        // Rule 59: `dataTypeIds` names two or more distinct data types.
        if (ids.length < 2) bad([...rp, "dataTypeIds"], `${who} returns several data types at once and names fewer than two.`);
        else if (new Set(ids).size !== ids.length) bad([...rp, "dataTypeIds"], `${who} names the same data type twice among those it returns.`);
        ids.forEach((id, i) => refers(id, [...rp, "dataTypeIds", i], "dataTypes", `${who}: what it returns`));
        // Rule 41: in the multi-type form of `returns`, `list` is `true`.
        if (has(returns, "list") && returns.list !== true) bad([...rp, "list"], `${who} returns several data types at once, so it must return a list.`);
      }
    }

    checkInputs(read, p, who.replace(/^The /, "the "));
    // Rule 77: a read's `inputs` have names unique on the node.
    checkInputNames(read, p, who);

    // Rule 83: a read carries no `input` key.
    if (has(read, "input")) bad([...p, "input"], `${who} carries the old "input" key; what it held belongs in "inputs".`);

    if (has(read, "rowFacet")) {
      const facet = isObj(read.rowFacet) ? read.rowFacet : {};
      const fp = [...p, "rowFacet"];
      // Rule 11: a read's `rowFacet`, when present, has `dataTypeId`, and at least one of `count` and `authors`.
      need(facet, fp, ["dataTypeId"], `${who}: its per-row extra`);
      if (!has(facet, "count") && !has(facet, "authors")) bad(fp, `${who} has a per-row extra that asks for neither a count nor the authors.`);
      // Rule 84: `rowFacet` never on a derived read.
      if (derived) bad(fp, `${who} is worked out from other data, so it cannot carry a per-row extra.`);
      // Rule 62: `dataTypeId` names a collection type with a reference or list-of-reference
      // field targeting every returned type.
      if (has(facet, "dataTypeId") && refers(facet.dataTypeId, [...fp, "dataTypeId"], "dataTypes", `${who}: its per-row extra`)) {
        const counted = typeOf(facet.dataTypeId);
        if (counted !== undefined) {
          if (counted.cardinality === "singleton") {
            bad([...fp, "dataTypeId"], `${who} counts records of a data type that holds a single record.`);
          } else if (!returnedIds(read).every((id) => fieldsOf(counted).some((f) => isReferenceField(f) && f.refTarget === id))) {
            bad([...fp, "dataTypeId"], `${who} counts records of a data type that has no link to what the read returns.`);
          }
        }
      }
    }

    if (has(read, "orderBy")) {
      const order = isObj(read.orderBy) ? read.orderBy : {};
      const op = [...p, "orderBy"];
      // Rule 12: a read's `orderBy`, when present, has `field` and `direction`.
      need(order, op, ["field", "direction"], `${who}: its order`);
      // Rule 43: `direction` is `"asc"` or `"desc"`.
      oneOf(order, op, "direction", ["asc", "desc"], `${who}: its order`);
      // Rule 84: `orderBy` never on a derived read.
      if (derived) bad(op, `${who} is worked out from other data, so it cannot carry an order.`);
      // Rule 63: `field` names a field every returned type carries. Accepted when it does
      // not, in a working document: a gone field (rule 61's note).
    }

    if (has(read, "from")) {
      // Rule 85: `from` never on a derived read.
      if (derived) bad([...p, "from"], `${who} is worked out from other data, so it cannot say whose records it draws from.`);
      // Rules 44 and 107.
      checkFrom(read.from, [...p, "from"], who);
      const set = isObj(read.from) ? read.from.set : undefined;
      if (isObj(set) && set.of === "input") {
        // Rule 64: `input` names a record-typed input of the read and `field` a field of that
        // record. Accepted when the field is not there, in a working document: a gone field.
        const records = recordInputs(read);
        const chosen = has(set, "input") ? records.find((i) => i.name === set.input) : records[0];
        if (has(set, "input") && chosen === undefined) {
          bad([...p, "from", "set", "input"], `${who} takes its people from the input ${quote(set.input)}, which is not an input of the read that holds a record.`);
        }
      }
    }

    // Rule 26: `answeredBy` is required for network and derived reads.
    if ((read.from === "network" || derived) && !has(read, "answeredBy")) {
      bad([...p, "answeredBy"], `${who} ${derived ? "is worked out from other data" : "draws from the whole network"} and does not say who answers it.`);
    }
    if (has(read, "answeredBy")) {
      const ap = [...p, "answeredBy"];
      // Rule 13: a read's `answeredBy`, when present, has `contract`.
      need(answeredBy, ap, ["contract"], `${who}: who answers it`);
      // Rule 45: `contract` is `"declared"` or `"external"`.
      oneOf(answeredBy, ap, "contract", ["declared", "external"], `${who}: who answers it`);
      // Rule 86: `answeredBy.contract:"external"` never on a derived read.
      if (derived && answeredBy.contract === "external") bad([...ap, "contract"], `${who} is worked out from other data, so someone else's service cannot answer it.`);
      // Rule 107: `servedBy`, when present, is a DID.
      if (has(answeredBy, "servedBy") && !isDid(answeredBy.servedBy)) bad([...ap, "servedBy"], `${who} is served by ${quote(answeredBy.servedBy)}, which is not a DID.`);
    }

    // Rule 46: a read's `derived`, when present, is `true`.
    if (has(read, "derived") && read.derived !== true) bad([...p, "derived"], `${who} has derived ${quote(read.derived)}; it must be true or left out.`);

    each(read.derivesFrom, [...p, "derivesFrom"], (entry, dp) => {
      // Rule 14: an entry of a read's `derivesFrom` has `dataTypeId` and `from`.
      need(entry, dp, ["dataTypeId", "from"], `${who}: a data type it is worked out from`);
      // Rules 44 and 107, for the entry's `from`.
      if (has(entry, "from")) checkFrom(entry.from, [...dp, "from"], `${who}: a data type it is worked out from`);
      // Rule 65: each entry's `dataTypeId` names a data type.
      if (has(entry, "dataTypeId")) refers(entry.dataTypeId, [...dp, "dataTypeId"], "dataTypes", `${who}: derivesFrom`);
    });

    if (has(read, "scope")) {
      const scope = isObj(read.scope) ? read.scope : {};
      const sp = [...p, "scope"];
      const within = isObj(scope.in) ? scope.in : {};
      const byField = isObj(scope.by) && typeof scope.by.field === "string" ? scope.by.field : undefined;
      // Rule 15: a read's `scope`, when present, has `by`, and `in` with its `dataTypeId`.
      need(scope, sp, ["by", "in"], `${who}: its scope`);
      if (has(scope, "in")) need(within, [...sp, "in"], ["dataTypeId"], `${who}: its scope`);
      // Rule 47: a scope's `by` is `"author"` or `{ "field": string }`.
      if (has(scope, "by") && scope.by !== "author" && byField === undefined) {
        bad([...sp, "by"], `${who} has a scope by ${quote(scope.by)}; it must be by "author" or by a field.`);
      }
      // Rule 87: `scope` only on a read with `from:"network"`.
      if (read.from !== "network") bad(sp, `${who} carries a scope, which only a read that draws from the whole network may.`);
      // Rule 66, first part: a `by` of the field form names a field of the returned type.
      // Accepted when it does not, in a working document: a gone field (rule 61's note).
      const missing = byField !== undefined && returnedTypes(read).some((t) => fieldOf(t, byField) === undefined);
      if (has(within, "dataTypeId") && refers(within.dataTypeId, [...sp, "in", "dataTypeId"], "dataTypes", `${who}: its scope`)) {
        const id = within.dataTypeId as string;
        const owner = typeOf(id);
        if (has(within, "field")) {
          // Rule 66: `in` names a data type and, in `in.field`, a field of it. Accepted when
          // it does not, in a working document: a gone field (rule 61's note).
        } else if (scope.by === "author") {
          // Rule 66: with `in.field` absent, `by:"author"` is refused.
          bad([...sp, "by"], `${who} has a scope by author that names no field to match the author against.`);
        } else if (byField !== undefined && !missing) {
          // Rule 66: with `in.field` absent, `by` names a `reference` field of the returned
          // type whose `refTarget` is `in.dataTypeId`.
          const fits = returnedTypes(read).every((t) => {
            const f = fieldOf(t, byField);
            return f !== undefined && f.type === "reference" && f.refTarget === id;
          });
          if (!fits) bad([...sp, "by"], `${who} has a scope by the field ${quote(byField)}, which is not a link to the data type the scope names.`);
        }
        // Rule 66, last part: `in` may not name a type the app never writes and some network read returns.
        const fromNetwork = listOf(doc.reads).some((r) => isObj(r) && r.from === "network" && returnedIds(r).includes(id));
        if (owner !== undefined && !written.has(id) && fromNetwork) {
          bad([...sp, "in", "dataTypeId"], `${who} has a scope in ${quote(id)}, which is other people's data and not the reader's own.`);
        }
      }
    }

    if (has(read, "inputFollows")) {
      const follows = isObj(read.inputFollows) ? read.inputFollows : {};
      const fp = [...p, "inputFollows"];
      const records = recordInputs(read);
      // Rule 16: a read's `inputFollows`, when present, has `field` and `transitive`.
      need(follows, fp, ["field", "transitive"], `${who}: its follow`);
      // Rule 47: `dedupeBy`, when present, is `"author"` or `{ "field": string }`.
      const dedupeField = isObj(follows.dedupeBy) && typeof follows.dedupeBy.field === "string" ? follows.dedupeBy.field : undefined;
      if (has(follows, "dedupeBy") && follows.dedupeBy !== "author" && dedupeField === undefined) {
        bad([...fp, "dedupeBy"], `${who} drops repeats by ${quote(follows.dedupeBy)}; it must be by "author" or by a field.`);
      }
      // Rule 88: `inputFollows` only on a read with `from:"network"`,
      // `answeredBy.contract:"declared"` and a record-typed input.
      if (read.from !== "network" || answeredBy.contract !== "declared" || records.length === 0) {
        bad(fp, `${who} follows links from its input, which only a read that draws from the whole network, is answered by the app's own service and takes a record may do.`);
      }
      // Rule 67: `input` names a record-typed input of the read.
      const chosen = has(follows, "input") ? records.find((i) => i.name === follows.input) : records[0];
      if (has(follows, "input") && chosen === undefined) {
        bad([...fp, "input"], `${who} follows links from the input ${quote(follows.input)}, which is not an input of the read that holds a record.`);
      }
      const start = chosen === undefined ? undefined : (chosen.type as Obj).dataTypeId;
      const record = typeOf(start);
      if (record !== undefined) {
        // A field the input's type does not have is a gone field, accepted in a working document.
        const back = (name: unknown): boolean => {
          const f = fieldOf(record, name);
          return f === undefined || (isReferenceField(f) && f.refTarget === start);
        };
        // Rule 67: `field` is a reference or list-of-reference field from the input's type back to the same type.
        if (has(follows, "field") && !back(follows.field)) {
          bad([...fp, "field"], `${who} follows the field ${quote(follows.field)}, which is not a link from the input's data type to itself.`);
        }
        // Rule 67: `reciprocal` is another such field, a different one.
        if (has(follows, "reciprocal") && (!back(follows.reciprocal) || follows.reciprocal === follows.field)) {
          bad([...fp, "reciprocal"], `${who} checks the link back through the field ${quote(follows.reciprocal)}, which must be a second link from the input's data type to itself.`);
        }
      }
      // Rule 67: a `dedupeBy` of the field form names a field every returned type carries.
      // Accepted when it does not, in a working document: a gone field (rule 61's note).
    }
  });

  // -------------------------------------------------------------------------
  // Methods
  // -------------------------------------------------------------------------

  each(doc.methods, ["methods"], (method, p) => {
    const who = called("method", method, p);
    // Rule 17: an entry of `methods` has `kind`, `id`, `name`, and `input` with its `dataTypeId`.
    need(method, p, ["kind", "id", "name", "input"], who);
    if (has(method, "input")) {
      const input = isObj(method.input) ? method.input : {};
      need(input, [...p, "input"], ["dataTypeId"], `${who}: its input`);
      // Rule 68: the `dataTypeId` of `input` names a data type.
      if (has(input, "dataTypeId")) refers(input.dataTypeId, [...p, "input", "dataTypeId"], "dataTypes", `${who}: its input`);
    }
    // Rule 48: `kind` is `"procedure"`.
    oneOf(method, p, "kind", ["procedure"], who);
    if (has(method, "output") && method.output !== "success") {
      // Rule 48: `output`, when present, is `"success"` or `{ "dataTypeId": string }`.
      if (!isObj(method.output) || typeof method.output.dataTypeId !== "string") {
        bad([...p, "output"], `${who} has output ${quote(method.output)}; it must be "success" or a data type.`);
      } else {
        // Rule 68: the `dataTypeId` of `output` names a data type.
        refers(method.output.dataTypeId, [...p, "output", "dataTypeId"], "dataTypes", `${who}: its output`);
      }
    }
  });

  // -------------------------------------------------------------------------
  // Components
  // -------------------------------------------------------------------------

  /** The names of the inputs a component declares, its own and its bound reads'; `whole` is false when a bound read is not in the document. */
  const declaredInputs = (component: Obj): { inputs: Obj[]; whole: boolean } => {
    const inputs = listOf(component.inputs).filter(isObj);
    let whole = true;
    const bindings = isObj(component.bindings) ? component.bindings : {};
    for (const id of strings(bindings.readIds)) {
      const read = byId.reads.get(id);
      if (read === undefined) whole = false;
      else inputs.push(...listOf(read.inputs).filter(isObj));
    }
    return { inputs, whole };
  };

  const slotted = new Map<string, Path>();
  const menus: Path[] = [];
  const pagers: Path[] = [];

  each(doc.components, ["components"], (component, p) => {
    const who = called("component", component, p);
    const bindings = isObj(component.bindings) ? component.bindings : {};
    const bp = [...p, "bindings"];
    const componentType = component.componentType;
    const bound = strings(bindings.requirementIds).map((id) => byId.requirements.get(id));
    const boundAll = bound.every((r) => r !== undefined);

    // Rule 18: an entry of `components` has `id`, `name`, `bindings`.
    need(component, p, ["id", "name", "bindings"], who);
    shaped(component, p, ["bindings"], who, "object");
    shaped(bindings, bp, ["requirementIds", "dataTypeIds", "readIds", "viewIds"], who);
    // Rule 50: `componentType`, when present, is one of the twelve.
    oneOf(component, p, "componentType", COMPONENT_TYPES, who);
    // Rule 52: a component's `origin`, when present, is one of the two.
    oneOf(component, p, "origin", ["inlay", "first-party"], who);
    // Rule 53: `acceptedAsTerminal`, when present, is `true`.
    if (has(component, "acceptedAsTerminal") && component.acceptedAsTerminal !== true) {
      bad([...p, "acceptedAsTerminal"], `${who} has acceptedAsTerminal ${quote(component.acceptedAsTerminal)}; it must be true or left out.`);
    }

    // Rule 89: a component carries at most one of `componentType`, `inlayComponentRef` and `contentNodes`.
    const realizations = ["componentType", "inlayComponentRef", "contentNodes"].filter((key) => has(component, key));
    if (realizations.length > 1) bad(p, `${who} carries ${realizations.join(" and ")}; a component is built in one way only.`);
    // Rule 28: `openDescription` is required with `componentType:"open"`.
    if (componentType === "open" && !has(component, "openDescription")) {
      bad([...p, "openDescription"], `${who} is of a kind the app builder does not have yet and carries no description of it.`);
    }
    // Rule 90: `openDescription` and `acceptedAsTerminal` only with `componentType:"open"`.
    for (const key of ["openDescription", "acceptedAsTerminal"]) {
      if (has(component, key) && componentType !== "open") bad([...p, key], `${who} carries ${key}, which only a component of type "open" may.`);
    }
    // Rule 101: a component's `origin`, when present, follows its realization.
    if (realizations.length === 1 && (component.origin === "inlay" || component.origin === "first-party")) {
      const expected = componentType === "open" ? undefined : has(component, "inlayComponentRef") ? "inlay" : "first-party";
      if (expected === undefined) bad([...p, "origin"], `${who} is of type "open", so it carries no origin.`);
      else if (component.origin !== expected) bad([...p, "origin"], `${who} has origin "${component.origin}"; built the way it is, its origin must be "${expected}".`);
    }

    // Rule 69: `bindings.requirementIds` names requirements.
    listOf(bindings.requirementIds).forEach((id, i) => refers(id, [...bp, "requirementIds", i], "requirements", `${who}: requirementIds`));
    // Rule 92: a `group` binds no requirement.
    if (componentType === "group" && listOf(bindings.requirementIds).length > 0) {
      bad([...bp, "requirementIds"], `${who} is a group, and a group answers no requirement of its own.`);
    }
    // Rule 70: `bindings.dataTypeIds` is a non-empty subset of the union of the component's
    // requirements' own `dataTypeIds`.
    if (has(bindings, "dataTypeIds")) {
      const ids = listOf(bindings.dataTypeIds);
      const allowed = new Set(bound.flatMap((r) => (r === undefined ? [] : strings(r.dataTypeIds))));
      if (ids.length === 0) bad([...bp, "dataTypeIds"], `${who} has an empty list of data types; leave the list out or name one.`);
      ids.forEach((id, i) => {
        if (typeof id !== "string") bad([...bp, "dataTypeIds", i], `${who}: dataTypeIds must hold the id of a data type.`);
        else if (!allowed.has(id) && exists(id) && (boundAll || !byId.dataTypes.has(id))) {
          bad([...bp, "dataTypeIds", i], `${who} is tied to ${quote(id)}, which is not a data type any of its requirements names.`);
        }
      });
    }
    // Rule 71: `bindings.readIds` names reads; `viewIds` names views.
    listOf(bindings.readIds).forEach((id, i) => refers(id, [...bp, "readIds", i], "reads", `${who}: readIds`));
    listOf(bindings.viewIds).forEach((id, i) => refers(id, [...bp, "viewIds", i], "views", `${who}: viewIds`));

    if (has(bindings, "nav")) {
      const nav = isObj(bindings.nav) ? bindings.nav : {};
      const np = [...bp, "nav"];
      const drawn = new Set(strings(bindings.viewIds));
      // Rule 19: a component's `nav`, when present, has `navControlType`.
      need(nav, np, ["navControlType"], `${who}: its navigation`);
      // Rule 49: `navControlType` is one of the three.
      oneOf(nav, np, "navControlType", ["menu", "forward-back", "direct"], `${who}: its navigation`);
      // Rule 27: within the chosen branch, the branch's fields are required.
      const branch = { menu: "items", "forward-back": "pageOrder", direct: "links" }[String(nav.navControlType)];
      if (branch !== undefined && !has(nav, branch)) bad([...np, branch], `${who} is a ${String(nav.navControlType)} navigation and has no ${branch}.`);
      // Rule 100: on a chrome nav component, `componentType` equals `bindings.nav.navControlType`.
      if (typeof componentType === "string" && typeof nav.navControlType === "string" && componentType !== nav.navControlType) {
        bad([...p, "componentType"], `${who} is of type "${componentType}" and its navigation is "${nav.navControlType}"; the two must be the same.`);
      }
      // Rule 80: the views named in `items`, `pageOrder` and `links` are drawn from the
      // component's `viewIds`. A view that is not in the document is accepted.
      const page = (id: unknown, at: Path): void => {
        if (typeof id === "string" && !drawn.has(id) && exists(id)) {
          bad(at, `${who} leads to ${quote(id)}, which is not one of the views the component connects.`);
        }
      };
      each(nav.items, [...np, "items"], (item, ip) => {
        // Rule 19: each entry of `items` has its `viewId`.
        need(item, ip, ["viewId"], `${who}: a menu item`);
        page(item.viewId, [...ip, "viewId"]);
      });
      listOf(nav.pageOrder).forEach((id, i) => page(id, [...np, "pageOrder", i]));
      each(nav.links, [...np, "links"], (link, lp) => {
        // Rule 19: each entry of `links` has its `fromViewId` and `toViewId`.
        need(link, lp, ["fromViewId", "toViewId"], `${who}: a link`);
        page(link.fromViewId, [...lp, "fromViewId"]);
        page(link.toViewId, [...lp, "toViewId"]);
      });
      // Rule 72: a `nav`'s `landingViewId` and `menuVisibleOn` name views.
      if (has(nav, "landingViewId")) refers(nav.landingViewId, [...np, "landingViewId"], "views", `${who}: landingViewId`);
      listOf(nav.menuVisibleOn).forEach((id, i) => refers(id, [...np, "menuVisibleOn", i], "views", `${who}: menuVisibleOn`));
      // Rule 106 is checked once every component has been read.
      if (nav.navControlType === "menu") menus.push(p);
      if (nav.navControlType === "forward-back") pagers.push(p);
    }

    const multiTypeRead = strings(bindings.readIds).some((id) => {
      const returns = byId.reads.get(id)?.returns;
      return isObj(returns) && has(returns, "dataTypeIds");
    });
    if (has(bindings, "union")) {
      const union = isObj(bindings.union) ? bindings.union : {};
      const up = [...bp, "union"];
      // Rule 19: a `union`, when present, has `memberTypeIds` and `renderBy`.
      need(union, up, ["memberTypeIds", "renderBy"], `${who}: its merged list`);
      // Rule 93: a component that binds a read with the multi-type form of `returns` carries no `union`.
      if (multiTypeRead) bad(up, `${who} shows a read that already returns several data types, so it cannot merge data types itself.`);
      // Rule 73: `memberTypeIds` holds data types' ids.
      listOf(union.memberTypeIds).forEach((id, i) => refers(id, [...up, "memberTypeIds", i], "dataTypes", `${who}: memberTypeIds`));
      // Rule 73: `renderBy` names a compatibly-typed field present on every one of them.
      // A member that does not have it is accepted, in a working document: a gone field
      // (rule 61's note); the types of the members that have it must still agree.
      if (has(union, "renderBy")) {
        const members = strings(union.memberTypeIds)
          .map((id) => byId.dataTypes.get(id))
          .filter((t): t is Obj => t !== undefined);
        const shared = members.map((t) => fieldOf(t, union.renderBy)).filter((f) => f !== undefined);
        if (new Set(shared.map((f) => f.type)).size > 1) {
          bad([...up, "renderBy"], `${who} merges its data types by the field ${quote(union.renderBy)}, which is not of the same type on each.`);
        }
      }
    }

    if (has(bindings, "slots")) {
      const slots = isObj(bindings.slots) ? bindings.slots : {};
      const inlayDefinition = typeof component.inlayComponentRef === "string" ? known.inlayDefinitions?.get(component.inlayComponentRef) : undefined;
      for (const [slot, raw] of Object.entries(slots)) {
        if (raw === undefined) continue;
        const sp = [...bp, "slots", slot];
        // Rule 74: the keys are the slot names the definition declares; for a `group`, the
        // one `children` slot; for an Inlay component, the slots of its definition as handed
        // in at T12, when the session has it.
        if (componentType === "group" && slot !== "children") bad(sp, `${who} is a group, and a group has one slot, "children"; it has no slot ${quote(slot)}.`);
        if (inlayDefinition !== undefined && !inlayDefinition.slots.some((s) => s.name === slot)) {
          const names = inlayDefinition.slots.map((s) => quote(s.name));
          bad(sp, `${who} fills a slot ${quote(slot)} that its Inlay component does not have; ${names.length === 0 ? "it has no slots" : `its slots are ${names.join(", ")}`}.`);
        }
        // Rule 30: each value in a component's `slots` is exactly one of
        // `{ "componentIds": [string] }` and `{ "value": string|number|boolean }`.
        const fill = isObj(raw) ? raw : {};
        const hasIds = has(fill, "componentIds");
        const hasValue = has(fill, "value");
        if (hasIds === hasValue) {
          bad(sp, `${who} fills its slot ${quote(slot)} with ${hasIds ? "both components and a value" : "neither components nor a value"}; it must be one of the two.`);
        } else if (hasValue && !["string", "number", "boolean"].includes(typeof fill.value)) {
          bad([...sp, "value"], `${who} fills its slot ${quote(slot)} with a value that is not text, a number or yes or no.`);
        } else if (hasIds && !Array.isArray(fill.componentIds)) {
          bad([...sp, "componentIds"], `${who} fills its slot ${quote(slot)} with something that is not a list of components.`);
        }
        // Rule 74: `componentIds` holds ids from `components[]`.
        listOf(fill.componentIds).forEach((id, i) => {
          if (refers(id, [...sp, "componentIds", i], "components", `${who}: its slot ${quote(slot)}`) && !slotted.has(id as string)) {
            slotted.set(id as string, [...sp, "componentIds", i]);
          }
        });
      }
    }

    each(component.contentNodes, [...p, "contentNodes"], (node, np) => {
      const type = node.type;
      // Rule 19: an entry of `contentNodes` has `type`.
      need(node, np, ["type"], `${who}: a piece of its content`);
      // Rule 51: `type` is one of the seven; `mediaKind` is `"video"` or `"audio"`.
      oneOf(node, np, "type", NODE_TYPES, `${who}: a piece of its content`);
      oneOf(node, np, "mediaKind", ["video", "audio"], `${who}: a piece of its content`);
      if (typeof type !== "string" || !NODE_TYPES.includes(type)) return;
      const isText = TEXT_NODES.includes(type);
      // Rule 29: within its kind each field is required: `text` on the five text kinds,
      // `src` on `image` and `external-media`, `mediaKind` on `external-media`.
      need(node, np, isText ? ["text"] : type === "image" ? ["src"] : ["src", "mediaKind"], `${who}: its ${type}`);
      // Rule 94: `text` on every kind but `image` and `external-media`; `mediaKind` and
      // `title` on `external-media` only.
      if (!isText && has(node, "text")) bad([...np, "text"], `${who}: its ${type} carries text, which only a piece of writing may.`);
      for (const key of ["mediaKind", "title"]) {
        if (type !== "external-media" && has(node, key)) bad([...np, key], `${who}: its ${type} carries ${key}, which only outside media may.`);
      }
    });

    // Rule 91: a component's `inputs` sit not on a component realized by `contentNodes`.
    if (has(component, "inputs") && has(component, "contentNodes")) {
      bad([...p, "inputs"], `${who} is made of written content, so it takes no inputs.`);
    }
    checkInputs(component, p, who.replace(/^The /, "the "));
    // Rule 78: a component's `inputs` pass the same checks as a read's, and a name may not
    // collide with an input of a read the component binds.
    const readInputNames = new Set<string>();
    for (const id of strings(bindings.readIds)) {
      for (const input of listOf(byId.reads.get(id)?.inputs)) if (isObj(input) && typeof input.name === "string") readInputNames.add(input.name);
    }
    checkInputNames(component, p, who, readInputNames);

    if (has(component, "parameterizes")) {
      const edge = component.parameterizes;
      const pp = [...p, "parameterizes"];
      let target: Obj | undefined;
      if (typeof edge === "string") {
        // Rule 75: the bare string names a view or a read component.
        if (!byId.views.has(edge) && !byId.components.has(edge) && exists(edge)) {
          bad(pp, `${who} feeds ${quote(edge)}, which is neither a view nor a component.`);
        }
        target = byId.components.get(edge);
      } else if (isObj(edge)) {
        // Rule 75: in the object form, `target` names the component.
        if (refers(edge.target, [...pp, "target"], "components", `${who}: what it feeds`)) target = byId.components.get(edge.target as string);
        if (target !== undefined) {
          const { inputs, whole } = declaredInputs(target);
          const filled = inputs.find((i) => i.name === edge.input);
          if (inputs.length === 0 && whole) {
            // Rule 95: the object form is refused where the target declares no input.
            bad(pp, `${who} fills an input of ${quote(edge.target)}, which takes no inputs.`);
          } else if (filled === undefined && whole) {
            // Rule 75: `input` names an input the target declares, its own or a bound read's.
            bad([...pp, "input"], `${who} fills the input ${quote(edge.input)} of ${quote(edge.target)}, which has no input of that name.`);
          } else if (filled !== undefined) {
            // Rule 102: the source of a `parameterizes` edge that has typed inputs of its
            // own holds one of the same type as the input it fills.
            const own = listOf(component.inputs).filter(isObj);
            if (own.length > 0 && !own.some((i) => same(i.type, filled.type))) {
              bad([...p, "inputs"], `${who} fills the input ${quote(edge.input)} of ${quote(edge.target)} and has no input of its own of the same type.`);
            }
          }
        }
      } else {
        bad(pp, `${who} has a parameterizes that is neither an id nor a target with an input.`);
      }
      // Rule 96: a `parameterizes` edge to a component: its source binds a `do-ui`
      // requirement and no `do-data` one. An edge to a view carries no such condition.
      if (target !== undefined) {
        if (bound.some((r) => r?.type === "do-data")) {
          bad(pp, `${who} saves data, so it cannot also feed another component.`);
        } else if (boundAll && !bound.some((r) => r?.type === "do-ui")) {
          bad(pp, `${who} feeds another component and answers no requirement for something a person does on screen.`);
        }
      }
    }

    // A checklist's setting: the `componentConfig` of a component whose `componentType` is
    // `"checklist"`, when present.
    if (componentType === "checklist" && has(component, "componentConfig")) {
      const config = isObj(component.componentConfig) ? component.componentConfig : {};
      const cp = [...p, "componentConfig"];
      // Rule 108: it holds `labelField` and `checkedField`.
      need(config, cp, ["labelField", "checkedField"], `${who}: its checklist setting`);
      const types = strings(bindings.dataTypeIds)
        .map((id) => byId.dataTypes.get(id))
        .filter((t): t is Obj => t !== undefined);
      if (types.length > 0) {
        // Rule 109: `labelField` names a `text` field of a data type the component binds.
        // Rules 109 and 110 accept a field no bound type has, in a working document: a gone
        // field (rule 61's note).
        const gone = (name: unknown): boolean => types.every((t) => fieldOf(t, name) === undefined);
        const labeled = types.filter((t) => fieldOf(t, config.labelField)?.type === "text");
        if (has(config, "labelField") && labeled.length === 0 && !gone(config.labelField)) {
          bad([...cp, "labelField"], `${who} shows the field ${quote(config.labelField)} as each row's text, which is not a text field of its data type.`);
        }
        if (has(config, "checkedField")) {
          // Rule 110: `checkedField` names a `yes-no` field or an `enum` field of the same data type.
          const checked = (labeled.length > 0 ? labeled : types)
            .map((t) => fieldOf(t, config.checkedField))
            .find((f) => f !== undefined && (f.type === "yes-no" || f.type === "enum"));
          if (checked === undefined) {
            if (!gone(config.checkedField)) bad([...cp, "checkedField"], `${who} ticks the field ${quote(config.checkedField)}, which is not a yes-or-no field or a list of choices of its data type.`);
          } else if (checked.type === "yes-no") {
            // Rule 111: with a `yes-no` field, neither `checkedValue` nor `uncheckedValue` is present.
            for (const key of ["checkedValue", "uncheckedValue"]) {
              if (has(config, key)) bad([...cp, key], `${who} ticks a yes-or-no field, so its setting carries no ${key}.`);
            }
          } else {
            // Rule 111: with an `enum` field, `checkedValue` and `uncheckedValue` are both
            // present: two different values of the field, neither its `tombstoneValue`.
            for (const key of ["checkedValue", "uncheckedValue"]) {
              if (!has(config, key)) bad([...cp, key], `${who} ticks a list of choices, so its setting needs a ${key}.`);
              else if (!listOf(checked.values).includes(config[key])) bad([...cp, key], `${who} has ${key} ${quote(config[key])}, which is not a value of the field it ticks.`);
              else if (has(checked, "tombstoneValue") && config[key] === checked.tombstoneValue) bad([...cp, key], `${who} has ${key} ${quote(config[key])}, which is the value that marks a record as removed.`);
            }
            if (has(config, "checkedValue") && config.checkedValue === config.uncheckedValue) {
              bad([...cp, "uncheckedValue"], `${who} uses the same value for ticked and not ticked.`);
            }
          }
        }
      }
    }

    // A picture's setting: the `componentConfig` of a component whose `componentType` is
    // `"image"` or `"gallery"`, when present.
    if ((componentType === "image" || componentType === "gallery") && has(component, "componentConfig")) {
      const config = isObj(component.componentConfig) ? component.componentConfig : {};
      const cp = [...p, "componentConfig"];
      // Rule 114: it holds `imageField`.
      need(config, cp, ["imageField"], `${who}: its picture setting`);
      const types = strings(bindings.dataTypeIds)
        .map((id) => byId.dataTypes.get(id))
        .filter((t): t is Obj => t !== undefined);
      if (types.length > 0) {
        // Rules 115 and 116 accept a field no bound type has, in a working document: a gone
        // field (rule 61's note).
        const gone = (name: unknown): boolean => types.every((t) => fieldOf(t, name) === undefined);
        // Rule 115: `imageField` names a `blob` field of a data type the component binds that
        // can hold a picture.
        const pictured = types.filter((t) => holdsPicture(fieldOf(t, config.imageField)));
        if (has(config, "imageField") && pictured.length === 0 && !gone(config.imageField)) {
          bad([...cp, "imageField"], `${who} shows the field ${quote(config.imageField)} as its picture, which is not a file field of its data type that can hold a picture.`);
        }
        // Rule 116: `captionField`, when present, names a `text` field of the same data type.
        const captioned = (pictured.length > 0 ? pictured : types).some((t) => fieldOf(t, config.captionField)?.type === "text");
        if (has(config, "captionField") && !captioned && !gone(config.captionField)) {
          bad([...cp, "captionField"], `${who} shows the field ${quote(config.captionField)} under its picture, which is not a text field of its data type.`);
        }
      }
    }

    // A calendar's setting: the `componentConfig` of a component whose `componentType` is
    // `"calendar"`, when present.
    if (componentType === "calendar" && has(component, "componentConfig")) {
      const config = isObj(component.componentConfig) ? component.componentConfig : {};
      const cp = [...p, "componentConfig"];
      // Rule 117: it holds `dateField`.
      need(config, cp, ["dateField"], `${who}: its calendar setting`);
      const types = strings(bindings.dataTypeIds)
        .map((id) => byId.dataTypes.get(id))
        .filter((t): t is Obj => t !== undefined);
      if (types.length > 0) {
        // Rules 118 and 119 accept a field no bound type has, in a working document: a gone
        // field (rule 61's note).
        const gone = (name: unknown): boolean => types.every((t) => fieldOf(t, name) === undefined);
        // Rule 118: `dateField` names a `date` or `created` field of a data type the component binds.
        const dated = types.filter((t) => isDate(fieldOf(t, config.dateField)?.type));
        if (has(config, "dateField") && dated.length === 0 && !gone(config.dateField)) {
          bad([...cp, "dateField"], `${who} puts records on the calendar by the field ${quote(config.dateField)}, which is not a date field of its data type.`);
        }
        // Rule 119: `labelField`, when present, names a `text` field of the same data type.
        const labeled = (dated.length > 0 ? dated : types).some((t) => fieldOf(t, config.labelField)?.type === "text");
        if (has(config, "labelField") && !labeled && !gone(config.labelField)) {
          bad([...cp, "labelField"], `${who} shows the field ${quote(config.labelField)} as each entry, which is not a text field of its data type.`);
        }
      }
    }
  });

  // Rule 70, second half: a fanned-out requirement's groups partition its type set. Where
  // several components each take some of one requirement's data types, no type is taken twice.
  each(doc.requirements, ["requirements"], (requirement) => {
    if (typeof requirement.id !== "string") return;
    const own = new Set(strings(requirement.dataTypeIds));
    const taken = new Set<string>();
    each(doc.components, ["components"], (component, p) => {
      const bindings = isObj(component.bindings) ? component.bindings : {};
      if (!strings(bindings.requirementIds).includes(requirement.id as string)) return;
      const narrowed = strings(bindings.dataTypeIds).filter((id) => own.has(id));
      if (narrowed.length === own.size) return;
      narrowed.forEach((id) => {
        if (taken.has(id)) {
          bad([...p, "bindings", "dataTypeIds"], `${called("component", component, p)} takes ${quote(id)} for a requirement that another component already takes it for.`);
        }
        taken.add(id);
      });
    });
  });

  // Rule 106: at most one component's `nav` has `navControlType:"menu"`, and at most one has
  // `navControlType:"forward-back"`.
  for (const p of menus.slice(1)) bad(p, "The app has more than one menu; it may have one.");
  for (const p of pagers.slice(1)) bad(p, "The app has more than one set of back and next buttons; it may have one.");

  // -------------------------------------------------------------------------
  // Views
  // -------------------------------------------------------------------------

  each(doc.views, ["views"], (view, p) => {
    const who = called("view", view, p);
    // Rule 20: an entry of `views` has `id`, `name`, `componentIds`.
    need(view, p, ["id", "name", "componentIds"], who);
    shaped(view, p, ["componentIds"], who);
    listOf(view.componentIds).forEach((id, i) => {
      // Rule 76: a view's `componentIds` names components.
      if (!refers(id, [...p, "componentIds", i], "components", `${who}: componentIds`)) return;
      // Rule 97: a component named in a slot's `componentIds` is in no view's `componentIds`.
      if (slotted.has(id as string)) bad([...p, "componentIds", i], `${who} holds ${quote(id)}, which already sits inside another component.`);
    });
    checkInputs(view, p, who.replace(/^The /, "the "));
    // Rule 79: a view's `inputs` pass the same checks as a read's.
    checkInputNames(view, p, who);
    if (has(view, "layout")) checkLayout(view, p, who);
  });

  /**
   * A view's `layout` (`notes/build-log.md` entry 1, in appspec-design; not yet a
   * numbered rule of `schema/v0.md`): its three trees, each holding exactly the view's
   * `componentIds`, each once.
   */
  function checkLayout(view: Obj, p: Path, who: string): void {
    const lp = [...p, "layout"];
    if (!isObj(view.layout)) {
      bad(lp, `${who}: layout must hold the three layouts, desktop, tablet and mobile.`);
      return;
    }
    const layout = view.layout;
    const wanted = strings(view.componentIds);
    for (const mode of ["desktop", "tablet", "mobile"] as const) {
      // Rule L1: the layout has all three trees.
      if (!has(layout, mode)) {
        bad([...lp, mode], `${who} has no ${mode} layout.`);
        continue;
      }
      const seen = new Map<string, Path>();
      const rows = (value: unknown, at: Path): void => {
        if (!Array.isArray(value)) {
          bad(at, `${who}: its ${mode} layout must be a list of rows.`);
          return;
        }
        value.forEach((row, r) => {
          if (!Array.isArray(row)) {
            bad([...at, r], `${who}: each row of its ${mode} layout must be a list of columns.`);
            return;
          }
          row.forEach((col, c) => {
            const cp = [...at, r, c];
            if (!isObj(col)) {
              bad(cp, `${who}: each column of its ${mode} layout must be an object.`);
              return;
            }
            // Rule L2: a column holds one component, more rows, or nothing; its width is a positive number.
            if (has(col, "width") && !(typeof col.width === "number" && col.width > 0)) {
              bad([...cp, "width"], `${who}: a column's width in its ${mode} layout must be a number above 0.`);
            }
            if (has(col, "componentId") && has(col, "rows")) {
              bad(cp, `${who}: a column of its ${mode} layout holds both a component and rows; it may hold one.`);
            }
            if (has(col, "componentId")) {
              const id = col.componentId;
              // Rule L3: each tree holds exactly the view's components, each once.
              if (typeof id !== "string" || !wanted.includes(id)) {
                bad([...cp, "componentId"], `${who}: its ${mode} layout holds ${quote(id)}, which is not one of the view's components.`);
              } else if (seen.has(id)) {
                bad([...cp, "componentId"], `${who}: its ${mode} layout holds ${quote(id)} more than once.`);
              } else {
                seen.set(id, [...cp, "componentId"]);
              }
            }
            if (has(col, "rows")) rows(col.rows, [...cp, "rows"]);
          });
        });
      };
      if (!Array.isArray(layout[mode])) {
        bad([...lp, mode], `${who}: its ${mode} layout must be a list of rows.`);
        continue;
      }
      rows(layout[mode], [...lp, mode]);
      for (const id of wanted) {
        if (!seen.has(id)) bad([...lp, mode], `${who}: its ${mode} layout leaves out ${quote(id)}, one of the view's components.`);
      }
    }
  }

  // -------------------------------------------------------------------------
  // The name rule (`schema/v0.md` § Validity, "The name rule")
  // -------------------------------------------------------------------------

  const NO_LETTERS = "A name needs at least one letter or digit.";

  /** Within one kind: a name that folds to nothing is refused, and so is one that folds to an earlier name. */
  const checkNames = (items: { name: unknown; at: Path }[], inUse: (name: string) => string): void => {
    const seen: string[] = [];
    for (const { name, at } of items) {
      if (typeof name !== "string") continue;
      if (foldName(name) === "") bad(at, NO_LETTERS);
      else if (seen.some((earlier) => sameName(earlier, name))) bad(at, inUse(name));
      seen.push(name);
    }
  };
  const namesOf = (value: unknown, path: Path, named: (item: Obj) => boolean = () => true): { name: unknown; at: Path }[] =>
    listOf(value)
      .map((item, i) => ({ item: isObj(item) ? item : {}, at: [...path, i, "name"] as Path }))
      .filter(({ item }) => named(item))
      .map(({ item, at }) => ({ name: item.name, at }));

  // The app name: a kind of its own, compared with nothing.
  if (isObj(doc.app)) checkNames([{ name: doc.app.name, at: ["app", "name"] }], () => NO_LETTERS);
  // Data types, new and adopted together.
  checkNames(namesOf(doc.dataTypes, ["dataTypes"]), (name) => `Another data type is already called ${quote(name)}. Choose a different name.`);
  // Adopting the same published lexicon twice is refused (`schema/v0.md` § Validity, "The name
  // rule"; ruled 2026-11-26). The record sits at the second of the two and names the first.
  const adoptedAs = new Map<string, unknown>();
  each(doc.dataTypes, ["dataTypes"], (type, p) => {
    if (type.source !== "existing-lexicon" || !isObj(type.lexicon)) return;
    const nsid = type.lexicon.nsid;
    if (typeof nsid !== "string") return;
    if (adoptedAs.has(nsid)) bad([...p, "lexicon", "nsid"], `This app already uses that data type, as ${quote(adoptedAs.get(nsid))}.`);
    else adoptedAs.set(nsid, type.name);
  });
  // Fields within one data type.
  each(doc.dataTypes, ["dataTypes"], (type, p) => {
    checkNames(namesOf(type.fields, [...p, "fields"]), (name) => `This data type already has a field called ${quote(name)}.`);
  });
  // Views.
  checkNames(namesOf(doc.views, ["views"]), (name) => `Another view is already called ${quote(name)}. Choose a different name.`);
  // Components.
  checkNames(namesOf(doc.components, ["components"]), (name) => `Another component is already called ${quote(name)}. Choose a different name.`);
  // Reads that carry a name.
  checkNames(
    namesOf(doc.reads, ["reads"], (read) => has(read, "name")),
    (name) => `Another read is already called ${quote(name)}. Choose a different name.`,
  );

  return out;
}
