/**
 * `index.html` and `styles.css`, carried from the old generator's `templates/IndexHtml.ts` and
 * `templates/Styles.ts` (`builder/generator-spec.md` § 1 point 3, in appspec-design). The
 * stylesheet is the old one (entry 40 point 10: no design framework choice), with the rules
 * the new components need.
 *
 * The look is Basecoat's (`notes/component-builder.md`, piece 1, in appspec-design): its classes
 * and its `data-variant` and `data-size` attributes on the markup, in `basecoat.css`, compiled once
 * per wizard release; the colors and sizes in `theme.css`, written by Generate from the app's
 * design tokens; and `styles.css` holding only layout and what Basecoat leaves to the page.
 *
 * `indexHtml` writes the page for either list: the source project loads `./src/main.ts`; the
 * deployed copy loads `./src/main.js` and carries an import map and its root as the base.
 */

/// <reference types="vite/client" />
import { escapeHtml } from "../code";
import basecoat from "./basecoat.css?raw";

/** Basecoat's stylesheet, compiled and trimmed by `npm run basecoat`, the app's own file. */
export function basecoatCss(): string {
  return basecoat;
}

export interface IndexHtmlOptions {
  title: string;
  /** The entry script, relative: `./src/main.ts` or `./src/main.js`. */
  script: string;
  /** The deployed copy's import map: library name to file. */
  importMap?: Record<string, string>;
  /** The deployed copy's base address, its root, so every relative address resolves from there. */
  base?: string;
}

export function indexHtml(options: IndexHtmlOptions): string {
  const title = escapeHtml(options.title);
  const importMap = options.importMap
    ? `    <script type="importmap">\n${JSON.stringify({ imports: options.importMap }, null, 2).replace(/^/gm, "      ")}\n    </script>\n`
    : "";
  const base = options.base !== undefined ? `    <base href="${escapeHtml(options.base)}" />\n` : "";
  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${title}</title>
${base}${importMap}    <link rel="stylesheet" href="./basecoat.css" />
    <link rel="stylesheet" href="./theme.css" />
    <link rel="stylesheet" href="./styles.css" />
    <script type="module" src="${escapeHtml(options.script)}"></script>
  </head>
  <body>
    <main class="container">
      <h1>${title}</h1>

      <!-- Loading section (shown during the sign-in return) -->
      <div id="loadingSection" class="loading-section">
        <span class="spinner" aria-hidden="true"></span>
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
          <button type="submit" class="btn">Sign In</button>
        </form>
        <div id="loginStatus" class="status alert" role="status" hidden></div>
      </div>

      <!-- App section (shown after sign-in) -->
      <div id="appSection" class="app-section">
        <div class="user-info">
          <strong>Logged in as:</strong>
          <div id="userDisplayName"></div>
          <div id="userHandle"></div>
          <div id="userDid" class="user-did"></div>
        </div>

        <div id="appStatus" class="status alert" role="status" hidden></div>

        <div id="appContent"></div>

        <button id="logoutButton" class="btn" data-variant="outline" data-size="sm">Sign Out</button>
      </div>
    </main>
  </body>
</html>
`;
}

/**
 * The app's own rules, over Basecoat: the page's layout and spacing, heading sizes (Tailwind's base
 * styles reset them), and the few parts Basecoat has no piece for. Colors come from the theme's
 * variables, so every rule follows the app's tokens.
 */
export function stylesCss(): string {
  return `:root {
  --color-text-muted: var(--muted-foreground);
}

html {
  background: var(--muted);
}

body {
  max-width: 960px;
  margin: 0 auto;
  padding: 32px 16px;
  background: none;
}

.container {
  background: var(--background);
  padding: 32px;
  border-radius: var(--radius);
  border: 1px solid var(--border);
  box-shadow: 0 1px 3px color-mix(in oklab, var(--foreground) 8%, transparent);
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
  color: var(--primary);
}

.spinner {
  display: inline-block;
  inline-size: 2rem;
  block-size: 2rem;
  border: 3px solid color-mix(in oklab, var(--primary) 25%, transparent);
  border-block-start-color: var(--primary);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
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
  background: var(--muted);
  border-radius: var(--radius);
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

/* Navigation: a row of links, the current one marked */
.nav-menu {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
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
  border: 1px dashed color-mix(in oklab, var(--foreground) 35%, transparent);
  box-shadow: none;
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
  background: var(--primary);
  color: var(--primary-foreground);
  border-color: var(--primary);
}

.content-image {
  max-width: 100%;
  height: auto;
  border-radius: var(--radius);
}

/* Records: list, table, card, detail */
.record-list {
  border: 1px solid var(--border);
  border-radius: var(--radius);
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

/* Links in text: the theme's main color, underlined */
.record-open,
.text-link {
  color: var(--primary);
  text-decoration: underline;
  text-underline-offset: 4px;
}

/* Rows in a list or checklist: one box, a line between rows */
.record-list,
.checklist-list {
  gap: 0;
}

.record-list .item,
.checklist-list .item {
  border-radius: 0;
}

.record-list .item + .item,
.checklist-list .item + .item {
  border-block-start: 1px solid var(--border);
}

.table-scroll {
  overflow-x: auto;
  border: 1px solid var(--border);
  border-radius: var(--radius);
}

.record-cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 16px;
}

.record-card,
.record-detail {
  background: var(--background);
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
  border-radius: var(--radius);
}

/* A list row's or table cell's picture, small (B2). */
.record-thumb {
  display: block;
  inline-size: 48px;
  block-size: 48px;
  object-fit: cover;
  border-radius: var(--radius-md);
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
  border-radius: var(--radius);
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
  border-radius: var(--radius);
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
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  font-size: 0.8125rem;
  overflow: hidden;
}

.record-calendar-day.is-today {
  border-color: var(--primary);
}

.record-calendar-day.is-today .record-calendar-number {
  color: var(--primary);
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
  background: var(--muted);
  border-radius: var(--radius);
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
  border-bottom: 1px solid var(--border);
  padding-bottom: 8px;
  margin-bottom: 8px;
}

/* Checklist component */
.checklist-list {
  border: 1px solid var(--border);
  border-radius: var(--radius);
}

.checklist-item {
  align-items: center;
}

.checklist-item-label {
  flex: 1;
  cursor: pointer;
}

.checklist-item-checked .checklist-item-label {
  text-decoration: line-through;
  color: var(--color-text-muted);
}
`;
}
