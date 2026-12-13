/**
 * The network side of Generate (build-log entry 40; `builder/ui-spec.md` § 3 item 6, in
 * appspec-design): publishing a new record type's lexicon and deploying the built app, each one
 * POST to the worker with a service-auth token from the person's own PDS as the proof. Every
 * refusal comes back as a plain sentence for the generate dialog to show; nothing throws.
 * Taking a deployed app down, which the dashboard asks before deleting an app (triage B10),
 * goes the same way with the deploy token.
 */

import type { Agent } from "@atproto/api";
import type { GeneratedFile } from "../generator/files";
import { DEPLOY_METHOD, PUBLISH_METHOD } from "./scopes";

export type StepResult<T> = { ok: true; value: T } | { ok: false; reason: string };
export interface Publisher { publish(nsid: string, doc: object): Promise<StepResult<{ uri: string }>> }
export interface Deployer { deploy(appId: string, slug: string, files: GeneratedFile[], scope: string): Promise<StepResult<{ address: string }>> }
/** Takes an app's deployed copy down, if it has one, freeing its address. */
export interface Undeployer { undeploy(appId: string): Promise<StepResult<{ removed: boolean }>> }

/** A short-lived token from the person's PDS for the worker, naming `method`. */
export type ServiceToken = (method: string) => Promise<string>;

/** Tokens through the signed-in agent, addressed to `audience` (`wizardAudience(location.host)`). */
export function agentTokens(agent: Agent, audience: string): ServiceToken {
  return async (method) => {
    const res = await agent.com.atproto.server.getServiceAuth({ aud: audience, lxm: method });
    return res.data.token;
  };
}

/** Every sentence these two steps can end with. */
export const GENERATE_WORDS = {
  network: "Can't reach the server.",
  pdsNetwork: "Can't reach your PDS.",
  noToken: "Your PDS wouldn't vouch for you to the wizard. Sign out, sign in again, then retry.",
  notConfirmed: "The wizard couldn't confirm who you are. Sign out, sign in again, then retry.",
  handleMismatch: "Your handle doesn't point back to your account, so the wizard can't confirm it.",
  nameNotYours: "This record type's name isn't under your handle, so it can't be published.",
  badRequest: "The wizard's server couldn't read this request.",
  writeFailed: "The wizard's server couldn't save the record type. Retry in a moment.",
  dnsFailed: "The record type is saved, but its name couldn't be made findable yet. Retry in a moment.",
  slugTaken: "Another of your apps already uses this name.",
  slugTakenElsewhere: "Apps by other accounts already hold every address this name could have. Rename the app, then retry.",
  storageFailed: "The wizard's server couldn't store the app's files. Retry in a moment.",
  takeDownFailed: "The wizard's server couldn't take the app's address down. Retry in a moment.",
  refused: (status: number) => `The wizard's server refused this (error ${status}).`,
} as const;

/** The worker's refusal codes (`worker/service-auth.ts`, `publish.ts`, `apps.ts`), in words. */
const REFUSALS: Record<string, string> = {
  "no-token": GENERATE_WORDS.notConfirmed,
  "bad-token": GENERATE_WORDS.notConfirmed,
  expired: GENERATE_WORDS.notConfirmed,
  "wrong-audience": GENERATE_WORDS.notConfirmed,
  "wrong-method": GENERATE_WORDS.notConfirmed,
  "no-identity": GENERATE_WORDS.notConfirmed,
  "bad-signature": GENERATE_WORDS.notConfirmed,
  "handle-mismatch": GENERATE_WORDS.handleMismatch,
  "name-not-yours": GENERATE_WORDS.nameNotYours,
  "bad-request": GENERATE_WORDS.badRequest,
  "write-failed": GENERATE_WORDS.writeFailed,
  "dns-failed": GENERATE_WORDS.dnsFailed,
  "slug-taken": GENERATE_WORDS.slugTaken,
  "slug-taken-elsewhere": GENERATE_WORDS.slugTakenElsewhere,
  "storage-failed": GENERATE_WORDS.storageFailed,
};

/** Why the PDS gave no token, in words. */
function tokenFailure(err: unknown): string {
  const status = (err as { status?: unknown } | null)?.status;
  // @atproto/xrpc: status 1 is "unable to get a response from the server".
  return err instanceof TypeError || status === 1 ? GENERATE_WORDS.pdsNetwork : GENERATE_WORDS.noToken;
}

function base64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** One call to a worker route: the token, the POST, the answer or the refusal in words. */
async function call<T>(
  token: ServiceToken,
  method: string,
  address: string,
  body: unknown,
  pick: (answer: Record<string, unknown>) => T | undefined,
  refusals: Record<string, string> = REFUSALS,
): Promise<StepResult<T>> {
  let bearer: string;
  try {
    bearer = await token(method);
  } catch (err) {
    return { ok: false, reason: tokenFailure(err) };
  }
  let res: Response;
  try {
    res = await fetch(address, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${bearer}` },
      body: JSON.stringify(body),
    });
  } catch {
    return { ok: false, reason: GENERATE_WORDS.network };
  }
  let answer: Record<string, unknown> = {};
  try {
    answer = (await res.json()) as Record<string, unknown>;
  } catch {
    // No body to read: the status says enough.
  }
  if (!res.ok) {
    const code = typeof answer.error === "string" ? answer.error : "";
    return { ok: false, reason: refusals[code] ?? GENERATE_WORDS.refused(res.status) };
  }
  const value = pick(answer);
  return value === undefined ? { ok: false, reason: GENERATE_WORDS.refused(res.status) } : { ok: true, value };
}

/** Publishes through the worker at `origin`. */
export function createPublisher(token: ServiceToken, origin: string): Publisher {
  return {
    publish(nsid, doc) {
      return call(token, PUBLISH_METHOD, `${origin}/api/publish`, { nsid, doc }, (a) =>
        typeof a.uri === "string" ? { uri: a.uri } : undefined,
      );
    },
  };
}

/** Deploys through the worker at `origin`; text files go as text, others as base64. */
export function createDeployer(token: ServiceToken, origin: string): Deployer {
  return {
    deploy(appId, slug, files, scope) {
      const sent = files.map((f) =>
        typeof f.content === "string" ? { path: f.path, text: f.content } : { path: f.path, base64: base64(f.content) },
      );
      return call(token, DEPLOY_METHOD, `${origin}/api/deploy`, { appId, slug, scope, files: sent }, (a) =>
        typeof a.address === "string" ? { address: a.address } : undefined,
      );
    },
  };
}

/** The take-down's refusals: the deploy route's, its storage failure worded for taking down. */
const UNDEPLOY_REFUSALS: Record<string, string> = { ...REFUSALS, "storage-failed": GENERATE_WORDS.takeDownFailed };

/** Takes apps down through the worker at `origin`. */
export function createUndeployer(token: ServiceToken, origin: string): Undeployer {
  return {
    undeploy(appId) {
      return call(
        token,
        DEPLOY_METHOD,
        `${origin}/api/undeploy`,
        { appId },
        (a) => (typeof a.removed === "boolean" ? { removed: a.removed } : undefined),
        UNDEPLOY_REFUSALS,
      );
    },
  };
}
