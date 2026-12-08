/// <reference types="vite/client" />
/**
 * The environment switch (`builder/ui-spec.md` § 3 item 9, *The environment switch*, in
 * appspec-design), carried from the old builder's `src/config/environment.ts` with its
 * env-file overrides removed.
 *
 * Development keeps the loopback client: its redirect address is `http://127.0.0.1:8080`,
 * where `npm run dev` serves the page, so the session the sign-in stores is found on return
 * (open the page at that address, not at `localhost`). Production derives every value from the
 * page's origin: the redirect address is the origin, the client id the worker's metadata route.
 */

import { stageOf, type Stage } from "./app-address";
import { BROAD_SCOPE, narrowScope } from "./scopes";

/**
 * Which copy of the website this page was built for: `CLOUDFLARE_ENV=staging` at build makes
 * it the staging one (`vite.config.ts`, build-log entry 69), the worker's `STAGE` setting too.
 */
export const PAGE_STAGE: Stage = stageOf(import.meta.env.VITE_STAGE);

export const DEV_ORIGIN = "http://127.0.0.1:8080";
export const HANDLE_RESOLVER = "https://bsky.social";

export interface Config {
  isDev: boolean;
  /** Where the PDS sends the person back: the root, the one redirect address. */
  redirectUri: string;
  /** The narrow scope's client. */
  clientId: string;
  /** The broad scope's client, for a PDS that rejects the narrow one. */
  compatClientId: string;
  handleResolver: string;
}

/** The loopback client id: `http://localhost` carrying the redirect address and the scope. */
export function loopbackClientId(redirectUri: string, scope: string): string {
  const params = new URLSearchParams([
    ["redirect_uri", redirectUri],
    ["scope", scope],
  ]);
  return `http://localhost?${params}`;
}

/** The values for a mode: "production" derives them from `origin`, any other mode is development. */
export function configFor(mode: string, origin: string): Config {
  if (mode !== "production") {
    return {
      isDev: true,
      redirectUri: DEV_ORIGIN,
      clientId: loopbackClientId(DEV_ORIGIN, narrowScope(new URL(DEV_ORIGIN).host)),
      compatClientId: loopbackClientId(DEV_ORIGIN, BROAD_SCOPE),
      handleResolver: HANDLE_RESOLVER,
    };
  }
  return {
    isDev: false,
    redirectUri: origin,
    clientId: `${origin}/client-metadata.json`,
    compatClientId: `${origin}/client-metadata-compat.json`,
    handleResolver: HANDLE_RESOLVER,
  };
}

/** This build's values, for the page it runs in. */
export function getConfig(): Config {
  return configFor(import.meta.env.MODE, window.location.origin);
}
