/**
 * `index.html` and `styles.css`, carried from the old generator's `templates/IndexHtml.ts` and
 * `templates/Styles.ts` (`builder/generator-spec.md` § 1 point 3, in appspec-design). The
 * stylesheet is the old one (entry 40 point 10: no design framework choice), with the rules
 * the new components need.
 *
 * The look is daisyUI's (trial): its component classes on the markup, a theme named by the page's
 * `data-theme`, and `styles.css` holding only layout and what daisyUI leaves to Tailwind's utilities.
 *
 * `indexHtml` writes the page for either list: the source project loads `./src/main.ts`; the
 * deployed copy loads `./src/main.js` and carries an import map and its root as the base.
 */

/// <reference types="vite/client" />
import { escapeHtml } from "../code";
import daisyui from "./daisyui.css?raw";

/** The theme a new app opens in; any of daisyUI's 35 theme names. */
export const DEFAULT_THEME = "light";

/** daisyUI's stylesheet, a trimmed copy (its themes, base styles and the components used), the app's own file. */
export function daisyuiCss(): string {
  return daisyui;
}

export interface IndexHtmlOptions {
  title: string;
  /** The entry script, relative: `./src/main.ts` or `./src/main.js`. */
  script: string;
  /** The deployed copy's import map: library name to file. */
  importMap?: Record<string, string>;
  /** The deployed copy's base address, its root, so every relative address resolves from there. */
  base?: string;
  /** The daisyUI theme the page opens in; DEFAULT_THEME when left out. */
  theme?: string;
}

export function indexHtml(options: IndexHtmlOptions): string {
  const title = escapeHtml(options.title);
  const importMap = options.importMap
    ? `    <script type="importmap">\n${JSON.stringify({ imports: options.importMap }, null, 2).replace(/^/gm, "      ")}\n    </script>\n`
    : "";
  const base = options.base !== undefined ? `    <base href="${escapeHtml(options.base)}" />\n` : "";
  return `<!DOCTYPE html>
<html lang="en" data-theme="${escapeHtml(options.theme ?? DEFAULT_THEME)}">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${title}</title>
${base}${importMap}    <link rel="stylesheet" href="./daisyui.css" />
    <link rel="stylesheet" href="./styles.css" />
    <script type="module" src="${escapeHtml(options.script)}"></script>
  </head>
  <body>
    <main class="container">
      <h1>${title}</h1>

      <!-- Loading section (shown during the sign-in return) -->
      <div id="loadingSection" class="loading-section">
        <span class="loading loading-spinner loading-lg"></span>
        <p>Completing sign in...</p>
      </div>

      <!-- Sign-in section -->
      <div id="loginSection" class="login-section active">
        <p>Sign in with your AT Protocol account (Bluesky, etc.)</p>
        <form id="loginForm" class="login-form">
          <label for="handleInput" class="visually-hidden">Your handle</label>
          <input
            type="text"
            id="handleInput"
            class="input"
            placeholder="your-handle.bsky.social"
            autocomplete="username"
            required
          />
          <button type="submit" class="btn btn-primary">Sign In</button>
        </form>
        <div id="loginStatus" class="status alert alert-info" role="status" hidden></div>
      </div>

      <!-- App section (shown after sign-in) -->
      <div id="appSection" class="app-section">
        <div class="user-info">
          <strong>Logged in as:</strong>
          <div id="userDisplayName"></div>
          <div id="userHandle"></div>
          <div id="userDid" class="user-did"></div>
        </div>

        <div id="appStatus" class="status alert alert-info" role="status" hidden></div>

        <div id="appContent"></div>

        <button id="logoutButton" class="btn btn-outline btn-sm">Sign Out</button>
      </div>
    </main>
  </body>
</html>
`;
}

/**
 * The app's own rules, over daisyUI: the page's layout and spacing, heading sizes (daisyUI's base
 * styles reset them), and the few parts daisyUI has no component for. Colors come from the
 * theme's variables, so every rule follows the theme the page names.
 */
