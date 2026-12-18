/**
 * G2, the deployed copy served (`notes/build-log.md` entry 40 point 11, in appspec-design):
 * fixture 01's deployed copy, served by the worker at the root of the app's own host
 * (entry 54), loads the packed libraries from the wizard's origin across origins, and shows the
 * generated app's sign-in screen with no console errors, its client the app's own.
 *
 * G6: the user's app (one Inlay AviHandle component over the person's own
 * app.bsky.actor.profile, read from the network) signed in through a stand-in for the sign-in
 * library, its profile and picture answered by a stand-in server, shows the person's picture
 * and name.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { atEachWidth, expectNoAxeFindings } from './support/helpers';
import { serveDeployed, standInSignIn } from './support/deployed-app';
import type { AppSpec } from '../src/types/appspec';
import { sourceProject } from '../src/generator/project';
import { deployedCopy } from '../src/generator/deployed';

/** The app's own origin and the wizard's, as on starting.place (entry 54). */
const APP = 'https://grocery-list--alice.starting.place';
const WIZARD = 'https://starting.place';
const site = (scope: string) => ({ did: 'did:plc:alice', handle: 'alice.example.com', slug: 'grocery-list', appId: '3kabc', scope });

atEachWidth(() => {
  test("a deployed copy of fixture 01 shows the app's sign-in screen with no console errors", async ({ page, baseURL }) => {
    const spec = JSON.parse(readFileSync(join(import.meta.dirname, '../fixtures/01-grocery-list-single-user.appspec.json'), 'utf8')) as AppSpec;
    const copy = await deployedCopy(sourceProject(spec, { handle: 'alice.example.com' }), WIZARD);
    // The real stylesheet, so the scan at the end checks the app's own look (triage B12).
    expect(String(copy.find((f) => f.path === 'basecoat.css')?.content)).toMatch(/^\/\* Basecoat/);
    expect(String(copy.find((f) => f.path === 'theme.css')?.content)).toContain('--primary: oklch(0.379 0.146 265.522);');
    const metadata: string[] = [];
    page.on('response', (r) => {
      if (r.url() === `${APP}/client-metadata.json`) metadata.push(String(r.status()));
    });
    const { errors, libraries } = await serveDeployed(page, { serverOrigin: baseURL!, appOrigin: APP, wizardOrigin: WIZARD, files: copy, site: site('atproto') });

    await page.goto(`${APP}/`);
    await expect(page.getByRole('heading', { level: 1, name: spec.app.name })).toBeVisible();
    const handle = page.getByRole('textbox', { name: 'Your handle' });
    await expect(handle).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sign In' })).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(handle).toBeFocused();
    await page.waitForLoadState('networkidle');

    expect(libraries.sort()).toEqual(['200 /gen-libs/@atproto/api.js', '200 /gen-libs/@atproto/oauth-client-browser.js']);
    // The sign-in library took the app's own client: its metadata, from its own origin.
    expect(metadata).toEqual(['200']);
    expect(errors).toEqual([]);
    await expectNoAxeFindings(page);
  });

  for (const shown of ['the AviHandle component', 'a detail component'] as const) {
    test(`the user's app shows the signed-in person's picture and name through ${shown}`, async ({ page, baseURL }) => {
      const DANABRA = 'did:plc:fpruhuo22xkm5o7ttr2ktxdo';
      const AVI_HANDLE = `at://${DANABRA}/at.inlay.component/mov.danabra.AviHandle`;
      const listed = JSON.parse(readFileSync(join(import.meta.dirname, 'responses/d-inlay/lr-danabra.json'), 'utf8')) as {
        records: { uri: string; value: unknown }[];
      };
      const spec = {
        appspec: '0',
        app: { name: 'Who am I' },
        archetype: 'do-led',
        answers: [{ id: 'a1', text: "Show the user's name" }],
        requirements: [{ id: 'r1', type: 'read', answerIds: ['a1'], description: "show the user's name", dataTypeIds: ['dt1'], readIds: ['rd1'] }],
        dataTypes: [
          {
            id: 'dt1',
            name: 'profile',
            cardinality: 'singleton',
            source: 'existing-lexicon',
            lexicon: { nsid: 'app.bsky.actor.profile' },
            fields: [
              { name: 'avatar', type: 'blob', required: false },
              { name: 'displayName', type: 'text', required: false },
            ],
          },
        ],
        reads: [{ id: 'rd1', from: 'network', answeredBy: { contract: 'declared' }, returns: { dataTypeId: 'dt1', list: false } }],
        components: [
          {
            id: 'c1',
            name: "Show the user's name",
            ...(shown === 'a detail component' ? { componentType: 'detail', origin: 'first-party' } : { inlayComponentRef: AVI_HANDLE, origin: 'inlay' }),
            bindings: { requirementIds: ['r1'], dataTypeIds: ['dt1'], readIds: ['rd1'] },
          },
        ],
        views: [{ id: 'v1', name: 'Home', componentIds: ['c1'] }],
      } as unknown as AppSpec;
      const inlay = new Map([[AVI_HANDLE, listed.records.find((r) => r.uri === AVI_HANDLE)!.value]]);
      const copy = await deployedCopy(sourceProject(spec, { handle: 'alice.example.com' }, inlay), WIZARD);

      // The stand-in sign-in library: already signed in as Alice, whose server is the stand-in below.
      const PDS = 'https://pds.example.test';
      const ALICE = 'did:plc:alice';
      const { errors } = await serveDeployed(page, {
        serverOrigin: baseURL!,
        appOrigin: APP,
        wizardOrigin: WIZARD,
        files: copy,
        site: site('atproto'),
        answer: (url) =>
          url.href === `${WIZARD}/gen-libs/@atproto/oauth-client-browser.js` ? { contentType: 'text/javascript', body: standInSignIn(ALICE, PDS) } : undefined,
      });

      const PROFILE_CID = 'bafyreiazadvlnqbija6xcjszt3tpkdpa2j4qpnogl6uqkjcybnfq7gcswa';
      const AVATAR_CID = 'bafkreiehxpuhtr5f6v4eu4byjo2j7kkrhjvd7psmfu4imnpdzb3bdqb7vy';
      // A 1×1 PNG, Alice's picture.
      const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
      const asked: string[] = [];
      await page.route(`${PDS}/**`, async (route) => {
        const url = new URL(route.request().url());
        asked.push(url.pathname + url.search);
        const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
        if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        if (url.pathname === '/xrpc/com.atproto.repo.getRecord') {
          return route.fulfill({
            status: 200,
            headers: cors,
            contentType: 'application/json',
            body: JSON.stringify({
              uri: `at://${ALICE}/app.bsky.actor.profile/self`,
              cid: PROFILE_CID,
              value: {
                $type: 'app.bsky.actor.profile',
                displayName: 'Alice Example',
                avatar: { $type: 'blob', ref: { $link: AVATAR_CID }, mimeType: 'image/png', size: PNG.length },
              },
            }),
          });
        }
        if (url.pathname === '/xrpc/com.atproto.sync.getBlob') return route.fulfill({ status: 200, headers: cors, contentType: 'image/png', body: PNG });
        return route.fulfill({ status: 404, headers: cors, body: 'Not found' });
      });
      await page.route('https://public.api.bsky.app/**', (route) =>
        route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ handle: 'alice.example.com', displayName: 'Alice Example' }) }),
      );

      await page.goto(`${APP}/`);
      const inlayShown = shown === 'the AviHandle component';
      await expect(page.getByRole('heading', { level: inlayShown ? 2 : 3, name: 'Alice Example' })).toBeVisible();
      const picture = inlayShown ? page.locator('org-atsui-avatar img') : page.getByRole('img', { name: 'Avatar' });
      await expect(picture).toHaveAttribute('src', `${PDS}/xrpc/com.atproto.sync.getBlob?did=${encodeURIComponent(ALICE)}&cid=${AVATAR_CID}`);
      await expect.poll(() => picture.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBe(1);
      await expect(page.getByText('Not built in this version')).toHaveCount(0);
      expect(asked).toContain(`/xrpc/com.atproto.repo.getRecord?repo=${encodeURIComponent(ALICE)}&collection=app.bsky.actor.profile&rkey=self`);
      await page.waitForLoadState('networkidle');

      expect(errors).toEqual([]);
      await expectNoAxeFindings(page);
    });
  }
});
