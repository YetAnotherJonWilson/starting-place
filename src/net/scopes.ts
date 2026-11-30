/**
 * The sign-in scopes (`builder/ui-spec.md` § 2 item 1 and § 3 item 6, in appspec-design;
 * experiment-log entries 31 and 40). One source for the page's OAuth client and the worker's
 * client-metadata routes.
 *
 * The narrow scope asks for the wizard's two record types, the working app and the page's
 * arrangement (stage 5), so stage 5 asks no new permission; and for the two tokens the
 * worker's publish and deploy routes take, each naming the worker by its id and its service
 * name. The broad scope is for an older PDS that rejects the narrow one.
 */

/** The working app's record type. */
export const APP_COLLECTION = "place.starting.appDesign";

/** The page's arrangement record type (stage 5). */
export const PAGE_COLLECTION = "place.starting.pageLayout";

/** The method a publish token names. */
export const PUBLISH_METHOD = "place.starting.publishLexicons";

/** The method a deploy token names. */
export const DEPLOY_METHOD = "place.starting.deployApp";

/** The worker's did:web id for a host, a port's colon written `%3A` as did:web asks. */
export function wizardDid(host: string): string {
  return `did:web:${host.toLowerCase().replace(/:/g, "%3A")}`;
}

/** The audience a token for the worker names: its id and the service name `wizard`. */
export function wizardAudience(host: string): string {
  return `${wizardDid(host)}#wizard`;
}

/** The permission for a token naming `method`, addressed to the worker at `host` (`#` written `%23`). */
export function tokenPermission(method: string, host: string): string {
  return `rpc:${method}?aud=${wizardAudience(host).replace("#", "%23")}`;
}

/** Identity, the wizard's own two record types, and the publish and deploy tokens for the worker at `host`. */
export function narrowScope(host: string): string {
  return [
    "atproto",
    `repo:${APP_COLLECTION}`,
    `repo:${PAGE_COLLECTION}`,
    tokenPermission(PUBLISH_METHOD, host),
    tokenPermission(DEPLOY_METHOD, host),
  ].join(" ");
}

/** Identity plus the whole repo, for a PDS that does not support the narrow scope. */
export const BROAD_SCOPE = "atproto transition:generic";
