/**
 * `index.html` and `styles.css`, carried from the old generator's `templates/IndexHtml.ts` and
 * `templates/Styles.ts` (`builder/generator-spec.md` § 1 point 3, in appspec-design). The
 * stylesheet is the old one (entry 40 point 10: no design framework choice), with the rules
 * the new components need.
 *
 * `indexHtml` writes the page for either list: the source project loads `./src/main.ts`; the
 * deployed copy loads `./src/main.js` and carries an import map and its root as the base.
 */

import { escapeHtml } from "../code";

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
${base}${importMap}    <link rel="stylesheet" href="./styles.css" />
    <script type="module" src="${escapeHtml(options.script)}"></script>
  </head>
  <body>
    <main class="container">
      <h1>${title}</h1>

      <!-- Loading section (shown during the sign-in return) -->
      <div id="loadingSection" class="loading-section">
        <div class="spinner"></div>
        <p>Completing sign in...</p>
      </div>

      <!-- Sign-in section -->
      <div id="loginSection" class="login-section active">
        <p>Sign in with your AT Protocol account (Bluesky, etc.)</p>
        <form id="loginForm">
          <label for="handleInput" class="visually-hidden">Your handle</label>
          <input
            type="text"
            id="handleInput"
            placeholder="your-handle.bsky.social"
            autocomplete="username"
            required
          />
          <button type="submit">Sign In</button>
        </form>
        <div id="loginStatus" class="status" role="status" hidden></div>
      </div>

      <!-- App section (shown after sign-in) -->
      <div id="appSection" class="app-section">
        <div class="user-info">
          <strong>Logged in as:</strong>
          <div id="userDisplayName"></div>
          <div id="userHandle"></div>
          <div id="userDid" class="user-did"></div>
        </div>

        <div id="appStatus" class="status" role="status" hidden></div>

        <div id="appContent"></div>

        <button id="logoutButton" class="secondary">Sign Out</button>
      </div>
    </main>
  </body>
</html>
`;
}

export function stylesCss(): string {
  return `:root {
  --color-bg: #f5f5f5;
  --color-surface: white;
  --color-surface-muted: #f9f9f9;
  --color-surface-subtle: #fafafa;
  --color-text: #333;
  --color-text-muted: #767676;
  --color-accent: #0070d9;
  --color-accent-hover: #0059ad;
  --color-on-accent: white;
  --color-secondary: #666;
  --color-secondary-hover: #555;
  --color-danger: #c82333;
  --color-danger-hover: #a71d2a;
  --color-info-bg: #e3f2fd;
  --color-info-text: #1565c0;
  --color-error-bg: #ffebee;
  --color-error-text: #c62828;
  --color-border: #ddd;
  --color-border-subtle: #e0e0e0;
  --color-border-strong: #ccc;
  --color-spinner-track: #f3f3f3;
  --color-shadow: rgba(0, 0, 0, 0.1);
  --radius-sm: 3px;
  --radius-md: 5px;
  --radius-lg: 8px;
  --radius-xl: 10px;
}

body {
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  max-width: 960px;
  margin: 50px auto;
  padding: 20px;
  background: var(--color-bg);
  color: var(--color-text);
}

.container {
  background: var(--color-surface);
  padding: 30px;
  border-radius: var(--radius-xl);
  box-shadow: 0 2px 10px var(--color-shadow);
}

h1 {
  color: var(--color-text);
  margin-bottom: 20px;
}

h2 {
  color: var(--color-text);
  margin-bottom: 15px;
  font-size: 24px;
}

.visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}

.loading-section {
  display: none;
  text-align: center;
  padding: 40px 0;
}

.loading-section.active {
  display: block;
}

.spinner {
  border: 4px solid var(--color-spinner-track);
  border-top: 4px solid var(--color-accent);
  border-radius: 50%;
  width: 40px;
  height: 40px;
  animation: spin 1s linear infinite;
  margin: 0 auto 20px;
}

@keyframes spin {
  0% { transform: rotate(0deg); }
  100% { transform: rotate(360deg); }
}

.login-section {
  display: none;
}

.login-section.active {
  display: block;
}

.app-section {
  display: none;
}

.app-section.active {
  display: block;
}

input, textarea, select {
  width: 100%;
  padding: 10px;
  margin: 10px 0;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  box-sizing: border-box;
  font-family: inherit;
}

textarea {
  resize: vertical;
  min-height: 80px;
}

button {
  background: var(--color-accent);
  color: var(--color-on-accent);
  border: none;
  padding: 12px 24px;
  border-radius: var(--radius-md);
  cursor: pointer;
  font-size: 16px;
  width: 100%;
  margin-top: 10px;
}

button:hover {
  background: var(--color-accent-hover);
}

button.secondary {
  background: var(--color-secondary);
}

button.secondary:hover {
  background: var(--color-secondary-hover);
}

button.danger {
  background: var(--color-danger);
}

button.danger:hover {
  background: var(--color-danger-hover);
}

.status {
  padding: 10px;
  margin: 10px 0;
  border-radius: var(--radius-md);
  background: var(--color-info-bg);
  color: var(--color-info-text);
}

.status.error {
  background: var(--color-error-bg);
  color: var(--color-error-text);
}

