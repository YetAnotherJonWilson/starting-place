/**
 * The generate dialog (`builder/ui-spec.md` § 1 items 11 and 13, § 3 item 7, § 6 item 15, in
 * appspec-design). Drawn in `mockups/ui-22-library-contents.html` scene 4 (the first screen),
 * `mockups/ui-27-generate-dialog.html` scenes 1 to 4, 6 and 8, and the Update form and the
 * breaking-records warning of `mockups/ui-02-incomplete.html`; its words come from
 * `src/templates/generate-words.ts`.
 *
 * The first screen asks the description and the author (the signed-in handle to start), and
 * ticks deploy (on) and the download (off); the list of what will happen is the confirm, and
 * for an app built before it warns of a change that breaks records already written. For a
 * person not signed in deploy is grayed out with its reason, the download ticked and fixed,
 * the list giving the placeholder names, and Generate closes the dialog to the download.
 * Otherwise the start button turns the list into steps run one at a time (`./generate-run.ts`),
 * with "Stop generating" the only button while it runs; at the end Close, with Retry after a
 * failure and "Continue generating" after a stop. The ticks start fresh each time the dialog
 * opens; the description and author typed are kept while the app stays open.
 *
 * Stage 4 runs publish, build, deploy and download only (`notes/build-log.md` entry 40
 * point 1). The build step makes the source project (G1) and the copy the deploy sends
 * (`buildFiles`); the network side is the worker's routes (`../net/generate.ts`), or the fake
 * repo's switches in the browser tests.
 */

import { GENERATE_DIALOG_WORDS as W } from "../templates/generate-words";
import type { AppSpec } from "../types/appspec";
import { fakeDeployer, fakeInstalled, fakeLimitMs, fakePublisher } from "../net/fake";
import { appHost, appLabel, currentAddress } from "../net/app-address";
import { PAGE_STAGE } from "../net/environment";
import { createDeployer, createPublisher, type Deployer, type Publisher, type StepResult } from "../net/generate";
import { breakingChanges } from "../generator/breaking";
import type { GeneratedFile } from "../generator/files";
import { newLexicons, type Naming } from "../generator/names";
import { appScope, generateProject } from "../generator/project";
import { deployedCopy } from "../generator/deployed";
import type { Account } from "../net/auth";
import { pageAccount } from "./account";
import { drawSegment } from "./placeholder";
import { element, newId } from "./controls/dom";
import { alreadyPublished, appOpenedCount, lastGenerated, notePublished, sameText, setGenerated } from "./generated";
import { GenerateRun, LIMITS, type Lexicon, type Limits, type Step, type StepState } from "./generate-run";
import { currentSaver } from "./saving";
import type { BrowserSession } from "./session";
import { slugOf } from "./slug";
import { downloadZip } from "./zip";

/** The time limits: the build's, or one a test set on the fake. */
function limits(): Limits {
  const ms = fakeLimitMs();
  return ms === undefined ? LIMITS : { lexicon: ms, build: ms, deploy: ms, download: ms };
}

/** The words for a signed-in account that can't get the worker's tokens (only a test account lacks them). */
const NO_TOKENS = "The wizard couldn't confirm who you are. Sign out, sign in again, then retry.";

/** The fake repo's publish and deploy switches in the browser tests; the worker's routes on a real sign-in. */
function network(account: Account): { publisher: Publisher; deployer: Deployer } {
  if (fakeInstalled()) return { publisher: fakePublisher(), deployer: fakeDeployer() };
  const tokens = account.tokens;
  if (tokens === undefined) {
    const refused = async (): Promise<StepResult<never>> => ({ ok: false, reason: NO_TOKENS });
    return { publisher: { publish: refused }, deployer: { deploy: refused } };
  }
  const deployer = createDeployer(tokens, location.origin);
  return {
    publisher: createPublisher(tokens, location.origin),
    deployer: {
      // The worker answers with the whole URL; the dialog, the card and the record keep the address as drawn, the host.
      async deploy(appId, slug, files, scope) {
        const got = await deployer.deploy(appId, slug, files, scope);
        return got.ok ? { ok: true, value: { address: shownAddress(got.value.address) } } : got;
      },
    },
  };
}

