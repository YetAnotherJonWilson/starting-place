/**
 * One file per view (`builder/generator-spec.md` § 1 point 1, in appspec-design): the view's
 * heading, then its components laid out by its three layout trees (`notes/experiment-log.md`
 * entry 1), the stack of its components when it has none.
 */

import { treesOf } from "../../engine/layout-tree";
import { comment, json, lit } from "../code";
import type { ProjectPlan, ViewPlan } from "../plan";

export function viewTs(plan: ProjectPlan, v: ViewPlan): string {
  const parts = v.view.componentIds
    .map((id) => plan.components.find((p) => p.component.id === id))
    .filter((p) => p !== undefined);
  const imports = [...new Set(parts.map((p) => `import { ${p.fn} } from '../components/${p.file}.js';`))].join("\n");
  const partEntries = parts.map((p) => `  ${lit(p.component.id)}: ${p.fn},`).join("\n");

  const body =
    parts.length === 0
      ? `  const empty = document.createElement('p');
  empty.className = 'view-empty';
  empty.textContent = 'No content defined for this view yet.';
  container.appendChild(empty);
`
      : `  renderLayout(container, LAYOUT, PARTS, ctx);
`;

  return `/**
 * ${comment(v.view.name)} — view page
 */

import type { ViewContext } from '../router.js';
${parts.length > 0 ? `import { renderLayout, type LayoutTrees, type RenderPart } from '../ui.js';\n${imports}\n` : ""}
${
  parts.length > 0
    ? `/** The view's layout at each screen size. */
const LAYOUT: LayoutTrees = ${json(treesOf(v.view))};

const PARTS: Record<string, RenderPart> = {
${partEntries}
};

`
    : ""
}export function ${v.fn}(container: HTMLElement, ${parts.length > 0 ? "ctx" : "_ctx"}: ViewContext): void {
  const heading = document.createElement('h2');
  heading.textContent = ${lit(v.title)};
  container.appendChild(heading);
${body}}
`;
}
