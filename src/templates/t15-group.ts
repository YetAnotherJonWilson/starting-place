import { checkAnswer } from "../engine/answer-checks";
import { entriesAt, idMaker, newId, takenIdProblems } from "../engine/ids";
import { sameName } from "../engine/names";
import type { Card, CardAnswer, ChoiceOption, ChoiceSection, RunContext, RunStep } from "./cards";
import { assertDoUiPiece } from "./inputs";
import { boundRequirementIds, findType, labelsOnly, refusal, type Template, type WorkingAppSpec } from "./support";

export interface T15Group {
  /** The new component's id; without one the engine makes it (`schema/v0.md` § Validity, *Ids*). */
  componentId?: string;
  name: string;
  requirementIds: string[];
  /**
   * Optional narrowing of the formation copy rule (DQ-64, decisions.md 2026-08-20): the
   * component binds this SUBSET of its requirements' own type edges instead of their
   * union. Validator-bounded: subset-only (never a type no grouped requirement carries),
   * non-empty. A fan-out (#8's five per-kind forms over one requirement) is several
   * groups naming the same requirement, their subsets partitioning its type set.
   */
  dataTypeIds?: string[];
}

/** DQ-53: a requirement landing on an already-formed component instead of a new one. */
export interface T15Join {
  componentId: string;
  requirementIds: string[];
}

export interface T15Answer {
  groups: T15Group[];
  /**
   * The join arm (DQ-53, decisions.md 2026-08-03): each entry merges its requirements into
   * an existing component's bindings and CLEARS that component's realization, so T12
   * re-fires for the enlarged component. Placement stands (T20 covers only unplaced).
   */
  joins?: T15Join[];
  /**
   * The wire arm (DQ-62, decisions.md 2026-08-17): a late-arriving half of an input/read
   * pair forms its own component (a normal `groups` entry) AND wires the pair — this field
   * pins the INPUT end (the new component when the input arrived late; a named existing
   * component when the read did). The engine routes the queued T11 species-B question at
   * it; T11's answer picks the read and writes `parameterizes` there. The counterpart
   * component is untouched — no realization churn, unlike the join.
   */
  wire?: { inputComponentId: string };
}

// ---------------------------------------------------------------------------
// The run (`notes/experiment-log.md` entries 3 and 4, in appspec-design)
// ---------------------------------------------------------------------------

/**
 * A component's name, made from its requirement's words: the words with their first letter
 * raised ("add an item to my list" becomes "Add an item to my list"). When another
 * component, or one named earlier in the same answer, already has that name under the
 * name rule, " 2", " 3" and so on is added until it is free.
 */
export function componentNameFrom(doc: WorkingAppSpec, words: string, alsoTaken: readonly string[] = []): string {
  const trimmed = words.trim();
  const base = trimmed === "" ? "Component" : trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
  const taken = [...doc.components.map((c) => c.name), ...alsoTaken];
  let name = base;
  for (let n = 2; taken.some((t) => sameName(t, name)); n++) name = `${base} ${n}`;
  return name;
}

/**
 * The other half of an input-and-read pair (wizard-flow T15, "The interesting case"): for a
 * `do-ui` requirement, a `read` requirement from one of the same answers; for a `read`, a
 * `do-ui` one; neither yet in a component. Undefined in the common case.
 */
function pairOf(doc: WorkingAppSpec, requirementId: string): { input: string; read: string } | undefined {
  const req = doc.requirements.find((r) => r.id === requirementId);
  if (req === undefined || (req.type !== "do-ui" && req.type !== "read")) return undefined;
  const bound = boundRequirementIds(doc);
  const want = req.type === "do-ui" ? "read" : "do-ui";
  const other = doc.requirements.find(
    (r) =>
      r.id !== req.id &&
      r.type === want &&
      !bound.has(r.id) &&
      r.realization !== "implicit" &&
      r.answerIds.some((a) => req.answerIds.includes(a)),
  );
  if (other === undefined) return undefined;
  return req.type === "do-ui" ? { input: req.id, read: other.id } : { input: other.id, read: req.id };
}

