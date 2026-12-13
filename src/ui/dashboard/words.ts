/**
 * The dashboard's words (`builder/ui-spec.md` § 1 item 3, § 7 item 1 point 5 and § 7 item 14
 * point 5, in appspec-design; `mockups/ui-13-dashboard-modes.html` form A, situations 4 and 6).
 * The shelf's heading and line, the two first tiles, the unfinished tile's lines, "Edit in
 * builder", "Continue in builder", the ×'s title and the delete confirm are as drawn and ruled;
 * "Last saved …", the count line's other cases, the unreadable tile and the file's failure are
 * chosen for stage 3 (`notes/stage3-brief.md`, appspec-design) and listed in its report.
 */

export const DASHBOARD_WORDS = {
  /** The shelf, as situation 4 draws it. */
  shelfHeading: "Not on your dashboard",
  shelfLine: "nothing here can be placed yet",
  newApp: "+ New app",
  openFile: "Open a file",

  /** A tile. */
  untitled: "Untitled app",
  edit: "Edit in builder",
  continueIn: "Continue in builder",
  deleteTitle: "Delete this app",
  deleteLabel: (name: string): string => `Delete ${name}`,
  /** The unfinished tile's two lines: situation 4's, the count chosen for one and none. */
  left: (n: number): string => `not finished · ${n} ${n === 1 ? "thing" : "things"} left`,
  questionsLeft: "not finished · the wizard has questions left",
  leftLine: "it can go on your page once it is built",

  /** "Last saved …". */
  savedJustNow: "Last saved just now",
  savedMinutes: (n: number): string => `Last saved ${n} ${n === 1 ? "minute" : "minutes"} ago`,
  savedHours: (n: number): string => `Last saved ${n} ${n === 1 ? "hour" : "hours"} ago`,
  savedYesterday: "Last saved yesterday",
  savedOn: (date: string): string => `Last saved on ${date}`,

  /** A record that will not open. */
  unreadable: "This app can’t be opened.",
  downloadAsIs: "Download as-is",

  /** The delete confirm (§ 7 item 14 point 5). */
  deletes: "Deletes ",
  deletesAfter:
    " for good. It will be erased from your App collection on your Personal Data Server, and it will stop working here. Records you made with it stay on your PDS.",
  typeToConfirm: (name: string): string => `Type ${name} to confirm`,
  delete: "Delete",
  keep: "Keep",
  /** Taking the app's deployed copy down failed, so the design was kept (triage B10). */
  notDeleted: (reason: string): string => `Nothing was deleted. ${reason}`,
} as const;
