/**
 * The atproto libraries a generated app imports by name, and where the wizard serves their
 * packed files (`builder/generator-spec.md` § 1 point 1, in appspec-design). The wizard's own
 * build packs each into one ES module file listing its named exports
 * (`scripts/pack-libs.ts`), at the same address for every deployed app; a deployed
 * `index.html` ties the names to those addresses on the wizard's origin with an import map.
 */

/** Every library the templates import; the build packs each one. */
export const PACKED_LIBRARIES = ["@atproto/api", "@atproto/oauth-client-browser"] as const;

/** The folder of the wizard's public files that holds the packed files. */
export const PACKED_FOLDER = "gen-libs";

/** A packed library's path on the wizard's origin, e.g. `/gen-libs/@atproto/api.js`. */
export function packedLibraryAddress(name: string): string {
  return `/${PACKED_FOLDER}/${name}.js`;
}

/**
 * The import map a deployed copy carries: each library name to its packed file on the wizard's
 * origin (`https://starting.place`), which an app on its own subdomain loads across origins.
 */
export function packedImportMap(wizardOrigin: string): Record<string, string> {
  return Object.fromEntries(PACKED_LIBRARIES.map((name) => [name, wizardOrigin + packedLibraryAddress(name)]));
}