const words = (doc: WorkingAppSpec, id: string): string => doc.requirements.find((r) => r.id === id)?.description ?? "";

function t15PairCard(doc: WorkingAppSpec, pair: { input: string; read: string }): Card {
  const option = (label: string, secondLine: string, shape: string): ChoiceOption => ({ label, secondLine, value: shape });
  return {
    step: "one-or-two",
    title: "Forming components",
    counter: "One or two",
    prompt: `Is “${words(doc, pair.input)}” part of “${words(doc, pair.read)}”, or a piece of its own?`,
    // The consumer-cardinality criterion's guidance, as ratified (wizard-flow T15, 2026-08-14).
    explanation:
      "If this input exists only to drive this one display, they usually work best as a single piece. If it might drive other things, stands on its own, or you’d reuse it elsewhere, keep them separate — separate pieces can use the framework’s ready-made displays and can be rewired later.",
    controls: [
      {
        kind: "choice",
        key: "shape",
        sections: [
          {
            options: [
              option("One component", "the control is part of what it drives", "one"),
              option("Two linked components", "each its own piece; a later question connects them", "two"),
            ],
          },
        ],
      },
    ],
    button: "Next",
    place: { beside: "components" },
  };
}

/** A component already formed, as the late-arrival card offers it. */
interface Formed {
  id: string;
  name: string;
}

/**
 * Where a late requirement could go besides a component of its own (wizard-flow T15, *Join*
 * and *Wire*; DQ-53, DQ-62). Recognized from the document's shape alone, never inferred:
 *
 * - The other half of an input-and-read pair, already a component: for a `read`, a
 *   component binding only `do-ui` requirements and wired to nothing; for a `do-ui`, a
 *   component binding a `read`. Each is offered to join, and the pair to wire.
 * - For a `do-data` requirement (a change to saved records, such as ticking an item off),
 *   a component showing a read of a type it writes, formed from an earlier answer: the
 *   lifecycle join DQ-53 was ruled for.
 *
 * Empty in the common case, where T15 stays silent.
 */
function lateOptions(doc: WorkingAppSpec, requirementId: string): { joins: Formed[]; wireTo: Formed[] } {
  const req = doc.requirements.find((r) => r.id === requirementId);
  if (req === undefined) return { joins: [], wireTo: [] };
  const kindOf = (rid: string) => doc.requirements.find((r) => r.id === rid)?.type;
  const answerAt = (aid: string) => doc.answers.findIndex((a) => a.id === aid);
  const reqAt = (rid: string) => Math.max(...(doc.requirements.find((r) => r.id === rid)?.answerIds ?? []).map(answerAt));
  const first = Math.min(...req.answerIds.map(answerAt));
  const formed = doc.components.filter((c) => (c.bindings.requirementIds ?? []).length > 0);
  const counterparts = formed.filter((c) => {
    const kinds = (c.bindings.requirementIds ?? []).map(kindOf);
    if (req.type === "read") return kinds.every((k) => k === "do-ui") && c.parameterizes === undefined;
    if (req.type === "do-ui") return kinds.includes("read");
    return false;
  });
  const lifecycle =
    req.type === "do-data"
      ? formed.filter(
          (c) =>
            (c.bindings.requirementIds ?? []).some((rid) => kindOf(rid) === "read") &&
            (c.bindings.dataTypeIds ?? []).some((id) => (req.dataTypeIds ?? []).includes(id)) &&
            (c.bindings.requirementIds ?? []).every((rid) => reqAt(rid) < first),
        )
      : [];
  const named = (c: { id: string; name: string }): Formed => ({ id: c.id, name: c.name });
  return { joins: [...counterparts, ...lifecycle].map(named), wireTo: counterparts.map(named) };
}

