/**
 * The manual workflow over the workspace (`builder/ui-spec.md` § 1 item 16, in
 * appspec-design): the add forms and the out-of-loop events' controls (`./adding.ts`) and
 * the layout editing with its moves and lock band (`./layout/editor.ts`), wired to the
 * selection and the engine's door that task E's changing parts share (`./changing.ts`).
 *
 * The workflow the header names is mirrored on the workspace as `data-workflow`, so the add
 * forms and the layout's own controls show only in the manual workflow.
 */

import { Adding } from "./adding";
import type { ChangeContext } from "./changing";
import type { LookCard } from "./forms/look";
import type { Header } from "./header";
import { LayoutEditor } from "./layout/editor";
import type { ViewsLane } from "./map/views";
import type { Selection } from "./selection";
import type { BrowserSession } from "./session";

export interface ManualOptions {
  session: BrowserSession;
  workspace: HTMLElement;
  header: Header;
  views: ViewsLane;
  changing: { ctx: ChangeContext; look: LookCard; selection: Selection };
  behind: readonly HTMLElement[];
  lineHolder: HTMLElement;
  /** An event went in: the dialog takes over. */
  toDialog(): void;
}

export function startManual(o: ManualOptions): { drawn(): void } {
  const { workspace, header, views, changing } = o;
  const manual = (): boolean => header.root.dataset.workflow === "manual";
  const changed = (): void => changing.ctx.changed();
  const editor = new LayoutEditor({
    root: workspace,
    views,
    changes: changing.ctx.changes,
    snapshot: () => o.session.snapshot(),
    changed,
    manual,
    lineHolder: o.lineHolder,
  });
  views.hooks = editor;
  const adding = new Adding({
    root: workspace,
    session: o.session,
    changes: changing.ctx.changes,
    selection: changing.selection,
    look: changing.look,
    behind: o.behind,
    manual,
    changed,
    toDialog: o.toDialog,
  });
  const mirror = (): void => {
    const flow = header.root.dataset.workflow ?? "dialog";
    if (workspace.dataset.workflow === flow) return;
    workspace.dataset.workflow = flow;
    views.refresh();
    editor.drawn();
  };
  new MutationObserver(mirror).observe(header.root, { attributes: true, attributeFilter: ["data-workflow"] });
  mirror();
  return {
    drawn: () => {
      mirror();
      editor.drawn();
      adding.drawn();
    },
  };
}
