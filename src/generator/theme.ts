/**
 * A built app's colors and sizes (`notes/component-builder.md`, piece 1, in appspec-design): a
 * design token file in the Design Tokens Community Group format, written by Generate into the
 * app's `theme.css` as the variables Basecoat's stylesheet reads. The wizard keeps one default
 * file, `tokens/default.tokens.json`; the AppSpec's theme field will name others.
 *
 * Written: every token under `color` as `--<name>`, and `radius` as `--radius`. Other groups
 * (the palette) are only what those tokens point at.
 */

import defaultTokens from "./tokens/default.tokens.json" with { type: "json" };

/** A token file: groups of tokens, each token an object with `$value`. */
export type TokenFile = Record<string, unknown>;

export const DEFAULT_TOKENS: TokenFile = defaultTokens;

type Token = { $value: unknown };

const isToken = (node: unknown): node is Token => typeof node === "object" && node !== null && "$value" in node;

/** The token at a dotted path, as `{palette.blue-900}` names it. */
function tokenAt(file: TokenFile, path: string): Token {
  let node: unknown = file;
  for (const part of path.split(".")) node = typeof node === "object" && node !== null ? (node as Record<string, unknown>)[part] : undefined;
  if (!isToken(node)) throw new Error(`The theme has no token ${path}.`);
  return node;
}

/** A token's value as CSS, following references to other tokens. */
function cssValue(file: TokenFile, token: Token, seen: string[] = []): string {
  const value = token.$value;
  if (typeof value === "string") {
    const ref = /^\{([^}]+)\}$/.exec(value)?.[1];
    if (!ref) return value;
    if (seen.includes(ref)) throw new Error(`The theme's token ${ref} points at itself.`);
    return cssValue(file, tokenAt(file, ref), [...seen, ref]);
  }
  if (typeof value === "object" && value !== null) {
    const v = value as { colorSpace?: string; components?: number[]; alpha?: number; value?: number; unit?: string };
    if (v.colorSpace && v.components) return cssColor(v.colorSpace, v.components, v.alpha);
    if (v.value !== undefined && v.unit) return `${v.value}${v.unit}`;
  }
  throw new Error(`The theme has a token whose value can't be written as CSS: ${JSON.stringify(value)}.`);
}

/** A color token's value as CSS: its own function where CSS has one, `color()` for the rest. */
function cssColor(space: string, components: number[], alpha?: number): string {
  const tail = alpha !== undefined && alpha !== 1 ? ` / ${alpha}` : "";
  if (["oklch", "oklab", "lch", "lab"].includes(space)) return `${space}(${components.join(" ")}${tail})`;
  if (space === "hsl" || space === "hwb") {
    const [h, a, b] = components;
    return `${space}(${h} ${a}% ${b}%${tail})`;
  }
  return `color(${space} ${components.join(" ")}${tail})`;
}

/** The app's `theme.css`: the tokens as the variables Basecoat reads. */
export function themeCss(file: TokenFile = DEFAULT_TOKENS): string {
  const lines: string[] = [];
  const colors = file["color"];
  if (typeof colors === "object" && colors !== null) {
    for (const [name, token] of Object.entries(colors)) {
      if (!name.startsWith("$") && isToken(token)) lines.push(`  --${name}: ${cssValue(file, token)};`);
    }
  }
  const radius = file["radius"];
  if (isToken(radius)) lines.push(`  --radius: ${cssValue(file, radius)};`);
  return `/* The app's colors and sizes, written by Generate from its design tokens. */\n:root {\n${lines.join("\n")}\n}\n`;
}