export function stylesCss(): string {
  return `:root {
  --color-text-muted: color-mix(in oklab, var(--color-base-content) 60%, transparent);
}

html {
  background: var(--color-base-200);
}

body {
  max-width: 960px;
  margin: 0 auto;
  padding: 32px 16px;
}

.container {
  background: var(--color-base-100);
  padding: 32px;
  border-radius: var(--radius-box);
  border: var(--border) solid var(--color-base-300);
  box-shadow: 0 1px 3px color-mix(in oklab, var(--color-base-content) 8%, transparent);
}

@media (max-width: 639px) {
  body { padding: 0; }
  .container { padding: 20px 16px; border-radius: 0; border-width: 0; min-height: 100vh; }
}

h1 { font-size: 1.875rem; font-weight: 700; line-height: 1.2; margin-bottom: 20px; }
h2 { font-size: 1.375rem; font-weight: 600; margin-bottom: 12px; }
h3 { font-size: 1.125rem; font-weight: 600; margin-bottom: 8px; }
p { margin-bottom: 8px; }

.visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}

.loading-section,
.login-section,
.app-section {
  display: none;
}

.loading-section.active,
.login-section.active,
.app-section.active {
  display: block;
}

.loading-section {
  text-align: center;
  padding: 40px 0;
  color: var(--color-primary);
}

.login-form {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 12px 0;
}

.login-form .input {
  flex: 1 1 240px;
}

.status {
  margin: 12px 0;
}

.status[hidden] {
  display: none;
}

.user-info {
  padding: 12px 16px;
  background: var(--color-base-200);
  border-radius: var(--radius-box);
  margin: 16px 0;
  font-size: 0.9375rem;
}

.user-did {
  font-size: 0.75rem;
  color: var(--color-text-muted);
  margin-top: 4px;
  overflow-wrap: anywhere;
}

#appContent {
  margin: 24px 0;
}

/* Layout: rows of weighted columns, one tree per screen size */
.layout-row {
  display: flex;
  gap: 16px;
}

.layout-column {
  min-width: 0;
}

/* Navigation */
.nav-menu {
  flex-wrap: wrap;
  width: 100%;
  background: var(--color-base-200);
  border-radius: var(--radius-box);
  margin-bottom: 20px;
}

.nav-steps {
  display: flex;
  justify-content: space-between;
  gap: 8px;
}

/* Component sections */
.app-component {
  margin-bottom: 24px;
}

/* Placeholder components */
.app-component-placeholder {
  padding: 20px;
  color: var(--color-text-muted);
  border-color: color-mix(in oklab, var(--color-base-content) 35%, transparent);
}

.app-component-placeholder h3 {
  font-size: 1rem;
  margin-bottom: 4px;
}

.placeholder-message {
  margin: 0;
  font-size: 0.875rem;
}

/* Empty view and empty lists */
.view-empty,
.records-empty {
  text-align: center;
  padding: 24px 12px;
  color: var(--color-text-muted);
  font-style: italic;
}

/* Content */
.content-caption {
  color: var(--color-text-muted);
  font-size: 0.875rem;
}

.content-banner {
  font-weight: 600;
  background: var(--color-primary);
  color: var(--color-primary-content);
  border-color: var(--color-primary);
}

.content-image {
  max-width: 100%;
  height: auto;
  border-radius: var(--radius-box);
}

/* Records: list, table, card, detail */
.record-list {
  border: var(--border) solid var(--color-base-300);
  border-radius: var(--radius-box);
}

.record-label {
  font-weight: 500;
}

.record-summary {
  color: var(--color-text-muted);
  font-size: 0.875rem;
  margin-top: 2px;
}

.record-open {
  font-weight: 500;
}

.table-scroll {
  overflow-x: auto;
  border: var(--border) solid var(--color-base-300);
  border-radius: var(--radius-box);
}

.record-cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 16px;
}

.record-card,
.record-detail {
  background: var(--color-base-100);
}

.record-fields dt {
  font-size: 0.75rem;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--color-text-muted);
  margin-top: 10px;
}

.record-fields dt:first-child {
  margin-top: 0;
}

.record-image {
  display: block;
  max-width: 100%;
  max-height: 240px;
  border-radius: var(--radius-box);
}

/* A list row's or table cell's picture, small (B2). */
.record-thumb {
  display: block;
  inline-size: 48px;
  block-size: 48px;
  object-fit: cover;
  border-radius: var(--radius-field);
}

/* The image and gallery components (build-log entry 64). */
.record-figure {
  margin: 0;
}

.record-figure figcaption {
  margin-block-start: 0.375rem;
  font-size: 0.875rem;
}

.record-image-large {
  display: block;
  max-inline-size: 100%;
  max-block-size: 70vh;
  border-radius: var(--radius-box);
}

.record-gallery {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
  gap: 0.75rem;
}

.record-gallery-item {
  display: block;
  color: inherit;
  text-decoration: none;
}

.record-gallery-image {
  display: block;
  inline-size: 100%;
  aspect-ratio: 1;
  object-fit: cover;
  border-radius: var(--radius-box);
}

/* A search box, as wide as the list it narrows. */
.record-search {
  inline-size: 100%;
}

/* A filter: its buttons in a row, wrapping when they run out of room. */
.record-filter {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

/* A calendar (build-log entry 68): a month grid; on a narrow screen, a list of the days with records. */
.record-calendar-nav {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-block-end: 12px;
}

.record-calendar-title {
  margin: 0 8px;
  min-inline-size: 10em;
  text-align: center;
}

.record-calendar-weekdays,
.record-calendar-grid {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 4px;
}

.record-calendar-weekdays {
  margin-block-end: 4px;
  font-size: 0.75rem;
  color: var(--color-text-muted);
  text-align: center;
}

.record-calendar-grid {
  list-style: none;
  padding: 0;
  margin: 0;
}

.record-calendar-day {
  min-block-size: 5.5rem;
  padding: 4px;
  border: var(--border) solid var(--color-base-300);
  border-radius: var(--radius-field);
  font-size: 0.8125rem;
  overflow: hidden;
}

.record-calendar-day.is-today {
  border-color: var(--color-primary);
}

.record-calendar-day.is-today .record-calendar-number {
  color: var(--color-primary);
  font-weight: 700;
}

.record-calendar-full {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}

.record-calendar-entries {
  list-style: none;
  padding: 0;
  margin: 2px 0 0;
}

.record-calendar-entries li {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.record-calendar-more {
  padding: 0;
  border: 0;
  background: none;
  color: var(--color-text-muted);
  font: inherit;
  cursor: pointer;
  text-decoration: underline;
}

@media (max-width: 639px) {
  .record-calendar-weekdays,
  .record-calendar-pad,
  .record-calendar-day:not(.has-entries),
  .record-calendar-number {
    display: none;
  }

  .record-calendar-grid {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .record-calendar-day {
    min-block-size: 0;
    padding: 0;
    border: 0;
    font-size: 1rem;
  }

  .record-calendar-full {
    position: static;
    width: auto;
    height: auto;
    clip: auto;
    font-weight: 600;
  }

  .record-calendar-entries li {
    white-space: normal;
  }
}

/* Forms */
.record-form {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 20px;
  background: var(--color-base-200);
  border-radius: var(--radius-box);
}

.form-fields {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.form-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-weight: 500;
  font-size: 0.875rem;
}

.form-field .input,
.form-field .select,
.record-form .fieldset .input,
.record-form .fieldset .select {
  width: 100%;
}

.form-check {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 0.875rem;
  font-weight: 500;
}

.record-form .form-buttons {
  display: flex;
  gap: 8px;
}

.object-list-row {
  display: flex;
  flex-direction: column;
  gap: 8px;
  border-bottom: var(--border) solid var(--color-base-300);
  padding-bottom: 8px;
  margin-bottom: 8px;
}

/* Checklist component */
.checklist-list {
  border: var(--border) solid var(--color-base-300);
  border-radius: var(--radius-box);
}

.checklist-item {
  align-items: center;
}

.checklist-item-label {
  cursor: pointer;
}

.checklist-item-checked .checklist-item-label {
  text-decoration: line-through;
  color: var(--color-text-muted);
}
`;
}
