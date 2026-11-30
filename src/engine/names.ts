/**
 * The name rule (`schema/v0.md` § Validity, "The name rule", in appspec-design): two names
 * are the same when they agree after folding, which is trim, lowercase, then drop every
 * character that is not a letter or a digit. The spelling typed is kept as the label; a name
 * that folds to nothing is refused by whoever asks for it.
 *
 * The two case helpers are carried from the old wizard (`src/utils/text.ts`) and are what the
 * folding is built from, so that a comparison made here and an identifier later derived from
 * the same helpers agree. They count the letters a to z and the digits 0 to 9. An accented
 * letter is turned into its plain form first ("café" becomes "cafe"); a letter Unicode does not
 * write as a plain letter and a mark, such as ø, ß, æ and ł, is dropped.
 */

/** "é" becomes "e": each letter split into its plain letter and its marks, the marks dropped. */
function stripAccents(str: string): string {
  return str.normalize("NFD").replace(/\p{M}/gu, "");
}

/** "grocery item" and "grocery-item" become "GroceryItem"; anything but a letter or digit separates words. */
export function toPascalCase(str: string): string {
  return stripAccents(str)
    .replace(/[^a-zA-Z0-9]/g, " ")
    .split(" ")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join("");
}

/** As `toPascalCase`, with the first character lowercased. */
export function toCamelCase(str: string): string {
  const pascal = toPascalCase(str);
  return pascal.charAt(0).toLowerCase() + pascal.slice(1);
}

/** A name folded: trimmed, accents stripped, lowercased, every character that is not a letter or a digit dropped. */
export function foldName(name: string): string {
  return toPascalCase(name.trim()).toLowerCase();
}

/** Whether two names are the same name under the name rule. */
export function sameName(a: string, b: string): boolean {
  return foldName(a) === foldName(b);
}

/**
 * "a" or "an" before a name, by its first sound as English spelling usually shows it: "an"
 * before a vowel letter, except where it sounds like "you" or "w" (user, unit, euro, one);
 * "an" before a silent h (hour, honest).
 */
export function article(word: string): "a" | "an" {
  const w = word.trim().replace(/^[“"'‘(]+/, "").toLowerCase();
  if (/^(hour|honest|honor|heir)/.test(w)) return "an";
  if (/^(uni|use|usu|uti|ure|uro|eu|ewe|one|once)/.test(w)) return "a";
  if (/^u[bcdfghjklmnpqrstvwxyz][aeiou]/.test(w) && !/^un/.test(w)) return "a";
  return /^[aeiou]/.test(w) ? "an" : "a";
}
