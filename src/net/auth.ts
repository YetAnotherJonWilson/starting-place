/**
 * Sign-in (`builder/ui-spec.md` § 2 item 1 and § 3 item 9, in appspec-design), carried from the
 * old builder's `src/app/auth/AuthService.ts` behind the `Auth` interface (experiment-log
 * entry 31). A thin wrapper over the atproto browser OAuth library holding the two carried
 * fixes: the return parameters are captured when this module loads, before anything strips the
 * address; and a PDS that rejects the narrow scope is asked again with the broad one through a
 * second client. Which client started a sign-in is kept in localStorage before the page leaves,
 * and that same client finishes it, restores its session and signs it out: a session is the
 * client's that it was issued to.
 *
 * The root is the one redirect address; the path the person signed in from rides in the OAuth
 * state, and `restore()` puts it back in the address bar before it resolves, so the page routes
 * from `location` as on any other load.
 */

import {
  BrowserOAuthClient,
  atprotoLoopbackClientMetadata,
  type OAuthSession,
} from "@atproto/oauth-client-browser";
import { Agent } from "@atproto/api";
import { getConfig } from "./environment";
import { agentTokens, type ServiceToken } from "./generate";
import type { Repo } from "./repo";
import { wizardAudience } from "./scopes";

/** `tokens`: the person's PDS vouching for them to the worker's publish and deploy routes (absent in the fakes). */
export interface Account { did: string; handle: string; repo: Repo; tokens?: ServiceToken }
export interface Auth {
  /** At page load: the account if a session exists or a sign-in just returned; the failure if it returned badly. */
  restore(): Promise<{ account?: Account; failed?: "refused" | "return-failed" }>;
  /** Starts sign-in; the page leaves for the PDS. Rejects with "not-found" for a handle that does not resolve. `returnTo` is a path. */
  signIn(handle: string, returnTo: string): Promise<void>;
  signOut(): Promise<void>;
}

/** Builds the signed-in account's repo over its agent (task N2's real Repo). */
export type MakeRepo = (agent: Agent, did: string) => Repo;

/** The sign-in return's parameters in an address, from the fragment or the query; null when it is not a return. */
export function readReturnParams(where: { hash: string; search: string }): URLSearchParams | null {
  for (const params of [new URLSearchParams(where.hash.slice(1)), new URLSearchParams(where.search)]) {
    if (params.has("state") && (params.has("code") || params.has("error"))) return params;
  }
  return null;
}

// Captured at module load: by the time restore() runs, Vite or the page may have cleaned the address.
let returnParams = typeof window === "undefined" ? null : readReturnParams(window.location);

/** The OAuth state carrying the path to come back to. */
export function stateFor(returnTo: string): string {
  return JSON.stringify({ returnTo });
}

/** The path a returned state names, or the root when it names none or names somewhere off this origin. */
export function returnPathOf(state: string | null | undefined): string {
  try {
    const returnTo: unknown = JSON.parse(state ?? "").returnTo;
    if (typeof returnTo === "string" && returnTo.startsWith("/") && !returnTo.startsWith("//")) return returnTo;
  } catch {
    // Not ours, or none: the root.
  }
  return "/";
}

/** An older PDS refusing the narrow scope when the sign-in starts. */
export function isScopeRejection(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message ?? "";
  return msg.includes("invalid_client_metadata") && /unsupported.scope/i.test(msg);
}

/** The person said no at their PDS: the return carries `error=access_denied`. */
export function isAccessDenied(err: unknown): boolean {
  const params = (err as { params?: unknown } | null)?.params;
  return params instanceof URLSearchParams && params.get("error") === "access_denied";
}

/** The handle did not resolve to an account. */
export function isHandleNotFound(err: unknown): boolean {
  return err instanceof Error && err.message.startsWith("Failed to resolve identity");
}

