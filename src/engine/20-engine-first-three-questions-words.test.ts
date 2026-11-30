/**
 * Task 20's finish line. The first three questions the engine presents (T0, T1, T2) carry
 * their finished words: the ones `notes/wizard-flow.md` in appspec-design gives under
 * `### T0`, `### T1` and `### T2`, copied here character for character.
 *
 * The task leaves the worker to choose how the new words are carried on the presented
 * question, so these tests name no new key. They read the presented question three ways:
 *
 * - `prompt` must be the flow's question, exactly (the flow defines the prompt as "the
 *   question text shown to the user");
 * - every other word must be one whole string somewhere on the presented question;
 * - a choice's label and second line must also sit on the choice whose value holds it
 *   (`sitsBesideChoice`).
 *
 * Only the conditions that stay true of the tree are tested here. The conditions about the
 * task branch's own changes, and the count of replay tests, are the reviewer's.
 */

import { describe, expect, it } from "vitest";
import { catalogById } from "../templates";
import { Engine, type AskedQuestion } from "./engine";

// ---------------------------------------------------------------------------
// The flow's words (notes/wizard-flow.md, 2026-11-26)
// ---------------------------------------------------------------------------

const T0_WORDS = {
  title: "Before your first app",
  question: "Is keeping and showing data in people’s repos the heart of this app, or a smaller part of it?",
  explanation:
    "This wizard builds the part of an app that keeps data in AT Protocol repos and lets people see and act on it. The closer that is to the heart of your app, the more it builds for you; the rest is yours to write. Your answer here is only for you; nothing is recorded.",
  choices: [
    { value: "core", label: "The heart of it" },
    { value: "one-of-several-parts", label: "One of several parts" },
    { value: "a-small-feature", label: "A small feature on the side" },
    { value: "no-data", label: "It keeps no data" },
  ],
};

const T1_WORDS = {
  title: "Name and kind",
  question: "What is the app called, and what kind of app is it?",
  explanation:
    "The name is yours to change later. The kind sets how the wizard asks its questions: about things people do, things they look up, or both. Neither can be skipped.",
  partLabels: ["Name", "One line about it (optional)", "Kind"],
  button: "Open the workspace",
  choices: [
    { value: "do-led", label: "Mainly something people do", secondLine: "add, tick off, post, book" },
    { value: "know-led", label: "Mainly something people learn or look up", secondLine: "read, browse, find" },
    { value: "mixed", label: "Both matter" },
  ] as { value: string; label: string; secondLine?: string }[],
};

type Kind = "do-led" | "know-led" | "mixed";
const KINDS: Kind[] = ["do-led", "know-led", "mixed"];

interface T2Words {
  title: string;
  explanation: string;
  question: Record<Kind, string>;
}

const T2_FIRST: T2Words = {
  title: "The first thing",
  explanation:
    "Write it in your own words; a sentence is enough. Give one thing for now. The wizard asks for the next when it has finished with this one.",
  question: {
    "do-led": "What is one thing a person should be able to do in this app?",
    "know-led": "What is one thing a person should be able to learn or look up in this app?",
    mixed: "What is one thing a person should be able to do, or to learn or look up, in this app?",
  },
};

const T2_NEW_LINE: T2Words = {
  title: "Another thing",
  explanation: "Write it in your own words; a sentence is enough.",
  question: {
    "do-led": "What is another thing a person should be able to do in this app?",
    "know-led": "What is another thing a person should be able to learn or look up in this app?",
    mixed: "What is another thing a person should be able to do, or to learn or look up, in this app?",
  },
};

const T2_REOFFER: T2Words = {
  title: "Anything else",
  explanation:
    'Write it in your own words; a sentence is enough. If there is nothing more, choose "That\'s everything". You can add more later.',
  question: {
    "do-led": "Is there anything else a person should be able to do in this app?",
    "know-led": "Is there anything else a person should be able to learn or look up in this app?",
    mixed: "Is there anything else a person should be able to do, or to learn or look up, in this app?",
  },
};

const EXIT_LABEL = "That's everything";

// ---------------------------------------------------------------------------
// Reaching each question through the real engine
// ---------------------------------------------------------------------------

function ask(engine: Engine, templateId: string): AskedQuestion {
  const q = engine.nextQuestion();
  expect(q, `expected ${templateId} but the engine is quiescent`).toBeDefined();
  expect(q!.templateId).toBe(templateId);
  return q!;
}

function firstQuestion(): AskedQuestion {
  return ask(Engine.start(), "T0");
}

function secondQuestion(): AskedQuestion {
  const engine = Engine.start();
  ask(engine, "T0");
  engine.answer({ fit: "core" });
  return ask(engine, "T1");
}

