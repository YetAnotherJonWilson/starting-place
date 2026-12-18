/**
 * One file per component (`builder/generator-spec.md` § 1 point 1, in appspec-design), its
 * code by its kind (`notes/build-log.md` entry 40 point 2; `../plan.ts`). The old
 * generator's `components/` and `views/ViewPage.ts` were the reference; none of it is carried
 * as code.
 */

import type { ContentNode } from "../../types/appspec";
import { comment, json, lit } from "../code";
import { shortName, type ComponentPlan, type ProjectPlan } from "../plan";

const VIEW_CONTEXT = `import type { ViewContext } from '../router.js';`;

function header(p: ComponentPlan, what: string): string {
  return `/**
 * ${comment(p.component.name)} — ${what}
 */
`;
}

function childImports(plan: ProjectPlan, p: ComponentPlan): { imports: string; list: string } {
  const children = p.children
    .map((id) => plan.components.find((c) => c.component.id === id))
    .filter((c) => c !== undefined);
  return {
    imports: [...new Set(children.map((c) => `import { ${c.fn} } from './${c.file}.js';`))].join("\n"),
    list: children.map((c) => c.fn).join(", "),
  };
}

export function componentTs(plan: ProjectPlan, p: ComponentPlan): string {
  switch (p.kind) {
    case "list":
    case "table":
    case "card":
      return recordsTs(plan, p);
    case "checklist":
      return checklistTs(plan, p);
    case "image":
      return imageTs(p);
    case "gallery":
      return galleryTs(plan, p);
    case "search":
      return searchTs(p);
    case "filter":
      return filterTs(p);
    case "calendar":
      return calendarTs(plan, p);
    case "form":
      return formTs(plan, p);
    case "detail":
      return detailTs(p);
    case "menu":
      return menuTs(plan, p);
    case "forward-back":
      return forwardBackTs(plan, p);
    case "direct":
      return directTs(plan, p);
    case "text":
      return textTs(p);
    case "group":
      return groupTs(plan, p);
    case "inlay":
      return inlayComponentTs(p);
    case "placeholder":
      return placeholderTs(plan, p);
  }
}

// ── Records: list, table, card ─────────────────────────────────────────

/**
 * The generated function that picks the records a component shows: its type's (or its
 * union's members'), narrowed to the ones pointing at the record the view is opened with
 * when its type has such a reference, and sorted by the union's shared field or the read's
 * declared order.
 */
function recordsShownFn(plan: ProjectPlan, p: ComponentPlan): string {
  const lines: string[] = [];
  lines.push(`function recordsShown(${filtersByOpened(plan, p) ? "ctx" : "_ctx"}: ViewContext): Row[] {`);
  lines.push(`  let rows: Row[] = [];`);
  for (const t of p.types) {
    lines.push(`  for (const record of storeManager.getRecords(${lit(t.key)})) rows.push({ key: ${lit(t.key)}, record });`);
  }

  // The reference fields, by the type they point at.
  const byTarget = new Map<string, { key: string; fields: string[] }[]>();
  for (const t of p.types) {
    for (const f of t.type.fields) {
      if (f.type !== "reference" && f.type !== "list-of-reference") continue;
      const target = plan.types.find((x) => x.type.id === f.refTarget);
      if (!target) continue;
      const list = byTarget.get(target.key) ?? [];
      const entry = list.find((e) => e.key === t.key);
      if (entry) entry.fields.push(f.name);
      else list.push({ key: t.key, fields: [f.name] });
      byTarget.set(target.key, list);
    }
  }
  if (byTarget.size > 0) {
    lines.push(`  // Narrowed to the records pointing at the one the view is opened with.`);
    lines.push(`  const opened = ctx.opened;`);
    for (const [target, entries] of byTarget) {
      const test = entries
        .map((e) => `(row.key !== ${lit(e.key)} || ${e.fields.map((f) => `refersTo(row.record.value[${lit(f)}], uri)`).join(" || ")})`)
        .join(" && ");
      lines.push(`  if (opened && opened.key === ${lit(target)}) {`);
      lines.push(`    const uri = opened.record.uri;`);
      lines.push(`    rows = rows.filter((row) => ${test});`);
      lines.push(`  }`);
    }
  }

  const union = p.component.bindings.union;
  const read = (p.component.bindings.readIds ?? [])
    .map((id) => (plan.spec.reads ?? []).find((r) => r.id === id))
    .find((r) => r?.orderBy);
  const order = union ? { field: union.renderBy, direction: "asc" } : read?.orderBy;
  if (order) {
    const sign = order.direction === "desc" ? "-" : "";
    lines.push(`  rows.sort((a, b) => ${sign}compareValues(a.record.value[${lit(order.field)}], b.record.value[${lit(order.field)}]));`);
  }
  lines.push(`  return rows;`);
  lines.push(`}`);
  if (order) {
    lines.push(`
function compareValues(a: unknown, b: unknown): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a ?? '').localeCompare(String(b ?? ''));
}`);
  }
  return lines.join("\n");
}

function filtersByOpened(plan: ProjectPlan, p: ComponentPlan): boolean {
  return usesRefersTo(plan, p);
}

function usesRefersTo(plan: ProjectPlan, p: ComponentPlan): boolean {
  return p.types.some((t) =>
    t.type.fields.some((f) => (f.type === "reference" || f.type === "list-of-reference") && plan.types.some((x) => x.type.id === f.refTarget)),
  );
}

/**
 * The draw's first lines: the rows shown, or the empty note in `into` when there are none.
 * A searched component keeps only the rows holding every word typed into its search box; a
 * filtered one only the rows holding the value picked in its filter. Narrowed, it says
 * "No matches." when it has rows but none match.
 */
