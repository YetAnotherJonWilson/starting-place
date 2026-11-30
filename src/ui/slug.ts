/**
 * "Grocery list" becomes "grocery-list"; accents are dropped and a name with no letter or digit
 * becomes "app". The file names and the deployed address use it, so it keeps to what the
 * worker's deploy route takes: lowercase ASCII letters and digits in words joined by hyphens,
 * 63 characters at most.
 */
export function slugOf(name: string): string {
  const plain = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const words = plain.match(/[a-z0-9]+/g);
  return words === null ? "app" : words.join("-").slice(0, 63).replace(/-+$/, "");
}