/** The third question's three askings, in one session of an app of the given kind. */
function thirdQuestion(kind: Kind): { first: AskedQuestion; reoffer: AskedQuestion; newLine: AskedQuestion } {
  const engine = Engine.start();
  ask(engine, "T0");
  engine.answer({ fit: "core" });
  ask(engine, "T1");
  engine.answer({ archetype: kind, name: "Groceries" });
  const first = ask(engine, "T2");
  engine.answer({ id: "a1", text: "keep a list of what to buy" });
  ask(engine, "T3");
  engine.answer({ answerZero: true });
  // The chain has drained: the engine asks again on its own.
  const reoffer = ask(engine, "T2");
  engine.answer({ done: true });
  expect(engine.nextQuestion(), "the exit should leave nothing to ask").toBeUndefined();
  // Nothing is pending: the person starts a new line of thought.
  engine.newLineOfThought();
  const newLine = ask(engine, "T2");
  return { first, reoffer, newLine };
}

// ---------------------------------------------------------------------------
// Reading a presented question without naming its new keys
// ---------------------------------------------------------------------------

type Path = (string | number)[];
interface Node {
  path: Path;
  value: unknown;
}

/** Every value on the presented question, at every depth, with the keys that lead to it. */
function nodes(value: unknown, path: Path = []): Node[] {
  const out: Node[] = [{ path, value }];
  if (Array.isArray(value)) value.forEach((v, i) => out.push(...nodes(v, [...path, i])));
  else if (typeof value === "object" && value !== null)
    for (const [k, v] of Object.entries(value)) out.push(...nodes(v, [...path, k]));
  return out;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The question as plain data, as a saved session or the command-line driver would hold it. */
function plain(q: AskedQuestion): Record<string, unknown> {
  return JSON.parse(JSON.stringify(q)) as Record<string, unknown>;
}

/** Every whole string on the presented question. */
function strings(q: AskedQuestion): string[] {
  return nodes(plain(q))
    .map((n) => n.value)
    .filter((v): v is string => typeof v === "string");
}

function expectWords(q: AskedQuestion, what: string, words: string): void {
  expect(strings(q), `${q.templateId}: ${what}`).toContain(words);
}

/** `words` is the holder itself, or one of the holder's own values. */
function holds(holder: unknown, words: string): boolean {
  if (holder === words) return true;
  if (Array.isArray(holder)) return holder.includes(words);
  return isRecord(holder) && Object.values(holder).includes(words);
}

/** The contents of the presented choices' values, as plain data: `{ fit: "core" }` gives "core". */
function valueContents(q: AskedQuestion): unknown[] {
  const choices = (plain(q).choices ?? []) as { value?: Record<string, unknown> }[];
  return choices.flatMap((c) => Object.values(c.value ?? {}));
}

/**
 * True when `words` sits on the presented choice whose `value` holds `value`, as its label
 * or second line, in the one list `choices`.
 */
function sitsBesideChoice(q: AskedQuestion, value: string, words: string): boolean {
  const choices = (plain(q).choices ?? []) as { value?: Record<string, unknown>; label?: unknown; secondLine?: unknown }[];
  const choice = choices.find((c) => isRecord(c.value) && Object.values(c.value).includes(value));
  return choice !== undefined && holds({ label: choice.label, secondLine: choice.secondLine }, words);
}

function expectThirdQuestion(q: AskedQuestion, words: T2Words, kind: Kind): void {
  expect(q.prompt, `the question for ${kind}`).toBe(words.question[kind]);
  expectWords(q, "title", words.title);
  expectWords(q, "explanation", words.explanation);
}

// ---------------------------------------------------------------------------
// The conditions
// ---------------------------------------------------------------------------

describe("task 20: the first three questions in their finished words", () => {
  it("the first question presents the flow's title, question, explanation and four choice labels, and its choices are the four values", () => {
    const q = firstQuestion();
    expect(q.choices?.map((c) => c.value)).toEqual([
      { fit: "core" },
      { fit: "one-of-several-parts" },
      { fit: "a-small-feature" },
      { fit: "no-data" },
    ]);
    expect(q.prompt).toBe(T0_WORDS.question);
    expectWords(q, "title", T0_WORDS.title);
    expectWords(q, "explanation", T0_WORDS.explanation);
    for (const { value, label } of T0_WORDS.choices) {
      expectWords(q, `label of ${value}`, label);
      expect(sitsBesideChoice(q, value, label), `"${label}" sits beside ${value}`).toBe(true);
    }
  });

  it("the second question presents the flow's title, question, explanation, part labels, three choice labels with their second lines, and the button label", () => {
    const q = secondQuestion();
    expect(q.choices?.map((c) => c.value)).toEqual([{ archetype: "do-led" }, { archetype: "know-led" }, { archetype: "mixed" }]);
    expect(q.prompt).toBe(T1_WORDS.question);
    expectWords(q, "title", T1_WORDS.title);
    expectWords(q, "explanation", T1_WORDS.explanation);
    for (const label of T1_WORDS.partLabels) expectWords(q, "part label", label);
    expectWords(q, "button label", T1_WORDS.button);
    for (const { value, label, secondLine } of T1_WORDS.choices) {
      expectWords(q, `label of ${value}`, label);
      expect(sitsBesideChoice(q, value, label), `"${label}" sits beside ${value}`).toBe(true);
      if (secondLine === undefined) continue;
      expectWords(q, `second line of ${value}`, secondLine);
      expect(sitsBesideChoice(q, value, secondLine), `"${secondLine}" sits beside ${value}`).toBe(true);
    }
  });

  it.each(KINDS)("the third question, on its first asking in a %s app, presents the flow's title, explanation and question for that kind", (kind) => {
    expectThirdQuestion(thirdQuestion(kind).first, T2_FIRST, kind);
  });

  it.each(KINDS)("the third question, asked in a %s app because the person started a new line of thought, presents the flow's title, explanation and question for that", (kind) => {
    expectThirdQuestion(thirdQuestion(kind).newLine, T2_NEW_LINE, kind);
  });

  it.each(KINDS)("the third question, as a re-offer in a %s app, presents the flow's title, explanation and question for a re-offer, and the exit's label", (kind) => {
    const q = thirdQuestion(kind).reoffer;
    expectThirdQuestion(q, T2_REOFFER, kind);
    expectWords(q, "the exit's label", EXIT_LABEL);
  });

  it("a question of a template that sets none of the new slots presents exactly as before", () => {
    // What a template could set, and a presented question was built from, before this task.
    const oldTemplateKeys = new Set([
      "id", "title", "grounding", "trigger", "queuedOnly", "prompt", "guidance", "responseMode",
      "options", "proposal", "mutate", "queues", "reopens", "mayQueue", "notes",
    ]);
    const oldOptionKeys = new Set(["kind", "describe", "choices", "groups"]);

    const engine = Engine.start();
    const answers: unknown[] = [
      { fit: "core" },
      { archetype: "do-led", name: "Groceries" },
      { id: "a1", text: "switch between light and dark" },
      { substrate: "non-data", actor: "user" }, // T3
      { mode: "keep-as-one", requirements: [{ id: "r1" }] }, // T3.5
      { description: "switch between light and dark" }, // T4
    ];
    for (const answer of answers) {
      const q = engine.nextQuestion();
      expect(q).toBeDefined();
      const template = catalogById.get(q!.templateId)!;
      const setsNone =
        Object.keys(template).every((k) => oldTemplateKeys.has(k)) &&
        Object.keys(template.options ?? {}).every((k) => oldOptionKeys.has(k)) &&
        typeof template.prompt === "string" &&
        (template.options === undefined || template.options.kind === "static");
      if (setsNone) {
        expect(q, `${q!.templateId} sets none of the new slots`).toEqual({
          templateId: q!.templateId,
          ...(q!.target !== undefined ? { target: q!.target } : {}),
          ...(q!.note !== undefined ? { note: q!.note } : {}),
          ...(q!.answerId !== undefined ? { answerId: q!.answerId } : {}),
          title: template.title,
          prompt: template.prompt,
          ...(template.guidance !== undefined ? { guidance: template.guidance } : {}),
          responseMode: template.responseMode,
          ...(template.options?.kind === "static" ? { choices: template.options.choices } : {}),
        });
      }
      engine.answer(answer);
    }
  });

  it("no presented question of the three holds the words do-led, know-led or mixed outside choices", () => {
    const presented: AskedQuestion[] = [firstQuestion(), secondQuestion()];
    for (const kind of KINDS) {
      const third = thirdQuestion(kind);
      presented.push(third.first, third.newLine, third.reoffer);
    }
    const found: string[] = [];
    for (const q of presented) {
      const data = plain(q);
      const choices = valueContents(q);
      // A key or a string that is exactly one of the question's own choice values is the
      // value itself, carried beside its label; anything else is words.
      const check = (text: string, path: Path) => {
        if (choices.includes(text)) return;
        if (/do-led|know-led|mixed/.test(text)) found.push(`${q.templateId} at ${path.join(".")}: ${text}`);
      };
      for (const { path, value } of nodes(data)) {
        if (path[0] === "choices") continue;
        if (typeof value === "string") check(value, path);
        if (isRecord(value)) for (const key of Object.keys(value)) check(key, [...path, key]);
      }
    }
    expect(found).toEqual([]);
  });
});
