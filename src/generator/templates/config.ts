/**
 * The project's build and test settings, carried from the old generator's `config/`
 * (`builder/generator-spec.md` § 1 point 3, in appspec-design) with point 1's changes: the
 * TypeScript settings refuse anything that cannot be stripped without rewriting code, and
 * the app's own code reads nothing from Vite's environment.
 */

import type { AppSpec } from "../../types/appspec";
import { lit } from "../code";

/** The app's package name: its name in lowercase with hyphens, as the deployed address's slug. */
export function packageName(appName: string): string {
  const slug = appName
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "app";
}

export function packageJson(spec: AppSpec): string {
  return (
    JSON.stringify(
      {
        name: packageName(spec.app.name),
        version: "1.0.0",
        description: spec.app.description ?? `${spec.app.name}, an AT Protocol app`,
        private: true,
        type: "module",
        author: spec.app.author ?? "",
        scripts: {
          dev: "vite",
          build: "vite build",
          preview: "vite preview",
          typecheck: "tsc --noEmit",
          test: "vitest run",
        },
        dependencies: {
          "@atproto/api": "^0.19.19",
          "@atproto/oauth-client-browser": "^0.3.42",
        },
        devDependencies: {
          "@types/node": "^26.1.1",
          jsdom: "^29.1.1",
          typescript: "^5.9.3",
          vite: "^7.3.8",
          vitest: "^4.1.12",
        },
      },
      null,
      2,
    ) + "\n"
  );
}

export function tsconfigJson(): string {
  return (
    JSON.stringify(
      {
        compilerOptions: {
          target: "ES2022",
          module: "ESNext",
          lib: ["ES2022", "DOM", "DOM.Iterable"],
          moduleResolution: "bundler",
          skipLibCheck: true,
          resolveJsonModule: true,
          isolatedModules: true,
          verbatimModuleSyntax: true,
          erasableSyntaxOnly: true,
          noEmit: true,
          strict: true,
          noUnusedLocals: true,
          noUnusedParameters: true,
          noFallthroughCasesInSwitch: true,
        },
        include: ["src", "tests", "vite.config.ts", "vitest.config.ts"],
      },
      null,
      2,
    ) + "\n"
  );
}

/**
 * The Vite settings, with the plugin that writes the sign-in permission file at build time,
 * kept until generator-spec item 4 rules on hosting elsewhere. The file names the address in
 * VITE_APP_URL; the app asks for its client there, at `client-metadata.json` beside
 * `index.html`, and is sent back to that address.
 */
export function viteConfig(appName: string, scope: string): string {
  return `import { defineConfig, loadEnv, type Plugin } from 'vite';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const APP_NAME = ${lit(appName)};
const SCOPE = ${lit(scope)};

function clientMetadataPlugin(): Plugin {
  let outDir = 'dist';

  return {
    name: 'generate-client-metadata',
    configResolved(config) {
      outDir = config.build.outDir;
    },
    closeBundle() {
      const env = loadEnv('production', process.cwd(), 'VITE_');
      const appUrl = env.VITE_APP_URL || '';

      if (!appUrl) {
        console.warn(
          '\\nVITE_APP_URL not set: skipping client-metadata.json.' +
          '\\nSet VITE_APP_URL in .env.production for sign-in to work in production.\\n'
        );
        return;
      }

      // The address the app is served from, ending in a slash: its sign-in returns there.
      const base = appUrl.replace(/\\/*$/, '/');
      const metadata = {
        client_id: \`\${base}client-metadata.json\`,
        client_name: APP_NAME,
        client_uri: base,
        redirect_uris: [base],
        grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'],
        scope: SCOPE,
        token_endpoint_auth_method: 'none',
        application_type: 'web',
        dpop_bound_access_tokens: true,
      };

      mkdirSync(outDir, { recursive: true });
      writeFileSync(resolve(outDir, 'client-metadata.json'), JSON.stringify(metadata, null, 2));
      console.log(\`Wrote client-metadata.json for \${base}\`);
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [clientMetadataPlugin()],
  server: {
    port: 8080,
    host: '127.0.0.1',
  },
  build: {
    outDir: 'dist',
  },
});
`;
}

export function vitestConfig(): string {
  return `import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.{test,spec}.ts'],
  },
});
`;
}

export function envExample(): string {
  return `# Production sign-in settings
# Copy this file to .env.production and fill in your values.
# Used only by \`npm run build\`, which writes client-metadata.json from them.

# Required: the public address where your app will be served
# Example: https://myapp.example.com/
VITE_APP_URL=
`;
}
