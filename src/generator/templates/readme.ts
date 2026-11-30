/**
 * `README.md` and `tests/store.test.ts`, carried from the old generator's `Readme.ts` and
 * `tests/StoreTest.ts` (`builder/generator-spec.md` § 1 point 3, in appspec-design), the
 * README's record types read from the AppSpec's data types.
 */

import type { ProjectPlan } from "../plan";

export function readmeMd(plan: ProjectPlan): string {
  const { app } = plan.spec;
  const types = plan.types
    .map(
      (t) => `### ${t.type.name}

\`${t.nsid}\`${t.type.source === "existing-lexicon" ? " (published by others)" : ""}

**Fields:**
${t.type.fields.map((f) => `- \`${f.name}\` (${f.type})${f.required ? " - Required" : ""}`).join("\n") || "- none"}
`,
    )
    .join("\n");

  return `# ${app.name}

${app.description || "An AT Protocol application"}

## Author
${app.author || "Unknown"}

## Getting Started

1. Install dependencies:
   \`\`\`bash
   npm install
   \`\`\`

2. Start the development server:
   \`\`\`bash
   npm run dev
   \`\`\`

3. Open http://127.0.0.1:8080 in your browser

4. Sign in with your AT Protocol handle (e.g., yourname.bsky.social)

## Record Types

${types || "This app keeps no records.\n"}
The lexicon of each new record type is in \`lexicons/\`. \`appspec.json\` is the design the app
was generated from.

## Building for Production

\`\`\`bash
npm run build
\`\`\`

The built files will be in the \`dist/\` directory.

## Deploying to Production

This app uses AT Protocol OAuth for sign-in. Served from 127.0.0.1 (\`npm run dev\`), it uses
loopback sign-in, which needs no setup. Served from anywhere else, it signs in as the client
described by \`client-metadata.json\` beside \`index.html\`, and the sign-in returns to the
address \`index.html\` is served from.

### 1. Set up environment variables

Copy the example env file and set your production address:

\`\`\`bash
cp .env.example .env.production
\`\`\`

Edit \`.env.production\`:

\`\`\`bash
VITE_APP_URL=https://your-app-domain.com/
\`\`\`

### 2. Build the app

\`\`\`bash
npm run build
\`\`\`

This writes \`client-metadata.json\` into the \`dist/\` directory with your sign-in settings.

### 3. Deploy

Upload the \`dist/\` directory to any static hosting provider (Netlify, Vercel,
Cloudflare Pages, GitHub Pages, etc).

**Important:** \`client-metadata.json\` must be served beside \`index.html\`, at the address
VITE_APP_URL names.

### How AT Protocol OAuth works

- Your app's \`client-metadata.json\` tells AT Protocol authorization servers
  where to redirect users after login
- The \`client_id\` in the metadata must exactly match the URL where the file
  is served
- No server-side code or API keys are needed — AT Protocol OAuth uses
  public clients with DPoP-bound tokens
`;
}

export function storeTestTs(): string {
  return `import { describe, it, expect } from 'vitest';
import Store, { storeManager } from '../src/store.js';

describe('store', () => {
  it('default export is an object', () => {
    expect(typeof Store).toBe('object');
    expect(Store).not.toBeNull();
  });

  it('subscribe returns an unsubscribe function', () => {
    const unsubscribe = storeManager.subscribe(() => {});
    expect(typeof unsubscribe).toBe('function');
    unsubscribe();
  });

  it('calling unsubscribe twice does not throw', () => {
    const unsubscribe = storeManager.subscribe(() => {});
    unsubscribe();
    expect(() => unsubscribe()).not.toThrow();
  });
});
`;
}