function rowsLines(p: ComponentPlan, into: string): string {
  if (!p.searched && !p.filtered) {
    return `    const rows = recordsShown(ctx);
    if (rows.length === 0) {
      ${into}.replaceChildren(emptyNote());
      return;
    }`;
  }
  const lines: string[] = [];
  const tests: string[] = [];
  if (p.searched) {
    lines.push("    // Narrowed to the records whose text holds every word typed into the search box.", "    const words = searchWords(SEARCH_TARGET);");
    tests.push("matchesSearch(TYPES[key], record, words)");
  }
  if (p.filtered) {
    lines.push("    // Narrowed to the records holding the value picked in the filter.", "    const value = filterValue(FILTER_TARGET);");
    tests.push("matchesFilter(record, FILTER_FIELD, value)");
  }
  const params = p.searched ? "{ key, record }" : "{ record }";
  return `    const all = recordsShown(ctx);
    if (all.length === 0) {
      ${into}.replaceChildren(emptyNote());
      return;
    }
${lines.join("\n")}
    const rows = all.filter((${params}) => ${tests.join(" && ")});
    if (rows.length === 0) {
      ${into}.replaceChildren(noMatchesNote());
      return;
    }`;
}

/** Whether the rows are narrowed now: words typed, or a value picked. */
function narrowedNow(p: ComponentPlan): string {
  return [p.searched ? "words.length > 0" : "", p.filtered ? "value !== null" : ""].filter((t) => t).join(" || ");
}

/** A narrowed component's names from `ui.ts`. */
function narrowedUi(p: ComponentPlan): string[] {
  return [
    ...(p.searched || p.filtered ? ["noMatchesNote"] : []),
    ...(p.searched ? ["matchesSearch", "searchWords", "subscribeSearch"] : []),
    ...(p.filtered ? ["filterValue", "matchesFilter", "subscribeFilter"] : []),
  ];
}

/** A narrowed component's keys into the search boxes' words and the filters' values: its own id; and the field a filter narrows by. */
function searchConst(p: ComponentPlan): string {
  let out = "";
  if (p.searched) out += `\n/** The id the search box narrowing this component sets its words under. */\nconst SEARCH_TARGET = ${lit(p.component.id)};\n`;
  if (p.filtered) {
    out += `\n/** The id the filter narrowing this component sets its value under, and the choice field it narrows by. */\nconst FILTER_TARGET = ${lit(p.component.id)};\nconst FILTER_FIELD = ${lit(p.filtered.field)};\n`;
  }
  return out;
}

/** The redraw when the search box's words or the filter's value change. */
function searchSubscribe(p: ComponentPlan): string {
  return (p.searched ? "\n  ctx.onLeave(subscribeSearch(draw));" : "") + (p.filtered ? "\n  ctx.onLeave(subscribeFilter(draw));" : "");
}

function recordsTs(plan: ProjectPlan, p: ComponentPlan): string {
  const opens = p.opensView;
  const uiNames = ["emptyNote", "recordLabel"];
  if (usesRefersTo(plan, p)) uiNames.push("refersTo");
  if (p.kind === "list") uiNames.push("recordSummary", "recordThumb");
  if (p.kind === "table") uiNames.push("fieldPicture", "shownFields", "showValue");
  if (p.kind === "card") uiNames.push("recordFields");
  uiNames.push(...narrowedUi(p));

  const label = opens
    ? `    const label = document.createElement('a');
    label.className = 'record-open';
    label.href = ctx.router.href(OPENS_VIEW, record);
    label.textContent = recordLabel(info, record);`
    : `    const label = document.createElement('span');
    label.className = 'record-label';
    label.textContent = recordLabel(info, record);`;

  let draw: string;
  if (p.kind === "list") {
    draw = `    const list = document.createElement('ul');
    list.className = 'item-group record-list';
    for (const { key, record } of rows) {
      const info = TYPES[key];
      const item = document.createElement('li');
      item.className = 'item record-list-item';
      const thumb = recordThumb(info, record);
      if (thumb) item.appendChild(thumb);
      const text = document.createElement('section');
  ${label.replace(/\n/g, "\n  ")}
      text.appendChild(label);
      const summary = recordSummary(info, record);
      if (summary) {
        const line = document.createElement('div');
        line.className = 'record-summary';
        line.textContent = summary;
        text.appendChild(line);
      }
      item.appendChild(text);
      list.appendChild(item);
    }
    container.replaceChildren(list);`;
  } else if (p.kind === "table") {
    draw = `    const columns = shownFields(TYPES[SHOWN[0]!]);
    const table = document.createElement('table');
    table.className = 'table record-table';
    const head = table.createTHead().insertRow();
    for (const column of columns) {
      const th = document.createElement('th');
      th.scope = 'col';
      th.textContent = column.label;
      head.appendChild(th);
    }
    const body = table.createTBody();
    for (const { key, record } of rows) {
      const info = TYPES[key];
      const row = body.insertRow();
      columns.forEach((column, i) => {
        const cell = row.insertCell();
        if (i === 0) {
  ${label.replace(/\n/g, "\n    ")}
          cell.appendChild(label);
        } else {
          const picture = fieldPicture(column, record, 'record-thumb');
          if (picture) cell.appendChild(picture);
          else cell.textContent = showValue(column, record.value[column.name]);
        }
      });
    }
    const scroll = document.createElement('div');
    scroll.className = 'table-scroll';
    scroll.appendChild(table);
    container.replaceChildren(scroll);`;
  } else {
    draw = `    const cards = document.createElement('div');
    cards.className = 'record-cards';
    for (const { key, record } of rows) {
      const info = TYPES[key];
      const card = document.createElement('article');
      card.className = 'card record-card';
      const top = document.createElement('header');
      const heading = document.createElement('h3');
  ${label.replace(/\n/g, "\n  ")}
      heading.appendChild(label);
      top.appendChild(heading);
      const body = document.createElement('section');
      body.appendChild(recordFields(info, record));
      card.append(top, body);
      cards.appendChild(card);
    }
    container.replaceChildren(cards);`;
  }

  return `${header(p, p.kind)}
${VIEW_CONTEXT}
import { storeManager } from '../store.js';
import { TYPES, type AppRecord, type TypeKey } from '../atproto/types.js';
import { ${uiNames.sort().join(", ")} } from '../ui.js';

interface Row {
  key: TypeKey;
  record: AppRecord;
}

${p.kind === "table" ? `/** The record types shown; the table's columns are the first one's fields. */\nconst SHOWN: TypeKey[] = ${JSON.stringify(p.types.map((t) => t.key))};\n` : ""}${opens ? `\n/** The view a record opens in. */\nconst OPENS_VIEW = ${lit(opens)};\n` : ""}${searchConst(p)}
${recordsShownFn(plan, p)}

export function ${p.fn}(container: HTMLElement, ctx: ViewContext): void {
  const draw = (): void => {
${rowsLines(p, "container")}
${draw}
  };
  draw();
  ctx.onLeave(storeManager.subscribe(draw));${searchSubscribe(p)}
}
`;
}

