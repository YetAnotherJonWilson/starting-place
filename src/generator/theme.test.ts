import { describe, expect, it } from "vitest";
import { themeCss } from "./theme";

describe("themeCss", () => {
  const css = themeCss();

  it("writes the default theme's colors by their Tailwind values (ruled 2026-12-17)", () => {
    expect(css).toContain("--background: oklch(1 0 0);");
    expect(css).toContain("--foreground: oklch(0.129 0.042 264.695);"); // slate-950
    expect(css).toContain("--primary: oklch(0.379 0.146 265.522);"); // blue-900
    expect(css).toContain("--primary-foreground: oklch(0.97 0.014 254.604);"); // blue-50
    expect(css).toContain("--muted-foreground: oklch(0.446 0.043 257.281);"); // slate-600
    expect(css).toContain("--border: oklch(0.932 0.032 255.585);"); // blue-100
    expect(css).toContain("--input: oklch(0.554 0.046 257.417);"); // slate-500
    expect(css).toContain("--ring: oklch(0.546 0.245 262.881);"); // blue-600
    expect(css).toContain("--destructive: oklch(0.577 0.245 27.325);"); // red-600
  });

  it("writes the radius and no palette entries", () => {
    expect(css).toContain("--radius: 0.625rem;");
    expect(css).not.toContain("--blue-900");
    expect(css).not.toContain("--white");
  });

  it("follows a token that points at another, and writes an alpha", () => {
    const out = themeCss({
      palette: { $type: "color", ink: { $value: { colorSpace: "srgb", components: [0, 0, 0], alpha: 0.5 } } },
      color: { $type: "color", foreground: { $value: "{palette.ink}" }, background: { $value: "{color.foreground}" } },
    });
    expect(out).toContain("--foreground: color(srgb 0 0 0 / 0.5);");
    expect(out).toContain("--background: color(srgb 0 0 0 / 0.5);");
  });

  it("refuses a token that points nowhere or at itself", () => {
    expect(() => themeCss({ color: { primary: { $value: "{palette.none}" } } })).toThrow(/no token palette.none/);
    expect(() => themeCss({ color: { primary: { $value: "{color.primary}" } } })).toThrow(/points at itself/);
  });
});
