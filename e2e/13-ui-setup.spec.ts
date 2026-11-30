/**
 * Task 13: the browser UI's setup. The empty page in the theme, in a real browser.
 *
 * Run by Playwright in Chromium, Firefox and WebKit (`npm run check`), never by vitest.
 * The page is opened at the address the dev server gives, which the Playwright config
 * supplies as `baseURL`. Each test sets its own width, so it holds whatever the config's
 * default width is.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/** `--color-bg` in the theme block of `mockups/ui-04-layout-d.html` (appspec-design): #08080f. */
const THEME_BACKGROUND = "rgb(8, 8, 15)";

const WIDTHS = [360, 1440] as const;

/** Everything the page writes to the console as an error, and every uncaught error. */
function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
}

/** The color `--color-bg` resolves to on the page, and the color the page's background is painted in. */
async function backgroundColors(page: Page): Promise<{ token: string; painted: string }> {
  return page.evaluate(() => {
    const probe = document.createElement("div");
    probe.style.backgroundColor = "var(--color-bg)";
    document.body.append(probe);
    const token = getComputedStyle(probe).backgroundColor;
    probe.remove();
    // A page is painted in the root element's background, or in the body's when the root has none.
    const root = getComputedStyle(document.documentElement).backgroundColor;
    const body = getComputedStyle(document.body).backgroundColor;
    const painted = root === "rgba(0, 0, 0, 0)" || root === "transparent" ? body : root;
    return { token, painted };
  });
}

async function scanFindings(page: Page): Promise<string[]> {
  const results = await new AxeBuilder({ page }).analyze();
  return results.violations.map((finding) => `${finding.id}: ${finding.help}`);
}

for (const width of WIDTHS) {
  test.describe(`the empty page at ${width}px`, () => {
    test.use({ viewport: { width, height: 800 } });

    test("the page loads at the dev server's address with no error in the console", async ({ page }) => {
      const errors = collectErrors(page);
      const response = await page.goto("/");
      await page.waitForLoadState("load");
      expect(response?.ok(), "the dev server answers the page's address").toBe(true);
      expect(errors).toEqual([]);
    });

    test("the page's background is the theme's --color-bg", async ({ page }) => {
      await page.goto("/");
      const colors = await backgroundColors(page);
      expect(colors.token, "--color-bg at the mockup's value").toBe(THEME_BACKGROUND);
      expect(colors.painted, "the background the page is painted in").toBe(colors.token);
    });

    test("the axe scan reports nothing", async ({ page }) => {
      await page.goto("/");
      expect(await scanFindings(page)).toEqual([]);
    });

    test("with reduced motion on, the page reaches the same state: themed background, clean scan, no console error", async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      const errors = collectErrors(page);
      await page.goto("/");
      await page.waitForLoadState("load");
      const colors = await backgroundColors(page);
      expect(colors.painted).toBe(THEME_BACKGROUND);
      expect(await scanFindings(page)).toEqual([]);
      expect(errors).toEqual([]);
    });

    if (width === 360) {
      test("the page does not scroll sideways", async ({ page }) => {
        await page.goto("/");
        const sizes = await page.evaluate(() => ({
          content: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth),
          visible: document.documentElement.clientWidth,
        }));
        expect(sizes.content).toBeLessThanOrEqual(sizes.visible);
      });
    }
  });
}
