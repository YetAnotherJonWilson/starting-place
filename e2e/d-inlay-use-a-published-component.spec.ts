/**
 * T12's Inlay choice (task d-inlay; `builder/ui-spec.md` § 1 item 15 and § 2 item 4), from a
 * saved state at T12 for “My profile”, a component over the adopted app.bsky.actor.profile
 * (`e2e/states/d-inlay-at-t12`): scenario B's card, the Inlay entry, then the Inlay list (the
 * components made to show the type first, the rest behind "Show incompatible"), a pick, the
 * published fields, and the fit confirm; the component lands with its reference and the
 * session keeps its definition. Also: the toggle, the filter, and a failure with Retry.
 *
 * Today's published components declare no slots, so the slots card is the unit tests'
 * (`src/templates/d-inlay-runs.test.ts`).
 *
 * Every lookup request is answered with a stored response recorded once from the real
 * services (§ 5 item 9 point 1): the PLC directory for each known author, then the author's
 * server's listRecords, two pages each (the second empty), in `e2e/responses/d-inlay/`. A
 * request with no stored response is aborted and recorded. Every word looked for comes from
 * the engine's run.
 *
 * After each step that fetches, the test waits inside the page (`settled`) before any locator
 * check: in Firefox a locator check that polls while a fetch inserts a node crashes the page
 * once axe has scanned it (`b2-adopt-a-published-type.spec.ts`).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page, type Route } from '@playwright/test';
import { DriverSession } from '../src/driver/driver';
import type { EngineSnapshot } from '../src/engine/engine';
import type { Card, CardAnswer, CardValue, FoundInlayComponent, InlaySearchControl } from '../src/templates';
import { orderByCompatibility } from '../src/ui/lookups/inlay-compatibility';
import { KNOWN_INLAY_AUTHORS, parseInlayComponentRecord, type InlayComponentEntry } from '../src/ui/lookups/inlay-components';
import { inlayDefinitionOf } from '../src/ui/lookups/inlay-slots';
import { answerCard, dialog, expectCard, press, tabTo } from './support/cards';
import { atEachWidth, expectNoAxeFindings, openAt } from './support/helpers';

const STATE = 'd-inlay-at-t12';
const RESPONSES = join(import.meta.dirname, 'responses', 'd-inlay');
const NSID = 'app.bsky.actor.profile';

function stored(name: string): string {
  return readFileSync(join(RESPONSES, name), 'utf8');
}

/** Each author's stored server and listRecords pages. */
const AUTHORS = KNOWN_INLAY_AUTHORS.map((author, i) => {
  const plc = JSON.parse(stored(`plc-${author.did.replaceAll(':', '-')}.json`)) as { service: { id: string; serviceEndpoint: string }[] };
  const server = plc.service.find((s) => s.id === '#atproto_pds')!.serviceEndpoint;
  const pages = i === 0 ? ['lr-danabra.json', 'lr-danabra-2.json'] : ['lr-shadow.json', 'lr-shadow-2.json'];
  return { author, server, pages };
});

/** The components the stored responses list, in the order the lookup reads them. */
function storedComponents(): InlayComponentEntry[] {
  return AUTHORS.flatMap(({ author, pages }) =>
    (JSON.parse(stored(pages[0]!)) as { records: { uri: string; value: unknown }[] }).records
      .map((r) => parseInlayComponentRecord(r, author))
      .filter((c): c is InlayComponentEntry => c !== null && c.bodyType !== 'external'),
  );
}

