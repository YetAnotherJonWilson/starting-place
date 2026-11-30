/**
 * A slot's buttons on a tap (`builder/ui-spec.md` § 1 item 12, in appspec-design; drawn as
 * phone B of `mockups/ui-26-phone-slot-controls.html`): the buttons a large screen shows on
 * hover over a slot, its × and the small "+ row" in a row with columns, show on a touch
 * screen when the slot is tapped. The tap selects the slot; a tap anywhere else hides them
 * again. A mouse click changes nothing here. The looks are in `../styles/phone.css`.
 */

/** Marks the slot last tapped by finger or pen with `data-tapped`, kept across the view's redraws. */
export function wireSlotTaps(root: HTMLElement): void {
  const views = root.querySelector<HTMLElement>("#views");
  if (views === null) return;
  /** The tapped slot's place in its layout, and the page it is on. */
  let tapped: { path: string; view: string } | undefined;
  let touch = false;

  const shownView = (): string => views.querySelector<HTMLElement>("[role='tab'][aria-selected='true']")?.dataset.id ?? "";

  const mark = (): void => {
    for (const slot of views.querySelectorAll<HTMLElement>(".slot[data-tapped]")) {
      if (tapped === undefined || slot.dataset.path !== tapped.path) delete slot.dataset.tapped;
    }
    if (tapped === undefined) return;
    if (tapped.view !== shownView()) {
      tapped = undefined;
      return;
    }
    const slot = [...views.querySelectorAll<HTMLElement>(".slot[data-path]")].find((el) => el.dataset.path === tapped!.path);
    if (slot === undefined) tapped = undefined;
    else if (slot.dataset.tapped === undefined) slot.dataset.tapped = "";
  };

  root.addEventListener(
    "pointerdown",
    (event) => {
      touch = event.pointerType === "touch" || event.pointerType === "pen";
    },
    true,
  );
  root.addEventListener("click", (event) => {
    if (!touch) return;
    // Read from the path the click took, since a tap on a component draws the view again first.
    const path = event.composedPath().filter((el): el is HTMLElement => el instanceof HTMLElement);
    // A tap on one of the slot's own buttons uses it; the slot stays selected.
    if (path.some((el) => el.matches(".slot-x, .rowh.small, .del-confirm"))) return;
    const slot = path.find((el) => el.matches(".slot[data-path]"));
    tapped = slot === undefined || !path.includes(views) ? undefined : { path: slot.dataset.path!, view: shownView() };
    mark();
  });
  new MutationObserver(() => mark()).observe(views, { childList: true, subtree: true });
}