// ── Checklist ─────────────────────────────────────────────────────────

function checklistTs(plan: ProjectPlan, p: ComponentPlan): string {
  const t = p.types[0]!;
  const c = p.checklist!;
  const on = c.checkedValue !== undefined ? lit(c.checkedValue) : "true";
  const off = c.uncheckedValue !== undefined ? lit(c.uncheckedValue) : "false";
  const uiNames = ["emptyNote", "showStatusIn"];
  if (usesRefersTo(plan, p)) uiNames.push("refersTo");
  uiNames.push(...narrowedUi(p));
  return `${header(p, "checklist")}
${VIEW_CONTEXT}
import { storeManager } from '../store.js';
import { deleteRecord, saveRecord } from '../atproto/api.js';
import { ${p.searched ? "TYPES, " : ""}type AppRecord, type TypeKey } from '../atproto/types.js';
import { ${uiNames.sort().join(", ")} } from '../ui.js';

interface Row {
  key: TypeKey;
  record: AppRecord;
}

const KEY: TypeKey = ${lit(t.key)};
/** The field shown as each row's label. */
const LABEL_FIELD = ${lit(c.labelField)};
/** The field the checkbox reads and writes, and its two values. */
const CHECKED_FIELD = ${lit(c.checkedField)};
const CHECKED: unknown = ${on};
const UNCHECKED: unknown = ${off};
${searchConst(p)}
${recordsShownFn(plan, p)}

export function ${p.fn}(container: HTMLElement, ctx: ViewContext): void {
  const list = document.createElement('ul');
  list.className = 'item-group checklist-list';
  const status = document.createElement('div');
  status.className = 'status alert';
  status.setAttribute('role', 'status');
  status.hidden = true;
  container.append(list, status);

  const failed = (error: unknown): void => {
    const errorMsg = error instanceof Error ? error.message : 'Unknown error';
    showStatusIn(status, \`Could not save: \${errorMsg}\`, true);
  };

  const draw = (): void => {
${rowsLines(p, "list")}
    list.replaceChildren(
      ...rows.map(({ record }, i) => {
        const checked = record.value[CHECKED_FIELD] === CHECKED;
        const label = String(record.value[LABEL_FIELD] ?? '');
        const item = document.createElement('li');
        item.className = checked ? 'item checklist-item checklist-item-checked' : 'item checklist-item';

        const box = document.createElement('input');
        box.type = 'checkbox';
        box.className = 'input';
        box.id = \`${p.fn}-\${i}\`;
        box.checked = checked;
        box.addEventListener('change', async () => {
          try {
            const value = { ...record.value, [CHECKED_FIELD]: box.checked ? CHECKED : UNCHECKED };
            storeManager.putRecord(KEY, await saveRecord(KEY, value, record.uri));
          } catch (error) {
            box.checked = !box.checked;
            failed(error);
          }
        });

        const text = document.createElement('label');
        text.className = 'checklist-item-label';
        text.htmlFor = box.id;
        text.textContent = label;

        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'btn checklist-delete-btn';
        remove.dataset.variant = 'ghost';
        remove.dataset.size = 'sm';
        remove.textContent = 'Delete';
        remove.setAttribute('aria-label', \`Delete \${label}\`);
        remove.addEventListener('click', async () => {
          try {
            await deleteRecord(KEY, record.uri);
            storeManager.removeRecord(KEY, record.uri);
          } catch (error) {
            failed(error);
          }
        });

        item.append(box, text, remove);
        return item;
      }),
    );
  };
  draw();
  ctx.onLeave(storeManager.subscribe(draw));${searchSubscribe(p)}
}
`;
}

// ── Form ──────────────────────────────────────────────────────────────