async function serveLookups(page: Page, unexpected: string[], plc: { fail: boolean } = { fail: false }): Promise<void> {
  const json = (body: string) => ({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body });
  await page.route('https://plc.directory/**', async (route: Route) => {
    if (plc.fail) return route.abort('internetdisconnected');
    const did = decodeURIComponent(new URL(route.request().url()).pathname.slice(1));
    const known = AUTHORS.find((a) => a.author.did === did);
    if (known) return route.fulfill(json(stored(`plc-${did.replaceAll(':', '-')}.json`)));
    unexpected.push(route.request().url());
    return route.abort();
  });
  for (const { author, server, pages } of AUTHORS) {
    await page.route(`${server}/xrpc/com.atproto.repo.listRecords*`, async (route: Route) => {
      const params = new URL(route.request().url()).searchParams;
      if (params.get('repo') === author.did && params.get('collection') === 'at.inlay.component') {
        return route.fulfill(json(stored(params.has('cursor') ? pages[1]! : pages[0]!)));
      }
      unexpected.push(route.request().url());
      return route.abort();
    });
  }
}

async function settled(page: Page, css: string): Promise<void> {
  await page.waitForFunction((selector) => document.querySelector(selector) !== null, css);
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
}

const LISTED = '#card .card-inlay .card-results, #card .card-failure';

/** The run's cards from the saved state, read in Node from the engine. */
function plan(chosen?: FoundInlayComponent) {
  const snapshot = JSON.parse(readFileSync(join(import.meta.dirname, 'states', `${STATE}.state.json`), 'utf8')) as EngineSnapshot;
  const driver = DriverSession.load({ status: 'active', snapshot, transcript: [] });
  const run = driver.question()!.run!;
  const card = (sofar: CardAnswer[]): Card => {
    const step = run(sofar);
    if (!('card' in step)) throw new Error(`the run finished after ${sofar.length} cards`);
    return step.card;
  };
  const inlay = { realization: { realization: 'inlay' } };
  const picked = chosen === undefined ? undefined : { component: chosen as unknown as CardValue };
  return {
    inlay,
    kinds: card([]),
    list: card([inlay]),
    ...(picked !== undefined
      ? {
          // The component's template reads the profile's fields, so no field card (experiment-log entry 49).
          confirm: card([inlay, picked]),
          doc: (() => {
            expect(driver.answerCards([inlay, picked, { fit: 'fits' }])).toEqual({ accepted: true });
            return driver.state().snapshot.doc;
          })(),
        }
      : {}),
  };
}

function listControl(card: Card): InlaySearchControl {
  const c = card.controls.find((x) => x.kind === 'inlay-search');
  if (c?.kind !== 'inlay-search') throw new Error('no Inlay list on the card');
  return c;
}

async function pageSnapshot(page: Page): Promise<EngineSnapshot> {
  return page.evaluate(async () => {
    const entry: string = '/src/ui/main.ts';
    const mod = await import(/* @vite-ignore */ entry);
    return JSON.parse(JSON.stringify(mod.snapshot())) as EngineSnapshot;
  });
}

/** From the saved state to the Inlay list, its components fetched. */
async function toList(page: Page): Promise<Card> {
  const { kinds, list, inlay } = plan();
  await openAt(page, STATE);
  await expectCard(page, kinds);
  await expectNoAxeFindings(page);
  await answerCard(page, kinds, inlay);
  await expectCard(page, list);
  await settled(page, LISTED);
  await expectNoAxeFindings(page);
  return list;
}

const fill = (template: string, values: Record<string, string>): string => template.replace(/\{(\w+)\}/g, (all, k: string) => values[k] ?? all);

