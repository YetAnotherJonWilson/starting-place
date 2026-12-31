/** The worker's bindings and secrets (`wrangler.jsonc`; the secrets are listed in the README). */
export interface Env {
  ASSETS: Fetcher;
  /** The deployed apps' files, bucket `appspec-apps` (build-log entry 40 point 5). */
  APPS: R2Bucket;
  /** Counts of page loads and of publish, deploy and undeploy calls (`count.ts`). */
  COUNTS: AnalyticsEngineDataset;
  /** Secret: an app password for the @starting.place account, which holds the published lexicons. */
  STARTING_PLACE_APP_PASSWORD: string;
  /** Secret: a Cloudflare API token allowed to edit DNS in the starting.place zone. */
  CF_DNS_API_TOKEN: string;
  /** Secret: the starting.place zone's id in Cloudflare. */
  CF_ZONE_ID: string;
  /** `staging` on the staging copy (`wrangler.jsonc`'s `env.staging`, build-log entry 69); unset on the live site. */
  STAGE?: string;
}

/** A JSON answer. */
export function json(body: unknown, status = 200): Response {
  return Response.json(body, { status });
}

/** A refusal: a short code the browser words (`src/net/generate.ts`). */
export function refuse(error: string, status: number): Response {
  return json({ error }, status);
}