function formTs(plan: ProjectPlan, p: ComponentPlan): string {
  const t = p.types[0]!;
  const singleton = t.type.cardinality === "singleton";
  const fixed = t.type.fields
    .filter((f) => f.type === "reference")
    .map((f) => ({ field: f.name, target: plan.types.find((x) => x.type.id === (f.type === "reference" ? f.refTarget : ""))?.key }))
    .filter((x): x is { field: string; target: string } => x.target !== undefined);
  const fixedLines = fixed
    .map(
      (x) => `  if (opened && opened.key === ${lit(x.target)}) fixed[${lit(x.field)}] = { uri: opened.record.uri, cid: opened.record.cid };`,
    )
    .join("\n");

  return `${header(p, "form")}
${VIEW_CONTEXT}
import { storeManager } from '../store.js';
import { ${singleton ? "saveRecord" : "deleteRecord, saveRecord"} } from '../atproto/api.js';
import { TYPES, type AppRecord, type TypeKey } from '../atproto/types.js';
import { ${singleton ? "" : "createButton, "}fieldInput, missingRequired, showStatusIn, type FieldInput } from '../ui.js';

const KEY: TypeKey = ${lit(t.key)};

export function ${p.fn}(container: HTMLElement, ${singleton && fixed.length === 0 ? "_ctx" : "ctx"}: ViewContext): void {
  const info = TYPES[KEY];
${singleton && fixed.length === 0 ? "" : "  const opened = ctx.opened;\n"}
  // The record this form edits: ${singleton ? "the person's one record" : "the one the view is opened with"}, if any.
  let editing: AppRecord | null = ${singleton ? "storeManager.getRecords(KEY)[0] ?? null" : "opened && opened.key === KEY ? opened.record : null"};

  // Fields filled from the record the view is opened with.
  const fixed: Record<string, unknown> = {};
${fixedLines}

  const form = document.createElement('form');
  form.className = 'record-form';
  const fieldsEl = document.createElement('div');
  fieldsEl.className = 'form-fields';
  const status = document.createElement('div');
  status.className = 'status alert';
  status.setAttribute('role', 'status');
  status.hidden = true;

  let inputs: FieldInput[] = [];
  const build = (): void => {
    inputs = info.fields
      .filter((f) => !f.reserved && !(f.name in fixed))
      .map((f) => fieldInput(f, editing?.value[f.name]));
    fieldsEl.replaceChildren(...inputs.map((input) => input.element));
  };
  build();

  const buttons = document.createElement('div');
  buttons.className = 'form-buttons';
  const save = document.createElement('button');
  save.type = 'submit';
  save.className = 'btn';
  save.textContent = 'Save';
  buttons.appendChild(save);
${
  singleton
    ? ""
    : `  if (editing) {
    const record = editing;
    buttons.appendChild(
      createButton('Delete', 'danger', async () => {
        try {
          await deleteRecord(KEY, record.uri);
          storeManager.removeRecord(KEY, record.uri);
          history.back();
        } catch (error) {
          const errorMsg = error instanceof Error ? error.message : 'Unknown error';
          showStatusIn(status, \`Could not delete: \${errorMsg}\`, true);
        }
      }),
    );
  }
`
}
  form.append(fieldsEl, buttons, status);
  container.appendChild(form);

  form.addEventListener('submit', async (e: Event) => {
    e.preventDefault();
    try {
      const value: Record<string, unknown> = { ...(editing?.value ?? {}), ...fixed };
      for (const input of inputs) {
        const read = await input.read();
        if (read === undefined) delete value[input.field.name];
        else value[input.field.name] = read;
      }
      if (editing && info.editedMark) value[info.editedMark] = true;

      const missing = missingRequired(info.fields, value);
      if (missing) {
        showStatusIn(status, \`\${missing.label} is required.\`, true);
        return;
      }

      const saved = await saveRecord(KEY, value, editing?.uri);
      storeManager.putRecord(KEY, saved);
${
  singleton
    ? `      editing = saved;`
    : `      if (editing) {
        editing = saved;
      } else {
        build();
      }`
}
      showStatusIn(status, 'Saved.');
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : 'Unknown error';
      showStatusIn(status, \`Could not save: \${errorMsg}\`, true);
    }
  });
}
`;
}

// ── Detail ────────────────────────────────────────────────────────────

function detailTs(p: ComponentPlan): string {
  const t = p.types[0]!;
  const singleton = t.type.cardinality === "singleton";
  return `${header(p, "detail")}
${VIEW_CONTEXT}
import { storeManager } from '../store.js';
import { TYPES, type AppRecord, type TypeKey } from '../atproto/types.js';
import { emptyNote, recordFields, recordLabel } from '../ui.js';

const KEY: TypeKey = ${lit(t.key)};

export function ${p.fn}(container: HTMLElement, ctx: ViewContext): void {
  const info = TYPES[KEY];
  const draw = (): void => {
    // The record the view is opened with, ${singleton ? "or the person's one record" : "as last saved"}.
    const opened = ctx.opened && ctx.opened.key === KEY ? ctx.opened.record : null;
    const record: AppRecord | null = opened
      ? storeManager.getRecords(KEY).find((r) => r.uri === opened.uri) ?? opened
      : ${singleton ? "storeManager.getRecords(KEY)[0] ?? null" : "null"};
    if (!record) {
      container.replaceChildren(emptyNote());
      return;
    }
    const card = document.createElement('article');
    card.className = 'card record-detail';
    const top = document.createElement('header');
    const heading = document.createElement('h3');
    heading.textContent = recordLabel(info, record);
    top.appendChild(heading);
    const body = document.createElement('section');
    body.appendChild(recordFields(info, record));
    card.append(top, body);
    container.replaceChildren(card);
  };
  draw();
  ctx.onLeave(storeManager.subscribe(draw));
}
`;
}

// ── Image and gallery ─────────────────────────────────────────────────

/** The picture and caption field names, as the component's constants. */
function pictureConsts(p: ComponentPlan): string {
  const { imageField, captionField } = p.picture!;
  return `/** The field holding the picture. */
const IMAGE_FIELD = ${lit(imageField)};
/** The text field shown under it, if any. */
const CAPTION_FIELD: string | null = ${captionField !== undefined ? lit(captionField) : "null"};`;
}

/** An image: the picture of the record its view is opened with, large (build-log entry 64). */
function imageTs(p: ComponentPlan): string {
  const t = p.types[0]!;
  const singleton = t.type.cardinality === "singleton";
  return `${header(p, "image")}
${VIEW_CONTEXT}
import { storeManager } from '../store.js';
import { TYPES, type AppRecord, type TypeKey } from '../atproto/types.js';
import { emptyNote, recordFigure } from '../ui.js';

const KEY: TypeKey = ${lit(t.key)};
${pictureConsts(p)}

export function ${p.fn}(container: HTMLElement, ctx: ViewContext): void {
  const info = TYPES[KEY];
  const draw = (): void => {
    // The record the view is opened with, ${singleton ? "or the person's one record" : "as last saved"}.
    const opened = ctx.opened && ctx.opened.key === KEY ? ctx.opened.record : null;
    const record: AppRecord | null = opened
      ? storeManager.getRecords(KEY).find((r) => r.uri === opened.uri) ?? opened
      : ${singleton ? "storeManager.getRecords(KEY)[0] ?? null" : "null"};
    const figure = record ? recordFigure(info, record, IMAGE_FIELD, CAPTION_FIELD, 'record-image-large') : null;
    container.replaceChildren(figure ?? emptyNote());
  };
  draw();
  ctx.onLeave(storeManager.subscribe(draw));
}
`;
}

/** A gallery: every record's picture as a square in a grid, records with none left out (build-log entry 64). */
function galleryTs(plan: ProjectPlan, p: ComponentPlan): string {
  const opens = p.opensView;
  const uiNames = ["emptyNote", "recordFigure"];
  if (usesRefersTo(plan, p)) uiNames.push("refersTo");
  uiNames.push(...narrowedUi(p));
  const tile = opens
    ? `      const link = document.createElement('a');
      link.className = 'record-gallery-item';
      link.href = ctx.router.href(OPENS_VIEW, record);
      link.appendChild(figure);
      grid.appendChild(link);`
    : `      figure.classList.add('record-gallery-item');
      grid.appendChild(figure);`;
  return `${header(p, "gallery")}
${VIEW_CONTEXT}
import { storeManager } from '../store.js';
import { TYPES, type AppRecord, type TypeKey } from '../atproto/types.js';
import { ${uiNames.sort().join(", ")} } from '../ui.js';

interface Row {
  key: TypeKey;
  record: AppRecord;
}

${pictureConsts(p)}
${opens ? `\n/** The view a record opens in. */\nconst OPENS_VIEW = ${lit(opens)};\n` : ""}${searchConst(p)}
${recordsShownFn(plan, p)}

export function ${p.fn}(container: HTMLElement, ctx: ViewContext): void {
  const draw = (): void => {
${p.searched || p.filtered ? rowsLines(p, "container") + "\n" : ""}    const grid = document.createElement('div');
    grid.className = 'record-gallery';
    for (const { key, record } of ${p.searched || p.filtered ? "rows" : "recordsShown(ctx)"}) {
      const figure = recordFigure(TYPES[key], record, IMAGE_FIELD, CAPTION_FIELD, 'record-gallery-image');
      if (!figure) continue;
${tile}
    }
    container.replaceChildren(grid.childElementCount > 0 ? grid : ${p.searched || p.filtered ? `${narrowedNow(p)} ? noMatchesNote() : emptyNote()` : "emptyNote()"});
  };
  draw();
  ctx.onLeave(storeManager.subscribe(draw));${searchSubscribe(p)}
}
`;
}

// ── Calendar ──────────────────────────────────────────────────────────

/**
 * A calendar: the records of one data type on a month grid, each on the day of its date
 * field by the viewer's local time (build-log entry 68). It opens on the current month, with
 * Previous, Next and Today; a day lists its entries' labels, the first few then "+ N more",
 * which shows the rest. A month with no records says "Nothing this month."; on a narrow
 * screen the grid becomes a list of the days with records (`page.ts`).
 */
function calendarTs(plan: ProjectPlan, p: ComponentPlan): string {
  const opens = p.opensView;
  const { dateField, labelField } = p.calendar!;
  const uiNames = ["recordLabel"];
  if (usesRefersTo(plan, p)) uiNames.push("refersTo");
  uiNames.push(...narrowedUi(p));
  const narrowed = p.searched || p.filtered;
  const entry = opens
    ? `        const link = document.createElement('a');
        link.className = 'text-link';
        link.href = ctx.router.href(OPENS_VIEW, record);
        link.textContent = labelOf(key, record);
        item.appendChild(link);`
    : `        item.textContent = labelOf(key, record);`;
  const narrowing = narrowed
    ? `
${[
  p.searched ? "    const words = searchWords(SEARCH_TARGET);" : "",
  p.filtered ? "    const value = filterValue(FILTER_TARGET);" : "",
].filter((l) => l).join("\n")}
    const rows = inMonth.filter(({ ${p.searched ? "key, record" : "record"} }) => ${[
      p.searched ? "matchesSearch(TYPES[key], record, words)" : "",
      p.filtered ? "matchesFilter(record, FILTER_FIELD, value)" : "",
    ].filter((t) => t).join(" && ")});`
    : `
    const rows = inMonth;`;
  const empty = narrowed
    ? `inMonth.length > 0 ? noMatchesNote() : nothingNote()`
    : `nothingNote()`;
  return `${header(p, "calendar")}
${VIEW_CONTEXT}
import { storeManager } from '../store.js';
import { TYPES, type AppRecord, type TypeKey } from '../atproto/types.js';
import { ${uiNames.sort().join(", ")} } from '../ui.js';

interface Row {
  key: TypeKey;
  record: AppRecord;
}

/** The date field that puts each record on a day. */
const DATE_FIELD = ${lit(dateField)};
/** The text field each entry shows; null for the record's name. */
const LABEL_FIELD: string | null = ${labelField !== undefined ? lit(labelField) : "null"};
/** How many entries a day shows before "+ N more". */
const SHOWN_PER_DAY = 3;
${opens ? `\n/** The view a record opens in. */\nconst OPENS_VIEW = ${lit(opens)};\n` : ""}${searchConst(p)}
${recordsShownFn(plan, p)}

/** A record's date, or null when it has none. */
function dateOf(record: AppRecord): Date | null {
  const value = record.value[DATE_FIELD];
  if (typeof value !== 'string') return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** What an entry says: the label field, or the record's name. */
function labelOf(key: TypeKey, record: AppRecord): string {
  const value = LABEL_FIELD === null ? undefined : record.value[LABEL_FIELD];
  return typeof value === 'string' && value.trim() ? value : recordLabel(TYPES[key], record);
}

function nothingNote(): HTMLElement {
  const note = document.createElement('p');
  note.className = 'records-empty';
  note.textContent = 'Nothing this month.';
  return note;
}

function navButton(text: string, onClick: () => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn';
  button.dataset.variant = 'outline';
  button.dataset.size = 'sm';
  button.textContent = text;
  button.addEventListener('click', onClick);
  return button;
}

export function ${p.fn}(container: HTMLElement, ctx: ViewContext): void {
  const today = new Date();
  let year = today.getFullYear();
  let month = today.getMonth();
  /** The days, as "year-month-day", whose "+ N more" was pressed. */
  const expanded = new Set<string>();

  const title = document.createElement('h3');
  title.className = 'record-calendar-title';
  title.setAttribute('aria-live', 'polite');
  const go = (y: number, m: number): void => {
    const first = new Date(y, m, 1);
    year = first.getFullYear();
    month = first.getMonth();
    expanded.clear();
    draw();
  };
  const nav = document.createElement('div');
  nav.className = 'record-calendar-nav';
  nav.append(
    navButton('Previous', () => go(year, month - 1)),
    title,
    navButton('Next', () => go(year, month + 1)),
    navButton('Today', () => go(today.getFullYear(), today.getMonth())),
  );
  const body = document.createElement('div');
  container.replaceChildren(nav, body);

  const draw = (): void => {
    title.textContent = new Date(year, month, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    const dated: (Row & { at: Date })[] = [];
    for (const row of recordsShown(ctx)) {
      const at = dateOf(row.record);
      if (at && at.getFullYear() === year && at.getMonth() === month) dated.push({ ...row, at });
    }
    const inMonth = dated.sort((a, b) => a.at.getTime() - b.at.getTime());${narrowing}

    // The month's entries, by day of the month.
    const byDay = new Map<number, (Row & { at: Date })[]>();
    for (const row of rows) {
      const day = row.at.getDate();
      byDay.set(day, [...(byDay.get(day) ?? []), row]);
    }

    const weekdays = document.createElement('div');
    weekdays.className = 'record-calendar-weekdays';
    weekdays.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < 7; i++) {
      const name = document.createElement('span');
      // 4 January 1970 was a Sunday.
      name.textContent = new Date(1970, 0, 4 + i).toLocaleDateString('en-US', { weekday: 'short' });
      weekdays.appendChild(name);
    }

    const grid = document.createElement('ol');
    grid.className = 'record-calendar-grid';
    for (let i = new Date(year, month, 1).getDay(); i > 0; i--) {
      const pad = document.createElement('li');
      pad.className = 'record-calendar-pad';
      pad.setAttribute('aria-hidden', 'true');
      grid.appendChild(pad);
    }
    const days = new Date(year, month + 1, 0).getDate();
    for (let day = 1; day <= days; day++) {
      const date = new Date(year, month, day);
      const cell = document.createElement('li');
      cell.className = 'record-calendar-day';
      if (date.toDateString() === today.toDateString()) {
        cell.classList.add('is-today');
        cell.setAttribute('aria-current', 'date');
      }
      const number = document.createElement('span');
      number.className = 'record-calendar-number';
      number.setAttribute('aria-hidden', 'true');
      number.textContent = String(day);
      const full = document.createElement('span');
      full.className = 'record-calendar-full';
      full.textContent = date.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
      cell.append(number, full);

      const entries = byDay.get(day) ?? [];
      if (entries.length > 0) {
        cell.classList.add('has-entries');
        const dayKey = \`\${year}-\${month}-\${day}\`;
        const shown = expanded.has(dayKey) || entries.length <= SHOWN_PER_DAY ? entries : entries.slice(0, SHOWN_PER_DAY);
        const list = document.createElement('ul');
        list.className = 'record-calendar-entries';
        for (const { key, record } of shown) {
          const item = document.createElement('li');
${entry}
          list.appendChild(item);
        }
        if (shown.length < entries.length) {
          const item = document.createElement('li');
          const more = document.createElement('button');
          more.type = 'button';
          more.className = 'record-calendar-more';
          more.textContent = \`+ \${entries.length - shown.length} more\`;
          more.addEventListener('click', () => {
            expanded.add(dayKey);
            draw();
          });
          item.appendChild(more);
          list.appendChild(item);
        }
        cell.appendChild(list);
      }
      grid.appendChild(cell);
    }

    if (rows.length === 0) body.replaceChildren(${empty}, weekdays, grid);
    else body.replaceChildren(weekdays, grid);
  };
  draw();
  ctx.onLeave(storeManager.subscribe(draw));${searchSubscribe(p)}
}
`;
}

// ── Search box ────────────────────────────────────────────────────────

/**
 * A search box: a text box whose words narrow the list, table, gallery, checklist or calendar it is
 * linked to (ruled 2026-12-05). Each visit starts with the box empty and every record shown.
 */
function searchTs(p: ComponentPlan): string {
  const { target, targetName } = p.search!;
  return `${header(p, "search box")}
${VIEW_CONTEXT}
import { setSearch } from '../ui.js';

/** The id of the component the words narrow. */
const TARGET = ${lit(target)};

export function ${p.fn}(container: HTMLElement, ctx: ViewContext): void {
  const box = document.createElement('input');
  box.type = 'search';
  box.className = 'input record-search';
  box.placeholder = 'Search';
  box.setAttribute('aria-label', ${lit(`Search ${targetName}`)});
  box.addEventListener('input', () => setSearch(TARGET, box.value));
  container.replaceChildren(box);
  setSearch(TARGET, '');
  ctx.onLeave(() => setSearch(TARGET, ''));
}
`;
}

// ── Inlay ─────────────────────────────────────────────────────────────

/**
 * A compiled Inlay component: its template filled from the record the view is opened with, or
 * the person's one record of a type they keep one of; from no record when it shows none.
 */
function inlayComponentTs(p: ComponentPlan): string {
  const inlay = p.inlay!;
  const t = p.types[0];
  const head = `${header(p, `Inlay component (${comment(p.component.inlayComponentRef ?? "")})`)}
${VIEW_CONTEXT}
import { renderInlay } from '../inlay.js';
`;
  const consts = `/** The component's template, compiled from its Inlay definition. */
const TEMPLATE = ${lit(inlay.html)};
/** The prop that receives the record's address. */
const VIEW_PROP: string | null = ${JSON.stringify(inlay.viewProp)};
`;
  if (!t) {
    return `${head}
${consts}
export function ${p.fn}(container: HTMLElement, _ctx: ViewContext): void {
  renderInlay(container, TEMPLATE, null, VIEW_PROP);
}
`;
  }
  const singleton = t.type.cardinality === "singleton";
  return `${head}import { storeManager } from '../store.js';
import type { AppRecord, TypeKey } from '../atproto/types.js';
import { emptyNote } from '../ui.js';

const KEY: TypeKey = ${lit(t.key)};
${consts}
export function ${p.fn}(container: HTMLElement, ctx: ViewContext): void {
  const draw = (): void => {
    // The record the view is opened with, ${singleton ? "or the person's one record" : "as last saved"}.
    const opened = ctx.opened && ctx.opened.key === KEY ? ctx.opened.record : null;
    const record: AppRecord | null = opened
      ? storeManager.getRecords(KEY).find((r) => r.uri === opened.uri) ?? opened
      : ${singleton ? "storeManager.getRecords(KEY)[0] ?? null" : "null"};
    if (!record) {
      container.classList.remove('inlay-root');
      container.replaceChildren(emptyNote());
      return;
    }
    renderInlay(container, TEMPLATE, record, VIEW_PROP);
  };
  draw();
  ctx.onLeave(storeManager.subscribe(draw));
}
`;
}

// ── Navigation ────────────────────────────────────────────────────────

function viewTitle(plan: ProjectPlan, viewId: string): string {
  return plan.views.find((v) => v.view.id === viewId)?.title ?? viewId;
}

function menuTs(plan: ProjectPlan, p: ComponentPlan): string {
  const nav = p.nav?.navControlType === "menu" ? p.nav : undefined;
  const ids = nav ? nav.items.map((i) => i.viewId) : (p.component.bindings.viewIds ?? plan.views.map((v) => v.view.id));
  const items = ids
    .filter((id) => plan.views.some((v) => v.view.id === id))
    .map((id) => ({ viewId: id, label: nav?.items.find((i) => i.viewId === id)?.label ?? viewTitle(plan, id) }));
  const visibleOn = nav?.menuVisibleOn ?? null;
  return `${header(p, "menu")}
${VIEW_CONTEXT}

const ITEMS = ${json(items)};

/** The views that show the menu; all of them when null. */
const VISIBLE_ON: string[] | null = ${json(visibleOn)};

export function ${p.fn}(container: HTMLElement, ctx: ViewContext): void {
  if (VISIBLE_ON && !VISIBLE_ON.includes(ctx.viewId)) return;

  const nav = document.createElement('nav');
  nav.setAttribute('aria-label', ${lit(shortName(p.component.name))});
  const list = document.createElement('ul');
  list.className = 'nav-menu';

  ITEMS.forEach((item) => {
    const entry = document.createElement('li');
    const link = document.createElement('a');
    link.href = ctx.router.href(item.viewId);
    link.className = 'btn nav-menu-item';
    link.dataset.variant = 'ghost';
    link.textContent = item.label;
    if (item.viewId === ctx.viewId) {
      link.setAttribute('aria-current', 'page');
      link.dataset.variant = 'secondary';
    }
    entry.appendChild(link);
    list.appendChild(entry);
  });

  nav.appendChild(list);
  container.appendChild(nav);
}
`;
}

function forwardBackTs(plan: ProjectPlan, p: ComponentPlan): string {
  const nav = p.nav?.navControlType === "forward-back" ? p.nav : undefined;
  const order = (nav?.pageOrder ?? p.component.bindings.viewIds ?? plan.views.map((v) => v.view.id)).filter((id) =>
    plan.views.some((v) => v.view.id === id),
  );
  return `${header(p, "forward-back")}
${VIEW_CONTEXT}

/** The views in sequence. */
const PAGE_ORDER: string[] = ${json(order)};
const PREV_LABEL = ${lit(nav?.prevLabel ?? "Back")};
const NEXT_LABEL = ${lit(nav?.nextLabel ?? "Next")};

export function ${p.fn}(container: HTMLElement, ctx: ViewContext): void {
  const at = PAGE_ORDER.indexOf(ctx.viewId);
  if (at < 0) return;

  const nav = document.createElement('nav');
  nav.className = 'nav-steps';
  nav.setAttribute('aria-label', ${lit(shortName(p.component.name))});

  const step = (viewId: string | undefined, label: string): HTMLElement => {
    if (!viewId) return document.createElement('span');
    const link = document.createElement('a');
    link.href = ctx.router.href(viewId);
    link.className = 'btn nav-menu-item';
    link.dataset.variant = 'secondary';
    link.textContent = label;
    return link;
  };
  nav.append(step(PAGE_ORDER[at - 1], PREV_LABEL), step(PAGE_ORDER[at + 1], NEXT_LABEL));
  container.appendChild(nav);
}
`;
}

function directTs(plan: ProjectPlan, p: ComponentPlan): string {
  const nav = p.nav?.navControlType === "direct" ? p.nav : undefined;
  const links = (nav?.links ?? [])
    .filter((l) => plan.views.some((v) => v.view.id === l.toViewId))
    .map((l) => ({ fromViewId: l.fromViewId, toViewId: l.toViewId, label: l.label ?? viewTitle(plan, l.toViewId) }));
  return `${header(p, "direct links")}
${VIEW_CONTEXT}

const LINKS = ${json(links)};

export function ${p.fn}(container: HTMLElement, ctx: ViewContext): void {
  const here = LINKS.filter((link) => link.fromViewId === ctx.viewId);
  if (here.length === 0) return;

  const nav = document.createElement('nav');
  nav.setAttribute('aria-label', ${lit(shortName(p.component.name))});
  const list = document.createElement('ul');
  list.className = 'nav-menu';
  for (const link of here) {
    const entry = document.createElement('li');
    const a = document.createElement('a');
    a.href = ctx.router.href(link.toViewId);
    a.className = 'btn nav-menu-item';
    a.dataset.variant = 'ghost';
    a.textContent = link.label;
    entry.appendChild(a);
    list.appendChild(entry);
  }
  nav.appendChild(list);
  container.appendChild(nav);
}
`;
}

// ── Content ───────────────────────────────────────────────────────────

function textTs(p: ComponentPlan): string {
  const nodes: ContentNode[] = p.component.contentNodes ?? [];
  return `${header(p, "content")}
${VIEW_CONTEXT}

type ContentNode =
  | { type: 'heading' | 'paragraph' | 'caption' | 'infoBox' | 'banner'; text: string }
  | { type: 'image'; src: string; alt?: string }
  | { type: 'external-media'; src: string; mediaKind: 'video' | 'audio'; title?: string };

const NODES: ContentNode[] = ${json(nodes)};

export function ${p.fn}(container: HTMLElement, _ctx: ViewContext): void {
  for (const node of NODES) {
    switch (node.type) {
      case 'heading': {
        const el = document.createElement('h3');
        el.textContent = node.text;
        container.appendChild(el);
        break;
      }
      case 'image': {
        const img = document.createElement('img');
        img.className = 'content-image';
        img.src = node.src;
        img.alt = node.alt ?? '';
        container.appendChild(img);
        break;
      }
      case 'external-media': {
        const media = document.createElement(node.mediaKind);
        media.src = node.src;
        media.controls = true;
        if (node.title) media.title = node.title;
        const link = document.createElement('a');
        link.href = node.src;
        link.textContent = node.title ?? node.src;
        media.appendChild(link);
        container.appendChild(media);
        break;
      }
      default: {
        const el = document.createElement(node.type === 'paragraph' ? 'p' : 'div');
        if (node.type === 'infoBox') el.className = 'content-info-box alert';
        else if (node.type === 'banner') el.className = 'content-banner alert';
        else if (node.type !== 'paragraph') el.className = \`content-\${node.type}\`;
        el.textContent = node.text;
        container.appendChild(el);
      }
    }
  }
}
`;
}

// ── Group and placeholder ─────────────────────────────────────────────

function groupTs(plan: ProjectPlan, p: ComponentPlan): string {
  const { imports, list } = childImports(plan, p);
  return `${header(p, "component group")}
${VIEW_CONTEXT}
import { renderPart, type RenderPart } from '../ui.js';
${imports}

/** The group's children, in order. */
const CHILDREN: RenderPart[] = [${list}];

export function ${p.fn}(container: HTMLElement, ctx: ViewContext): void {
  for (const render of CHILDREN) renderPart(container, render, ctx);
}
`;
}

function placeholderTs(plan: ProjectPlan, p: ComponentPlan): string {
  const { imports, list } = childImports(plan, p);
  const hasChildren = list.length > 0;
  return `${header(p, "placeholder")}
${VIEW_CONTEXT}
import { renderPlaceholder${hasChildren ? ", renderPart, type RenderPart" : ""} } from '../ui.js';
${imports}
${hasChildren ? `\n/** The components placed in it, in order. */\nconst CHILDREN: RenderPart[] = [${list}];\n` : ""}
export function ${p.fn}(container: HTMLElement, ${hasChildren ? "ctx" : "_ctx"}: ViewContext): void {
  renderPlaceholder(container, ${lit(shortName(p.component.name))}, ${lit(p.note ?? "")});
${hasChildren ? "  for (const render of CHILDREN) renderPart(container, render, ctx);\n" : ""}}
`;
}

// ── Filter ────────────────────────────────────────────────────────────

/**
 * A filter: a row of buttons, "All" and then each value of a choice field, that narrows the
 * list, table, gallery, checklist or calendar it is linked to (ruled 2026-12-06). Each visit starts on
 * "All", every record shown.
 */
function filterTs(p: ComponentPlan): string {
  const { target, targetName, field, values } = p.filter!;
  return `${header(p, "filter")}
${VIEW_CONTEXT}
import { setFilter } from '../ui.js';

/** The id of the component the value picked narrows. */
const TARGET = ${lit(target)};

/** The values to pick from: the choice field's, in order. */
const VALUES: string[] = ${json(values)};

export function ${p.fn}(container: HTMLElement, ctx: ViewContext): void {
  const group = document.createElement('div');
  group.className = 'record-filter';
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', ${lit(`Filter ${targetName} by ${field}`)});
  const buttons: HTMLButtonElement[] = [];
  const pick = (value: string | null, picked: HTMLButtonElement): void => {
    for (const button of buttons) {
      const on = button === picked;
      button.setAttribute('aria-pressed', String(on));
      button.dataset.variant = on ? 'primary' : 'outline';
    }
    setFilter(TARGET, value);
  };
  for (const value of [null, ...VALUES]) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn';
    button.dataset.size = 'sm';
    button.textContent = value ?? 'All';
    button.addEventListener('click', () => pick(value, button));
    buttons.push(button);
  }
  group.replaceChildren(...buttons);
  container.replaceChildren(group);
  pick(null, buttons[0]!);
  ctx.onLeave(() => setFilter(TARGET, null));
}
`;
}