function t15LateCard(doc: WorkingAppSpec, requirementId: string, late: { joins: Formed[]; wireTo: Formed[] }): Card {
  const req = doc.requirements.find((r) => r.id === requirementId)!;
  const sections: ChoiceSection[] = [
    { options: [{ label: "A component of its own", secondLine: "a new piece, named from its words", value: { place: "own" } }] },
  ];
  if (late.wireTo.length > 0) {
    sections.push({
      header: "Or keep it separate and connect it",
      options:
        req.type === "do-ui"
          ? [{ label: "Its own component, changing another", secondLine: "a later question asks which component it changes", value: { place: "wire" } }]
          : late.wireTo.map((c) => ({
              label: `Its own component, set by “${c.name}”`,
              secondLine: "both stay ready-made pieces, connected",
              value: { place: "wire", inputComponentId: c.id },
            })),
    });
  }
  sections.push({
    header: "Or make it part of a component you have",
    options: late.joins.map((c) => ({ label: `Part of “${c.name}”`, secondLine: "you choose its look again", value: { place: "join", componentId: c.id } })),
  });
  const joining = "Joining a component you already have makes it do more, so you choose how it looks again.";
  return {
    step: "where-it-goes",
    title: "Forming components",
    counter: "Where it goes",
    prompt: `Where does “${words(doc, requirementId)}” belong?`,
    // The fork guidance (DQ-62 point 3), where the wire is on offer.
    explanation:
      late.wireTo.length > 0
        ? `${joining} Joining an input to what it drives makes one combined piece with no ready-made look; you would describe it yourself. Keeping the two separate and connecting them keeps both ready-made.`
        : joining,
    controls: [{ kind: "choice", key: "where", sections }],
    button: "Next",
    place: { beside: "components" },
  };
}

/** The late-arrival card's pick turned into T15's answer. */
function lateAnswer({ doc, session }: RunContext, requirementId: string, where: Record<string, unknown>): T15Answer {
  const name = componentNameFrom(doc, words(doc, requirementId));
  if (where.place === "join") return { groups: [], joins: [{ componentId: String(where.componentId), requirementIds: [requirementId] }] };
  if (where.place === "wire") {
    // The input end: the named existing control, or the new component when the control is the late half.
    if (typeof where.inputComponentId === "string") {
      return { groups: [{ name, requirementIds: [requirementId] }], wire: { inputComponentId: where.inputComponentId } };
    }
    const componentId = newId({ doc, session }, "component");
    return { groups: [{ componentId, name, requirementIds: [requirementId] }], wire: { inputComponentId: componentId } };
  }
  return { groups: [{ name, requirementIds: [requirementId] }] };
}

/**
 * Whether the late-arrival card will ask about this requirement once the earlier ones are
 * formed (`lateOptions`' lifecycle join): a change to saved records with a read of one of
 * its types from an earlier answer. That card keeps the question, so the shared one leaves
 * the requirement out.
 */
function lateChange(doc: WorkingAppSpec, req: WorkingAppSpec["requirements"][number]): boolean {
  if (req.type !== "do-data") return false;
  const answerAt = (aid: string) => doc.answers.findIndex((a) => a.id === aid);
  const first = Math.min(...req.answerIds.map(answerAt));
  return doc.requirements.some(
    (r) =>
      r.type === "read" &&
      r.realization !== "implicit" &&
      (r.dataTypeIds ?? []).some((id) => (req.dataTypeIds ?? []).includes(id)) &&
      r.answerIds.length > 0 &&
      Math.max(...r.answerIds.map(answerAt)) < first,
  );
}

/**
 * The requirements that may share one component with this one (the user's ruling,
 * experiment-log entry 28 in appspec-design): it and every other requirement not yet in a
 * component that uses one of its data types, in the document's order. A data type a
 * component already binds is left out, so the question is asked once, at the first of them:
 * after "one each" forms the first alone, the rest are formed silently. Requirements the
 * input-and-read card or the late-arrival card asks about keep those cards and are left
 * out. Undefined when fewer than two remain.
 */