/** `https://plans--alice.starting.place/` as drawn: `plans--alice.starting.place`. */
export function shownAddress(url: string): string {
  return url.replace(/^[a-z]+:\/\//i, "").replace(/\/+$/, "");
}

/** Who names the app's new types: the signed-in handle, or the placeholder segment kept in the document. */
export function namingOf(spec: AppSpec, account: Account | undefined): Naming {
  if (account !== undefined) return { handle: account.handle };
  const placeholder = spec.app.unpublishedSegment;
  return placeholder !== undefined ? { placeholder } : {};
}

/**
 * The build step's files: the source project, which the download packs, and its deployed copy
 * (types stripped, the import map), which the deploy sends. The Inlay components' definitions
 * are fetched first, from the references in the AppSpec. `wizardOrigin` is where the deployed
 * copy loads its libraries from, this page's origin.
 */
export async function buildFiles(spec: AppSpec, naming: Naming, wizardOrigin: string): Promise<{ source: GeneratedFile[]; deployed: GeneratedFile[] }> {
  const source = await generateProject(spec, naming);
  return { source, deployed: await deployedCopy(source, wizardOrigin) };
}

const MARK: Record<StepState, string> = { done: "✓", fail: "!", stop: "■", run: "", todo: "" };

/** Everything the first screen is drawn from, worked out as the dialog opens. */
interface Ask {
  spec: AppSpec;
  name: string;
  signedIn: boolean;
  naming: Naming;
  update: boolean;
  /** Lexicons to publish, and the names already published. */
  toPublish: { nsid: string; doc: object }[];
  already: string[];
  /** The placeholder names of a person not signed in. */
  placeholders: string[];
  address: string;
  /** Whether the app has an address now, so a deploy replaces what is there. */
  replacing: boolean;
  breaking: string[];
}

export class GenerateDialog {
  readonly dialog: HTMLDialogElement;
  private readonly heading: HTMLHeadingElement;
  private readonly body: HTMLElement;
  /** The bottom row, drawn again only when its buttons change, so focus on one is not lost. */
  private row: HTMLElement;
  private rowKey = "";
  private readonly status: HTMLElement;
  private run: GenerateRun | undefined;
  private ask: Ask | undefined;
  /** The description and author last typed, kept while the app stays open. */
  private typed: { description: string; author: string; app: number } | undefined;

  constructor(
    private readonly session: BrowserSession,
    private readonly closed: () => void,
  ) {
    this.dialog = element("dialog", "generate-dialog");
    this.heading = element("h2", "generate-title");
    this.heading.id = newId("generate-title");
    this.heading.tabIndex = -1;
    this.dialog.setAttribute("aria-labelledby", this.heading.id);
    this.body = element("div", "generate-body");
    this.row = element("div", "generate-row");
    this.status = element("p", "visually-hidden");
    this.status.setAttribute("aria-live", "polite");
    this.dialog.append(this.heading, this.body, this.row, this.status);
    this.dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      // While the run goes on there is no Close (§ 1 item 11).
      if (this.run?.phase !== "running") this.close();
    });
    document.body.append(this.dialog);
  }

  /** The description and author typed for the app open now; nothing typed for another carries over. */
  private kept(): { description: string; author: string } | undefined {
    return this.typed?.app === appOpenedCount() ? this.typed : undefined;
  }

  /** The bottom row's buttons, after a spacer; drawn again only when they change. */
  private setRow(buttons: [label: string, className: string, act: () => void][]): void {
    const key = buttons.map((b) => b[0]).join("|");
    if (key === this.rowKey) {
      // The same buttons: each keeps its element, only what it does is new.
      [...this.row.querySelectorAll("button")].forEach((b, i) => (b.onclick = buttons[i]![2]));
      return;
    }
    this.rowKey = key;
    const made = buttons.map(([label, className, act]) => {
      const b = element("button", className, label);
      b.type = "button";
      b.onclick = act;
      return b;
    });
    this.row.replaceChildren(element("span", "generate-spacer"), ...made);
  }

  /** Opens on the first screen, asked afresh. */
  open(): void {
    this.run = undefined;
    const account = pageAccount();
    // A person not signed in names new types from the app's placeholder; one opened without it gets it now.
    if (account === undefined) this.session.keepPlaceholder(() => drawSegment());
    const spec = this.session.emit();
    const last = lastGenerated();
    const naming = namingOf(spec, account);
    const lastNaming = last?.naming ?? naming;
    const lexicons = newLexicons(spec, naming);
    const lastDocs = new Map(last === undefined ? [] : newLexicons(last.spec, lastNaming).map((l) => [l.nsid, sameText(l.doc)] as const));
    const signedIn = account !== undefined;
    const isAlready = (l: { nsid: string; doc: object }): boolean => alreadyPublished(l.nsid, l.doc, lastDocs);
    const slug = slugOf(spec.app.name);
    // An address of the first kind (`starting.place/apps/…`) no longer serves the app, so it is not shown.
    const address = currentAddress(last?.address);
    this.ask = {
      spec,
      name: spec.app.name,
      signedIn,
      naming,
      update: last !== undefined,
      toPublish: signedIn ? lexicons.filter((l) => !isAlready(l)) : [],
      already: signedIn ? lexicons.filter(isAlready).map((l) => l.nsid) : [],
      placeholders: signedIn ? [] : lexicons.map((l) => l.nsid),
      // The address the worker gives a first deploy, unless the name is another account's (entry 54).
      address: address ?? appHost(appLabel(slug, account?.handle ?? "", "", PAGE_STAGE), location.host),
      replacing: address !== undefined,
      breaking: last === undefined ? [] : breakingChanges(spec, last.spec, naming, lastNaming).map((b) => b.sentence),
    };
    this.drawAsk(account?.handle);
    if (!this.dialog.open) this.dialog.showModal();
    this.body.querySelector<HTMLElement>("textarea")?.focus();
  }

  private close(): void {
    this.run = undefined;
    if (this.dialog.open) this.dialog.close();
    this.closed();
  }

  // ---- the first screen ----

  private drawAsk(handle: string | undefined): void {
    const a = this.ask!;
    this.dialog.dataset.screen = "ask";
    this.heading.textContent = W.title(a.name, a.update);
    const kept = this.kept();
    const description = this.field(W.description, "textarea", kept?.description ?? lastGenerated()?.spec.app.description ?? a.spec.app.description ?? "");
    const author = this.field(W.author, "input", kept?.author ?? (handle !== undefined ? `@${handle}` : ""));

    const extras = element("div", "generate-extras");
    const deploy = this.tick(W.deploy, a.signedIn, !a.signedIn ? { why: W.needsSignIn } : { meta: a.address });
    const download = this.tick(W.download, !a.signedIn, !a.signedIn ? { fixed: W.downloadFixed } : {});
    extras.append(deploy.row, download.row);

    const what = element("div", "generate-what");
    const whatHead = element("h3", "generate-what-head", W.whatWillHappen);
    whatHead.id = newId("generate-what");
    const list = element("ol", "generate-what-list");
    list.setAttribute("aria-labelledby", whatHead.id);
    what.append(whatHead, list);
    const drawList = (): void => list.replaceChildren(...this.whatLines(deploy.input.checked, download.input.checked));
    deploy.input.addEventListener("change", drawList);
    download.input.addEventListener("change", drawList);
    drawList();

    const parts: HTMLElement[] = [description.row, author.row, extras, what];
    if (a.breaking.length > 0) parts.push(this.warning(a.breaking));

    this.body.replaceChildren(...parts);
    this.setRow([
      [W.cancel, "button", () => this.close()],
      [
        W.start(a.update),
        "button primary",
        () => {
          this.typed = { description: description.input.value.trim(), author: author.input.value.trim(), app: appOpenedCount() };
          this.start(deploy.input.checked, download.input.checked);
        },
      ],
    ]);
  }

  /** The list of what will happen, one sentence per step (ui-22 scene 4, ui-27 scenes 3 and 6). */
  private whatLines(deploy: boolean, download: boolean): HTMLElement[] {
    const a = this.ask!;
    const lines: HTMLElement[] = [];
    if (a.signedIn && a.toPublish.length > 0) {
      const li = element("li", undefined, W.willPublish(a.toPublish.length));
      a.toPublish.forEach((l, i) => li.append(...(i > 0 ? [", "] : []), element("code", undefined, l.nsid)));
      if (a.already.length > 0) li.append(this.small(W.alreadyPublished, a.already));
      lines.push(li);
    }
    if (!a.signedIn && a.placeholders.length > 0) {
      const li = element("li", undefined, W.notPublished(a.placeholders.length));
      for (const nsid of a.placeholders) li.append(element("code", "generate-code-line", nsid));
      li.append(element("small", undefined, W.notPublishedMore));
      lines.push(li);
    }
    lines.push(element("li", undefined, W.willBuild));
    if (deploy) lines.push(element("li", undefined, W.willDeploy(a.replacing)));
    if (download) {
      const li = element("li", undefined, W.willDownload);
      li.append(element("code", undefined, `${slugOf(a.name)}.zip`));
      lines.push(li);
    }
    return lines;
  }

  private small(lead: string, names: string[]): HTMLElement {
    const small = element("small", undefined, lead);
    names.forEach((n, i) => small.append(...(i > 0 ? [", "] : []), element("code", undefined, n)));
    return small;
  }

  /** The breaking-records warning, a box above the buttons (ui-02). */
  private warning(sentences: string[]): HTMLElement {
    const box = element("div", "generate-warning");
    box.setAttribute("role", "note");
    box.append(element("strong", "generate-warning-head", W.breakingTitle));
    for (const s of sentences) box.append(element("p", undefined, s));
    const ways = element("ul");
    ways.append(element("li", undefined, W.breakingBack), element("li", undefined, W.breakingAnyway));
    box.append(ways);
    return box;
  }

  private field(label: string, tag: "input" | "textarea", value: string): { row: HTMLElement; input: HTMLInputElement | HTMLTextAreaElement } {
    const row = element("div", "generate-field");
    const input = element(tag, "generate-input");
    input.id = newId("generate-field");
    if (input instanceof HTMLInputElement) input.type = "text";
    else input.rows = 2;
    input.value = value;
    const l = element("label", undefined, label);
    l.htmlFor = input.id;
    row.append(l, input);
    return { row, input };
  }

  /**
   * One extra's tick. Grayed out with its reason on hover or focus (§ 1 item 21), or ticked and
   * fixed: the box stays in the tab order, its state cannot change, and it says why.
   */
  private tick(label: string, on: boolean, how: { meta?: string; why?: string; fixed?: string }): { row: HTMLElement; input: HTMLInputElement } {
    const row = element("div", "generate-tick");
    const input = element("input");
    input.type = "checkbox";
    input.id = newId("generate-tick");
    input.checked = on;
    const l = element("label", "generate-tick-label", label);
    l.htmlFor = input.id;
    row.append(input, l);
    const note = how.why ?? how.fixed ?? how.meta;
    if (note !== undefined) {
      const meta = element("span", how.why !== undefined ? "generate-why" : "generate-meta", note);
      meta.id = newId("generate-note");
      input.setAttribute("aria-describedby", meta.id);
      row.append(meta);
    }
    if (how.why !== undefined || how.fixed !== undefined) {
      row.dataset.state = how.why !== undefined ? "off" : "fixed";
      input.setAttribute("aria-disabled", "true");
      input.addEventListener("click", (event) => event.preventDefault());
    }
    return { row, input };
  }

  // ---- the run ----

  private start(deploy: boolean, download: boolean): void {
    const a = this.ask!;
    const typed = this.kept()!;
    const spec = this.session.emit(typed.author !== "" ? typed.author : undefined, typed.description);
    const slug = slugOf(spec.app.name);
    const write = (address?: string): void => {
      const last = lastGenerated();
      const kept = address ?? currentAddress(last?.address);
      setGenerated({
        spec,
        at: new Date().toISOString(),
        published: a.signedIn ? newLexicons(spec, a.naming).map((l) => l.nsid) : [],
        naming: a.naming,
        ...(kept !== undefined ? { address: kept } : {}),
      });
    };
    const account = pageAccount();
    if (account === undefined) {
      // Scene 3: Generate closes the dialog to the browser's download, with no progress screen.
      write();
      this.close();
      void generateProject(spec, a.naming).then((files) => downloadZip(files, `${slug}.zip`));
      return;
    }
    const { publisher, deployer } = network(account);
    const run = new GenerateRun(
      { lexicons: a.toPublish, deploy, download },
      {
        publisher,
        deployer,
        build: () => buildFiles(spec, a.naming, location.origin),
        download: (files) => downloadZip(files, `${slug}.zip`),
        appId: () => currentSaver()?.recordKey ?? "",
        slug,
        scope: appScope(spec, a.naming),
        limits: limits(),
        published: notePublished,
        built: () => write(),
        deployed: (address) => write(address),
      },
      () => this.drawRun(run),
    );
    this.run = run;
    this.dialog.dataset.screen = "run";
    this.heading.textContent = W.running(a.name, a.update);
    this.drawRun(run);
    this.heading.focus();
    void this.go(run);
  }

  private async go(run: GenerateRun): Promise<void> {
    await run.run();
    if (this.run !== run) return;
    this.drawRun(run);
    (this.row.querySelector<HTMLElement>(".button.primary") ?? this.row.querySelector<HTMLElement>(".button"))?.focus();
  }

  /** The step list and what goes with the phase: the lead, the result, the bottom row. */
  private drawRun(run: GenerateRun): void {
    if (this.run !== run) return;
    const a = this.ask!;
    const deployStep = run.step("deploy");
    this.heading.textContent =
      run.phase === "running" ? W.running(a.name, a.update)
      : run.phase === "done" ? W.done(a.name, a.update)
      : run.phase === "stopped" ? W.stopped(a.name, a.update)
      : run.isBuilt && deployStep?.state === "fail" ? W.builtNotDeployed(a.name, a.update)
      : W.failed(a.name, a.update);
    const parts: HTMLElement[] = [];
    if (run.phase === "running") parts.push(element("p", "generate-lead", W.runningLead));
    const list = element("ul", "generate-steps");
    list.setAttribute("role", "list");
    for (const step of run.steps) list.append(this.stepRow(run, step));
    parts.push(list);
    if (run.phase === "done" && run.address !== undefined) parts.push(this.result(run.address));
    this.body.replaceChildren(...parts);
    if (run.phase === "running") this.setRow([[W.stop(a.update), "button", () => run.stop()]]);
    else {
      this.setRow([
        [W.close, "button", () => this.close()],
        ...(run.phase === "failed" ? [[W.retry, "button primary", () => this.again(run)] as [string, string, () => void]] : []),
        ...(run.phase === "stopped" ? [[W.continue(a.update), "button primary", () => this.again(run)] as [string, string, () => void]] : []),
      ]);
    }
    const running = run.steps.find((s) => s.state === "run");
    this.status.textContent = running !== undefined ? this.label(running, run) : this.heading.textContent ?? "";
  }

  private again(run: GenerateRun): void {
    this.dialog.dataset.screen = "run";
    this.heading.focus();
    void this.go(run);
  }

  private label(step: Step, run: GenerateRun): string {
    const a = this.ask!;
    switch (step.kind) {
      case "publish":
        return W.publishStep(run.lexicons.length);
      case "build":
        return W.buildStep;
      case "deploy":
        return W.deployStep(a.replacing);
      case "download":
        return W.downloadStep;
    }
  }

  private stepRow(run: GenerateRun, step: Step): HTMLElement {
    const li = element("li", "generate-step");
    li.dataset.state = step.state;
    const mark = element("span", "generate-mark", MARK[step.state]);
    mark.setAttribute("aria-hidden", "true");
    const label = element("span", "generate-step-label", this.label(step, run));
    label.append(element("span", "visually-hidden", `, ${W.stepState[step.state]}`));
    li.append(mark, label);
    const more = element("div", "generate-more");
    if (step.kind === "publish") {
      for (const l of run.lexicons) more.append(this.lexiconRow(l));
      if (this.ask!.already.length > 0) more.append(this.note(W.alreadyPublished, this.ask!.already));
    }
    const publishedBefore = run.lexicons.filter((l) => l.state === "done").length;
    if (step.state === "fail" && step.failure !== undefined) more.append(this.failure(run, step, publishedBefore));
    if (step.state === "stop") more.append(element("p", "generate-note", W.stoppedNote(publishedBefore, step.kind === "publish")));
    if (more.childElementCount > 0) li.append(more);
    return li;
  }

  private lexiconRow(l: Lexicon): HTMLElement {
    const row = element("div", "generate-lexicon");
    row.dataset.state = l.state;
    const mark = element("span", "generate-mark", MARK[l.state]);
    mark.setAttribute("aria-hidden", "true");
    const text = element("span");
    text.append(element("code", undefined, l.nsid));
    const said = W.lexiconState[l.state];
    if (said !== "") text.append(` · ${said}`);
    row.append(mark, text);
    return row;
  }

  private note(lead: string, names: string[]): HTMLElement {
    const p = element("p", "generate-note", lead);
    names.forEach((n, i) => p.append(...(i > 0 ? [", "] : []), element("code", undefined, n)));
    return p;
  }

  /** The failure block under the step, mockup 11's: what happened, what stands and what Retry does, the reason as returned. */
  private failure(run: GenerateRun, step: Step, publishedBefore: number): HTMLElement {
    const a = this.ask!;
    const f = step.failure!;
    const block = element("div", "card-failure");
    const head =
      step.kind === "publish" ? W.failHead.publish(f.nsid ?? "", f.slow)
      : step.kind === "build" ? W.failHead.build(a.name, f.slow)
      : step.kind === "deploy" ? W.failHead.deploy(a.name, f.slow)
      : W.failHead.download(a.name, f.slow);
    const body =
      step.kind === "publish" || step.kind === "build" ? W.failBody.beforeBuild(publishedBefore, step.kind === "publish")
      : step.kind === "deploy" ? W.failBody.deploy(run.step("download") !== undefined)
      : W.failBody.download;
    const call = step.kind === "publish" ? `publish ${f.nsid ?? ""}` : step.kind;
    const why = f.slow ? (step.kind === "publish" || step.kind === "deploy" ? W.noAnswer : W.notFinished) : f.reason;
    block.append(
      element("p", "card-failure-heading", head),
      element("p", "card-failure-sentence", body),
      element("p", "card-failure-reason", W.reason(call, why)),
    );
    return block;
  }

  /** The result under the list: the address with its link (scene 2, the dashboard row left out). */
  private result(address: string): HTMLElement {
    const box = element("div", "generate-result");
    const row = element("div", "generate-result-row");
    const head = element("strong", undefined, W.atAddress);
    const where = element("code", "generate-address", address);
    const link = element("a", "generate-open", `${W.openApp} ›`);
    link.href = `${location.protocol}//${address}`;
    link.target = "_blank";
    link.rel = "noopener";
    row.append(head, where, link);
    box.append(row);
    return box;
  }
}
