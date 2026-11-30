/**
 * The words of the manual workflow's layout editing and moves. Quoted from their drawings
 * where they have one: `mockups/ui-29-move-tile-taps-keys.html` (ruled as drawn 2026-11-23,
 * the words on screen with it) and `mockups/ui-04-layout-d.html`'s manual knob, in
 * appspec-design. The words no drawing gives are marked "chosen" and listed in the task's
 * report, in the voice of ui-09 scenarios D to K.
 */

/** Where a component would land, in words (ui-29's `where`). */
export const WHERE = {
  emptySlot: (view: string): string => `an empty slot in ${view}`,
  above: (name: string, view: string): string => `above ${name} in ${view}`,
  below: (name: string, view: string): string => `below ${name} in ${view}`,
};

const cap = (s: string): string => (s === "" ? s : s[0]!.toUpperCase() + s.slice(1));

/** The moves' words (ui-29). */
export const MOVE = {
  place: "Place",
  move: "Move",
  pickedUp: "picked up",
  putBack: "Put it back",
  landsHere: "lands here",
  here: "here",
  /** The line pinned above Generate while a component is held. */
  lineKeys: "Arrow keys choose a place, Enter drops it, Esc puts it back.",
  lineTaps: "Tap a marked place to put it there.",
  /** Chosen: a drag with the mouse, which ui-29 does not draw. */
  lineDrag: "Drop it on a marked place.",
  /** What a screen reader hears (ui-29's `said`). */
  saidPickedUp: (name: string, count: number, view: string): string => `${name} picked up. ${count} ${count === 1 ? "place" : "places"} in ${view}.`,
  saidAt: (where: string): string => `${cap(where)}.`,
  saidPut: (name: string, where: string): string => `${name} put ${where}.`,
  saidPutBack: (name: string): string => `${name} put back.`,
};

/** The layout's own controls (ui-04's manual knob). */
export const LAYOUT = {
  addColumn: "+ col",
  addRow: "+ row",
  removeSlot: "Remove this slot",
  hint: "drop a component here",
  ghost: "new column",
  ghostHelp: "drag the handle down to span more rows; click it for one row; esc to cancel",
  ghostHandle: "drag down to span more rows",
  /** Chosen: the handle's name for the keys (§ 4 item 4 point 1: the arrows move it, Enter drops it, Esc puts it back). */
  ghostKeys: (span: number): string => `New column over ${span} ${span === 1 ? "row" : "rows"}: the arrow keys span more or fewer rows, Enter adds it, Esc cancels.`,
  /** The slot's confirm (ui-04's `askRemove`). */
  askRemove: (components: number, rows: boolean): string =>
    `Remove this slot and ${[components > 0 ? `${components} component${components > 1 ? "s" : ""}` : "", rows ? "the rows inside it" : ""].filter(Boolean).join(" and ")}?`,
  removeNote: "A component stays in the Components column; one left in no view gets the incomplete mark.",
  remove: "Remove",
  keep: "Keep",
  /** Chosen: the buttons' names for a screen reader, which ui-04 draws as "+ col" and "+ row" alone. */
  addColumnLabel: "Add a column to this row",
  addRowLabel: "Add a row",
  addRowInSlotLabel: "Add a row inside this slot",
  /** Chosen: a component drawn in the layout, for a screen reader (ui-29's `aria-label`). */
  inView: (name: string, view: string): string => `${name}, in ${view}`,
  /** The empty view (ui-04's `.void`). */
  voidHead: "Nothing here yet",
  voidLine: "Drop a component into this view, or continue the dialog.",
  /** Under the Components column (ui-04's `.note`). */
  tilesNote: "drag a tile into the App Preview to place it",
};

/** The lock band (ui-04). */
export const LOCK = {
  title:
    "Lock the three layouts together: a layout change made at one screen size then applies to the others inside the band. Drag the band's edge to narrow it to two sizes.",
  /** Chosen: the lock's name for a screen reader. */
  label: "Lock the layouts together",
  ownLayout: "own layout",
  lockedWith: (others: readonly string[]): string => `layout locked with ${others.join(" and ")}`,
  /** Chosen: the band's two edges, by keys (§ 4 item 4 point 1). */
  leftEdge: "Left edge of the lock band",
  rightEdge: "Right edge of the lock band",
  edgeHelp: "Enter picks it up, the arrow keys move it, Enter drops it, Esc puts it back.",
  /** Chosen: what is read out as an edge moves. */
  saidBand: (sizes: readonly string[]): string => `Locked: ${sizes.join(", ")}.`,
};