async function makeClient(clientId: string): Promise<BrowserOAuthClient> {
  const config = getConfig();
  if (config.isDev) {
    return new BrowserOAuthClient({
      handleResolver: config.handleResolver,
      clientMetadata: atprotoLoopbackClientMetadata(clientId),
    });
  }
  return BrowserOAuthClient.load({ clientId, handleResolver: config.handleResolver });
}

/** Which client a sign-in was started through, and so which one holds its session. */
export type ClientKind = "narrow" | "broad";

/** The localStorage key naming the client that started the sign-in. */
export const CLIENT_KEY = "appspec-wizard:sign-in-client";

function storedClient(): ClientKind {
  try {
    return localStorage.getItem(CLIENT_KEY) === "broad" ? "broad" : "narrow";
  } catch {
    return "narrow";
  }
}

function keepClient(kind: ClientKind | undefined): void {
  try {
    if (kind === undefined) localStorage.removeItem(CLIENT_KEY);
    else localStorage.setItem(CLIENT_KEY, kind);
  } catch {
    // Storage out of reach: the narrow client, as before.
  }
}

/** The account's handle from the public appview, the DID when it cannot be had. */
async function handleOf(did: string): Promise<string> {
  try {
    const res = await fetch(
      `https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile?actor=${encodeURIComponent(did)}`,
    );
    if (!res.ok) throw new Error(`${res.status}`);
    const data = (await res.json()) as { handle?: string };
    return data.handle ?? did;
  } catch {
    return did;
  }
}

/** The real sign-in, over the person's PDS. */
export function createAuth(makeRepo: MakeRepo): Auth {
  const clients: Partial<Record<ClientKind, Promise<BrowserOAuthClient>>> = {};
  let session: OAuthSession | undefined;
  const clientOf = (kind: ClientKind): Promise<BrowserOAuthClient> =>
    (clients[kind] ??= makeClient(kind === "narrow" ? getConfig().clientId : getConfig().compatClientId));

  async function accountOf(signedIn: OAuthSession): Promise<Account> {
    session = signedIn;
    const did = signedIn.sub;
    const agent = new Agent(signedIn);
    return {
      did,
      handle: await handleOf(did),
      repo: makeRepo(agent, did),
      tokens: agentTokens(agent, wizardAudience(window.location.host)),
    };
  }

  async function startSignIn(kind: ClientKind, handle: string, returnTo: string): Promise<void> {
    const c = await clientOf(kind);
    // Kept before the page leaves: the client that starts a sign-in must finish it.
    keepClient(kind);
    try {
      await c.signIn(handle, { state: stateFor(returnTo), signal: new AbortController().signal });
    } catch (err) {
      if (isHandleNotFound(err)) throw new Error("not-found");
      throw err;
    }
  }

  return {
    async restore() {
      const params = returnParams;
      returnParams = null;
      const kind = storedClient();
      if (params) {
        let state: string | null | undefined;
        try {
          const result = await (await clientOf(kind)).initCallback(params);
          state = result.state;
          return { account: await accountOf(result.session) };
        } catch (err) {
          state = (err as { state?: string } | null)?.state;
          return { failed: isAccessDenied(err) ? "refused" : "return-failed" };
        } finally {
          history.replaceState(null, "", returnPathOf(state));
        }
      }
      try {
        const result = await (await clientOf(kind)).initRestore();
        if (result) return { account: await accountOf(result.session) };
      } catch {
        // A stored session that cannot be restored is no session.
      }
      return {};
    },

    async signIn(handle, returnTo) {
      try {
        await startSignIn("narrow", handle, returnTo);
      } catch (err) {
        if (!isScopeRejection(err)) throw err;
        // An older PDS without the narrow scope: ask again for the broad one.
        await startSignIn("broad", handle, returnTo);
      }
    },

    async signOut() {
      if (session) await (await clientOf(storedClient())).revoke(session.sub);
      session = undefined;
      keepClient(undefined);
    },
  };
}
