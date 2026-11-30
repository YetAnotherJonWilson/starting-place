/**
 * The three screen sizes a view is laid out for (`notes/experiment-log.md` entry 1, in
 * appspec-design), widest first: the same lines for the map's preview toggle and for the
 * generated apps, so the preview is honest. 1024px matches the wizard's own line (§ 7 item 19).
 */

export type ScreenSize = "desktop" | "tablet" | "mobile";

export const SCREEN_SIZES: readonly { size: ScreenSize; widths: string }[] = [
  { size: "desktop", widths: "1024px and up" },
  { size: "tablet", widths: "640 to 1023px" },
  { size: "mobile", widths: "below 640px" },
];