atEachWidth(() => {
  test('pick a component made to show the type, then “That fits”: its fields taken from its template, the component refers to it', async ({ page }) => {
    const unexpected: string[] = [];
    await serveLookups(page, unexpected);
    const list = await toList(page);
    const words = listControl(list).words;
    const order = orderByCompatibility(storedComponents(), NSID);
    expect(order.compatible.length).toBeGreaterThan(0);

    // The compatible ones, under their header; the others hidden, the toggle off.
    const compatible = dialog(page).getByRole('group', { name: fill(words.compatibleHeader, { nsid: NSID }) });
    await expect(compatible.getByRole('radio')).toHaveCount(order.compatible.length);
    await expect(dialog(page).getByRole('group', { name: words.incompatibleHeader })).toHaveCount(0);
    await expect(dialog(page).getByRole('checkbox', { name: words.showIncompatible })).not.toBeChecked();

    // The filter narrows the list as the person types.
    const target = order.compatible.find((c) => c.nsid === 'mov.danabra.AviHandle')!;
    await tabTo(page, dialog(page).getByRole('searchbox', { name: words.filterLabel }));
    await page.keyboard.type('avihandle');
    const shown = order.compatible.filter((c) => c.nsid.toLowerCase().includes('avihandle'));
    await expect(compatible.getByRole('radio')).toHaveCount(shown.length);

    // The first of them, by keys.
    expect(shown[0]!.uri).toBe(target.uri);
    await tabTo(page, compatible.getByRole('radio').first());
    await page.keyboard.press('Space');
    await expect(compatible.getByRole('radio').first()).toBeChecked();
    await expectNoAxeFindings(page);
    await press(page, list.button);

    const chosen: FoundInlayComponent = {
      uri: target.uri,
      nsid: target.nsid,
      author: target.author.handle,
      ...(target.description !== undefined ? { description: target.description } : {}),
      compatible: true,
      definition: inlayDefinitionOf(target.raw),
    };
    const p = plan(chosen);
    expect(chosen.definition.slots).toEqual([]);
    expect(chosen.definition.recordFields).toEqual(['avatar', 'displayName']);
    await expectCard(page, p.confirm!);
    await expect(dialog(page)).toContainText('as its definition says: displayName.');
    await expectNoAxeFindings(page);
    await answerCard(page, p.confirm!, { fit: 'fits' });

    const snapshot = await pageSnapshot(page);
    expect(snapshot.doc).toEqual(p.doc);
    expect(snapshot.doc.components[0]).toMatchObject({ inlayComponentRef: target.uri, origin: 'inlay' });
    expect(snapshot.session.inlayDefinitions).toEqual([[target.uri, chosen.definition]]);
    // The tile shows the Inlay picture.
    await expect(page.getByRole('list', { name: 'Components' }).getByRole('listitem').first()).toHaveAttribute('data-kind', 'inlay');
    await expectNoAxeFindings(page);
    expect(unexpected).toEqual([]);
  });

  test('“Show incompatible” lists the rest under their own header', async ({ page }) => {
    const unexpected: string[] = [];
    await serveLookups(page, unexpected);
    const list = await toList(page);
    const words = listControl(list).words;
    const order = orderByCompatibility(storedComponents(), NSID);
    await tabTo(page, dialog(page).getByRole('checkbox', { name: words.showIncompatible }));
    await page.keyboard.press('Space');
    const others = dialog(page).getByRole('group', { name: words.incompatibleHeader });
    await expect(others.getByRole('radio')).toHaveCount(order.incompatible.length);
    await expectNoAxeFindings(page);
    expect(unexpected).toEqual([]);
  });

  test('the lookup failing shows its sentence and Retry in the card; Retry brings the list', async ({ page }) => {
    const unexpected: string[] = [];
    const plc = { fail: true };
    await serveLookups(page, unexpected, plc);
    const list = await toList(page);
    const words = listControl(list).words;
    const alert = dialog(page).getByRole('alert');
    await expect(alert).toContainText(words.failed.heading);
    await expect(alert).toContainText(words.failed.sentence);

    plc.fail = false;
    await tabTo(page, alert.getByRole('button', { name: words.retry, exact: true }));
    await page.keyboard.press('Enter');
    await settled(page, '#card .card-inlay .card-results');
    await expect(dialog(page).getByRole('group', { name: fill(words.compatibleHeader, { nsid: NSID }) })).toBeVisible();
    await expect(dialog(page).getByRole('alert')).toHaveCount(0);
    await expectNoAxeFindings(page);
    expect(unexpected).toEqual([]);
  });
});