.user-info {
  padding: 15px;
  background: var(--color-bg);
  border-radius: var(--radius-md);
  margin: 15px 0;
}

.user-did {
  font-size: 12px;
  color: var(--color-secondary);
  margin-top: 5px;
}

/* App content area */
#appContent {
  margin: 20px 0;
}

/* Layout: rows of weighted columns, one tree per screen size */
.layout-row {
  display: flex;
  gap: 16px;
}

.layout-column {
  min-width: 0;
}

/* Nav menu */
.nav-menu {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  padding: 8px;
  background: var(--color-bg);
  border-radius: var(--radius-lg);
  margin-bottom: 20px;
}

.nav-menu-item {
  padding: 8px 16px;
  border-radius: var(--radius-md);
  text-decoration: none;
  color: var(--color-text);
  font-weight: 500;
  transition: background 0.2s;
}

.nav-menu-item:hover,
.nav-menu-item[aria-current="page"] {
  background: var(--color-border-subtle);
}

.nav-steps {
  display: flex;
  justify-content: space-between;
  gap: 8px;
}

/* Component sections */
.app-component {
  margin-bottom: 16px;
}

/* Placeholder components */
.app-component-placeholder {
  border: 2px dashed var(--color-border-strong);
  border-radius: var(--radius-lg);
  padding: 20px;
  background: var(--color-surface-subtle);
}

.app-component-placeholder h3 {
  margin: 0 0 8px 0;
  color: var(--color-secondary);
  font-size: 16px;
}

.placeholder-message {
  margin: 0;
  color: var(--color-secondary);
  font-size: 14px;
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
  color: var(--color-secondary);
  font-size: 14px;
}

.content-info-box {
  padding: 12px 16px;
  background: var(--color-info-bg);
  color: var(--color-info-text);
  border-radius: var(--radius-md);
}

.content-banner {
  padding: 16px;
  background: var(--color-accent);
  color: var(--color-on-accent);
  border-radius: var(--radius-md);
  font-weight: 600;
}

.content-image {
  max-width: 100%;
  height: auto;
  border-radius: var(--radius-md);
}

/* Records: list, table, card, detail */
.record-list {
  list-style: none;
  margin: 0;
  padding: 0;
}

.record-list-item {
  padding: 10px 12px;
  background: var(--color-surface-muted);
  border: 1px solid var(--color-border-subtle);
  border-radius: var(--radius-md);
  margin-bottom: 6px;
}

.record-label {
  font-weight: 500;
}

.record-summary {
  color: var(--color-secondary);
  font-size: 14px;
  margin-top: 4px;
}

.record-open {
  background: none;
  color: var(--color-accent);
  padding: 0;
  margin: 0;
  width: auto;
  font-size: inherit;
  font-weight: 500;
  text-decoration: underline;
  text-align: left;
}

.record-open:hover {
  background: none;
  color: var(--color-accent-hover);
}

.record-table {
  width: 100%;
  border-collapse: collapse;
}

.record-table th,
.record-table td {
  text-align: left;
  padding: 8px;
  border-bottom: 1px solid var(--color-border-subtle);
}

.record-cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 12px;
}

.record-card {
  padding: 16px;
  border: 1px solid var(--color-border-subtle);
  border-radius: var(--radius-lg);
  background: var(--color-surface-muted);
}

.record-card h3 {
  margin: 0 0 8px 0;
  font-size: 16px;
}

.record-fields {
  margin: 0;
}

.record-fields dt {
  font-size: 12px;
  color: var(--color-secondary);
  margin-top: 8px;
}

.record-fields dd {
  margin: 2px 0 0 0;
}

.record-image {
  display: block;
  max-width: 100%;
  max-height: 240px;
  border-radius: 4px;
}

/* Forms */
.record-form label {
  display: block;
  margin-top: 8px;
  font-weight: 500;
}

.record-form fieldset {
  border: 1px solid var(--color-border-subtle);
  border-radius: var(--radius-md);
  margin: 10px 0;
  padding: 8px 12px;
}

.record-form input[type="checkbox"] {
  width: auto;
  margin-right: 8px;
}

.record-form .form-buttons {
  display: flex;
  gap: 8px;
}

.object-list-row {
  border-bottom: 1px solid var(--color-border-subtle);
  padding-bottom: 8px;
}

/* Checklist component */
.checklist-list {
  list-style: none;
  margin: 0;
  padding: 0;
}

.checklist-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  background: var(--color-surface-muted);
  border: 1px solid var(--color-border-subtle);
  border-radius: var(--radius-md);
  margin-bottom: 6px;
}

.checklist-item input[type="checkbox"] {
  width: auto;
  margin: 0;
  flex-shrink: 0;
}

.checklist-item .checklist-item-label {
  flex: 1;
  color: var(--color-text);
}

.checklist-item-checked .checklist-item-label {
  text-decoration: line-through;
  opacity: 0.6;
}

.checklist-delete-btn {
  background: transparent;
  color: var(--color-secondary);
  width: auto;
  margin: 0;
  padding: 4px 10px;
  font-size: 14px;
  flex-shrink: 0;
}

.checklist-delete-btn:hover {
  background: var(--color-error-bg);
  color: var(--color-error-text);
}
`;
}