function sharingOf(doc: WorkingAppSpec, requirementId: string): { ids: string[]; typeIds: string[] } | undefined {
  const req = doc.requirements.find((r) => r.id === requirementId);
  if (req === undefined || lateChange(doc, req)) return undefined;
  const taken = new Set(doc.components.flatMap((c) => c.bindings.dataTypeIds ?? []));
  const free = (req.dataTypeIds ?? []).filter((id) => !taken.has(id));
  if (free.length === 0) return undefined;
  const bound = boundRequirementIds(doc);
  const ids = doc.requirements
    .filter(
      (r) =>
        (r.id === req.id ||
          (!bound.has(r.id) &&
            r.realization !== "implicit" &&
            pairOf(doc, r.id) === undefined &&
            !lateChange(doc, r))) &&
        (r.dataTypeIds ?? []).some((id) => free.includes(id)),
    )
    .map((r) => r.id);
  if (ids.length < 2) return undefined;
  const typeIds = free.filter((id) => ids.filter((rid) => doc.requirements.find((r) => r.id === rid)?.dataTypeIds?.includes(id)).length > 1);
  return { ids, typeIds };
}

const NUMBER_WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const count = (n: number): string => NUMBER_WORDS[n] ?? String(n);

/** The items, joined with commas and a last “and”. */
function andList(items: string[]): string {
  return items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]!}`;
}

function t15ShareCard(doc: WorkingAppSpec, sharing: { ids: string[]; typeIds: string[] }): Card {
  const n = sharing.ids.length;
  const types = andList(sharing.typeIds.map((id) => findType(doc, id)?.name ?? id));
  return {
    step: "share",
    title: "Forming components",
    counter: `One or ${count(n)}`,
    prompt: `Should ${andList(sharing.ids.map((id) => `“${words(doc, id)}”`))} share one component?`,
    explanation: `${n === 2 ? "Both" : `All ${count(n)}`} use ${types}, so they can be one piece or ${count(n)}.`,
    controls: [
      {
        kind: "choice",
        key: "share",
        sections: [
          {
            options: [
              { label: "One each", secondLine: "each gets its own piece; they can sit on the same page", value: "each" },
              {
                label: n === 2 ? "One component for both" : `One component for all ${count(n)}`,
                secondLine: "they show as one piece, and you choose its look once",
                value: "one",
              },
            ],
          },
        ],
      },
    ],
    button: "Next",
    place: { beside: "components" },
  };
}

/**
 * The shared component's name: a read's words when one of them is a read (as the
 * input-and-read card names its one component), otherwise the name of the data type they
 * share.
 */
function sharedName(doc: WorkingAppSpec, sharing: { ids: string[]; typeIds: string[] }): string {
  const read = sharing.ids.find((id) => doc.requirements.find((r) => r.id === id)?.type === "read");
  if (read !== undefined) return componentNameFrom(doc, words(doc, read));
  return componentNameFrom(doc, findType(doc, sharing.typeIds[0] ?? "")?.name ?? words(doc, sharing.ids[0]!));
}

/**
 * T15's run. In the common case it shows no card and answers one component per
 * requirement, named from the requirement's words. For a person's input and the read it
 * feeds, one card asks one component or two. For a requirement arriving after the
 * component it could join or connect to, one card asks where it goes (`lateOptions`). When
 * other requirements use the same data type, one card asks whether they share one
 * component or get one each (`sharingOf`); one each, the default, forms this one alone.
 */
function t15Run(ctx: RunContext, sofar: readonly CardAnswer[]): RunStep<T15Answer> {
  const { doc, target } = ctx;
  const requirementId = target ?? "";
  const pair = pairOf(doc, requirementId);
  if (pair === undefined) {
    const late = lateOptions(doc, requirementId);
    if (late.joins.length > 0) {
      const where = sofar[0]?.where;
      if (where === undefined || typeof where !== "object" || where === null) return { card: t15LateCard(doc, requirementId, late) };
      return { done: lateAnswer(ctx, requirementId, where as Record<string, unknown>) };
    }
    const sharing = sharingOf(doc, requirementId);
    if (sharing !== undefined) {
      const share = sofar[0]?.share;
      if (share === undefined) return { card: t15ShareCard(doc, sharing) };
      if (share === "one") return { done: { groups: [{ name: sharedName(doc, sharing), requirementIds: sharing.ids }] } };
    }
    return { done: { groups: [{ name: componentNameFrom(doc, words(doc, requirementId)), requirementIds: [requirementId] }] } };
  }
  const shape = sofar[0]?.shape;
  if (shape === undefined) return { card: t15PairCard(doc, pair) };
  const readName = componentNameFrom(doc, words(doc, pair.read));
  if (shape === "one") return { done: { groups: [{ name: readName, requirementIds: [pair.read, pair.input] }] } };
  return {
    done: {
      groups: [
        { name: readName, requirementIds: [pair.read] },
        { name: componentNameFrom(doc, words(doc, pair.input), [readName]), requirementIds: [pair.input] },
      ],
    },
  };
}

/**
 * T15 — Group requirements into components.
 *
 * Forms component nodes from requirements (previously an unwritten one-per-requirement
 * default — what gave #5 two components without asking). Default: one component per
 * requirement, silently. The interesting case — a `do-ui` input feeding a `read` — surfaces
 * the one-vs-two choice on the CONSUMER-CARDINALITY criterion: a single-consumer input with
 * no purpose of its own folds into its consumer as one integrated component (binding both
 * requirements); several consumers / independent purpose / wanted reuse ⇒ two components,
 * and T11 (species B) draws the `parameterizes` edge.
 *
 * Copies the grouped requirements' own dataType/method edges (T6/T8/T16 write
 * `requirements[].dataTypeIds`/`readIds` — finding 9 resolved) onto the formed
 * component's `bindings`, the realized landing spot. A group may NARROW the copy (DQ-64,
 * decisions.md 2026-08-20): an optional per-group `dataTypeIds` subsets the product —
 * subset-only, non-empty — and a requirement may appear in several groups whose subsets
 * partition its type set (the fan-out: one intent, several per-type components). When a
 * multi-type requirement reaches formation the choice is one component over all of them
 * (the default — the plain copy) or one per kind.
 */
export const t15: Template<T15Answer> = {
  id: "T15",
  title: "Group requirements into components",
  grounding: "grounded — decisions.md 2026-06-07; composite clause DQ-49 (2026-07-04); join arm DQ-53 (2026-08-03); wire arm DQ-62 (2026-08-17); subset groups / fan-out DQ-64 (2026-08-20)",
  trigger: (doc) => {
    const bound = boundRequirementIds(doc);
    return doc.requirements
      .filter((r) => !bound.has(r.id) && r.realization !== "implicit")
      .map((r) => ({ target: r.id }));
  },
  prompt:
    "Is <this input> part of <the thing it drives>, or its own reusable piece used elsewhere?",
  // The consumer-cardinality criterion said to the builder (decisions.md 2026-08-14).
  guidance:
    "If this input exists only to drive this one display, they usually work best as a single piece. If it might drive other things, stands on its own, or you'd reuse it elsewhere, keep them separate — separate pieces can use the framework's ready-made displays and can be rewired later. Folding this into the existing piece makes one combined piece the framework has no ready-made display for — you'd describe it yourself; keeping it separate and wiring it keeps both halves ready-made and records the connection.",
  responseMode: "closed-choice",
  run: t15Run,
  options: {
    kind: "static",
    choices: labelsOnly([
      "one integrated component",
      "two linked components",
      "attach it to an existing component",
      "keep it separate, and wire it",
    ]),
  },
  // The four offered choices are not values of the answer, which says the same thing by its
  // shape; nothing of them is checked. A narrowing's types and a wire's input end, `mutate` checks.
  checks: (doc, session, answer) => [
    ...checkAnswer(answer, (a) => {
      const requirementIds = doc.requirements.map((r) => r.id);
      a.each("groups", (g) => {
        g.id("componentId", true);
        g.name("name");
        g.allExisting("requirementIds", requirementIds, "requirement");
        g.texts("dataTypeIds", true);
      });
      a.each(
        "joins",
        (j) => {
          j.existing("componentId", doc.components.map((c) => c.id), "component");
          j.allExisting("requirementIds", requirementIds, "requirement");
        },
        true,
      );
      a.namedValues("wire", true)?.id("inputComponentId");
    }),
    ...entriesAt(answer, "groups").flatMap((_, i) => takenIdProblems({ doc, session }, answer, ["groups", i, "componentId"])),
  ],
  mutate: (doc, session, a) => {
    // Pass 1 — validate (DQ-64) before any node lands, so a rejected answer mutates
    // nothing. Each group's effective type binding is the copy, or its narrowing:
    // subset-only, non-empty (the validator's bound: remove, never add).
    const effective = new Map<T15Group, string[]>();
    const reqsOf = (requirementIds: string[]) =>
      requirementIds
        .map((rid) => doc.requirements.find((r) => r.id === rid))
        .filter((r) => r !== undefined);
    for (const [index, g] of a.groups.entries()) {
      const copied = [...new Set(reqsOf(g.requirementIds).flatMap((r) => r.dataTypeIds ?? []))];
      let dataTypeIds = copied;
      if (g.dataTypeIds !== undefined) {
        if (g.dataTypeIds.length === 0) {
          throw refusal(["groups", index, "dataTypeIds"], `T15 group ${g.componentId ?? g.name}: a dataTypeIds narrowing must be non-empty (DQ-64)`);
        }
        const outside = g.dataTypeIds.filter((id) => !copied.includes(id));
        if (outside.length > 0) {
          throw refusal(
            ["groups", index, "dataTypeIds"],
            `T15 group ${g.componentId ?? g.name}: dataTypeIds [${outside.join(", ")}] are not carried by its requirements — the narrowing is subset-only (DQ-64)`,
          );
        }
        dataTypeIds = g.dataTypeIds;
      }
      effective.set(g, dataTypeIds);
    }
    // The partition bound: a requirement fanned out across several groups must have its
    // type set covered with no overlap (nothing silently unrealized — the DQ-47 honesty;
    // an overlapping fan-out waits for a forcing example).
    const groupsByReq = new Map<string, T15Group[]>();
    for (const g of a.groups) {
      for (const rid of g.requirementIds) {
        groupsByReq.set(rid, [...(groupsByReq.get(rid) ?? []), g]);
      }
    }
    for (const [rid, groups] of groupsByReq) {
      if (groups.length < 2) continue;
      const reqTypes = doc.requirements.find((r) => r.id === rid)?.dataTypeIds ?? [];
      const seen = new Set<string>();
      for (const g of groups) {
        for (const id of effective.get(g) ?? []) {
          if (seen.has(id)) {
            throw refusal([], `T15 fan-out over ${rid}: type ${id} appears in more than one group's subset — subsets must not overlap (DQ-64)`);
          }
          seen.add(id);
        }
      }
      const uncovered = reqTypes.filter((id) => !seen.has(id));
      if (uncovered.length > 0) {
        throw refusal(
          [],
          `T15 fan-out over ${rid}: types [${uncovered.join(", ")}] are in no group's subset — the subsets must cover the requirement's type set (DQ-64)`,
        );
      }
    }
    // The wire arm's input end must be a do-ui piece (DQ-62; DQ-70's fix, 2026-09-04): a
    // form that stores something never drives a read live — checked before anything lands.
    if (a.wire !== undefined) {
      const formed = a.groups.find((g) => g.componentId === a.wire!.inputComponentId);
      const existing = doc.components.find((c) => c.id === a.wire!.inputComponentId);
      const reqIds = formed?.requirementIds ?? existing?.bindings.requirementIds;
      if (reqIds === undefined) throw refusal(["wire", "inputComponentId"], `T15 wire: no component ${a.wire.inputComponentId} — name a group in this answer or an existing component`);
      assertDoUiPiece(doc, a.wire.inputComponentId, reqIds, "T15 wire (the live source)", ["wire", "inputComponentId"]);
    }
    // Pass 2 — form the components, each under its supplied id or one the engine makes.
    const make = idMaker({ doc, session }, a.groups.map((g) => g.componentId));
    for (const g of a.groups) {
      const dataTypeIds = effective.get(g) ?? [];
      const readIds = [...new Set(reqsOf(g.requirementIds).flatMap((r) => r.readIds ?? []))];
      doc.components.push({
        id: make("component", g.componentId),
        name: g.name,
        bindings: {
          requirementIds: g.requirementIds,
          ...(dataTypeIds.length > 0 ? { dataTypeIds } : {}),
          ...(readIds.length > 0 ? { readIds } : {}),
        },
      });
    }
    // The join arm (DQ-53): merge into the existing component's bindings (the formation
    // copy rule), then clear its chosen realization — every T12-authored slot — so T12's
    // standing trigger re-fires for the enlarged component.
    for (const j of a.joins ?? []) {
      const c = doc.components.find((comp) => comp.id === j.componentId);
      if (!c) continue;
      const reqs = j.requirementIds
        .map((rid) => doc.requirements.find((r) => r.id === rid))
        .filter((r) => r !== undefined);
      const boundIds = (c.bindings.requirementIds ??= []);
      for (const rid of j.requirementIds) {
        if (!boundIds.includes(rid)) boundIds.push(rid);
      }
      const dataTypeIds = [
        ...new Set([...(c.bindings.dataTypeIds ?? []), ...reqs.flatMap((r) => r.dataTypeIds ?? [])]),
      ];
      const readIds = [
        ...new Set([...(c.bindings.readIds ?? []), ...reqs.flatMap((r) => r.readIds ?? [])]),
      ];
      if (dataTypeIds.length > 0) c.bindings.dataTypeIds = dataTypeIds;
      if (readIds.length > 0) c.bindings.readIds = readIds;
      delete c.componentType;
      delete c.openDescription;
      delete c.acceptedAsTerminal;
      delete c.componentConfig;
      delete c.contentNodes;
      delete c.inlayComponentRef;
      delete c.origin;
      delete c.bindings.union;
      delete c.bindings.slots;
    }
  },
  reopens: (_doc, _session, a) =>
    (a.joins ?? []).map((j) => ({ templateId: "T12" as const, target: j.componentId })),
  queues: (doc, _session, a) => {
    const queued: ("T12" | "T11")[] = ["T12"];
    // Two linked components: a group binding only do-ui requirement(s) alongside a separate
    // read group means the parameter edge is T11's to draw (species B). The engine routes
    // the queued item AT THE INPUT component — the do-ui group's — since T11's trigger
    // computes species-A (list) targets only and its mutate writes on its target (DQ-58(b)).
    const typeOf = (rid: string) => doc.requirements.find((r) => r.id === rid)?.type;
    const hasSeparateInput = a.groups.some((g) => g.requirementIds.every((rid) => typeOf(rid) === "do-ui"));
    const hasReadGroup = a.groups.some((g) => g.requirementIds.some((rid) => typeOf(rid) === "read"));
    // The wire arm (DQ-62) queues species B too — the late half of an input/read pair
    // formed as its own component, the answer pinning the input end for the route.
    if ((hasSeparateInput && hasReadGroup) || a.wire !== undefined) queued.push("T11");
    return queued;
  },
  mayQueue: ["T12", "T11"],
  notes: [
    "A composite binds ONLY its own requirement (DQ-49): slot children keep their own bindings and are never merged in — containment is T12's bindings.slots, not requirement grouping. Every requirement keeps exactly one realizing component (DQ-46/DQ-47 honesty).",
    "Join (DQ-53): whether the existing realization can absorb the new job is the USER'S judgment at the re-ask — the full T12 menu is open, `open` as the honest bottom. Placement stands: T20's trigger covers only unplaced components, so a joined component keeps its view spot.",
    "Revisable: joining a later requirement is ratified (DQ-53); splitting/un-joining stays an unspecified evolution event (OQ-flow-4 — stubbed in v1).",
    "Wire (DQ-62): a late-arriving half of an input/read pair may form its own component and wire the pair — the answer's wire.inputComponentId pins the input end, the routed species-B question picks the read. Offered only when the counterpart is already formed; a DECLINED wire is not re-offered (OQ-flow-4 repair, like un-joining). The input end must be a do-ui piece (DQ-70, 2026-09-04): a form that stores something is refused here by name — a setting a display should start from is the read input's startsFrom, not a wire. The connection choice keeps its do-ui recognition rule and is not where a setting is attached.",
    "Subset groups / fan-out (DQ-64): a group's optional dataTypeIds narrows the copy rule — subset-only, non-empty; a requirement in several groups must have its type set partitioned by their subsets (cover all, no overlap). Fan-out is this composition — the T6 attach loop plus subset groups — not a first-class construct.",
  ],
};
