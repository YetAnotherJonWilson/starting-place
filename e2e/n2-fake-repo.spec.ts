/**
 * The fake repo in a real page (`src/net/fake.ts`, installed by `e2e/support/fake-repo.ts`):
 * its records last across a reload, a fake sign-in reloads the page to the return path and
 * the next load is signed in, each failure switch holds across reloads, and every call is
 * logged. The module is loaded by hand from Vite's server, the same module the page uses; the
 * axe scan is of the page as it stands.
 */
import { expect, test, type Page } from '@playwright/test';
import { atEachWidth, expectNoAxeFindings } from './support/helpers';
import { FAKE_DID, FAKE_HANDLE, fakeRepoConfig, fakeRepoLog, installFakeRepo, setFakeFailures } from './support/fake-repo';

type Fake = typeof import('../src/net/fake');

/** Runs `body` in the page with the fake module loaded. */
function inPage<T, A>(page: Page, body: (fake: Fake, arg: A) => Promise<T>, arg: A): Promise<T> {
  return page.evaluate(
    async ({ source, arg }) => {
      const fake = (await import('/src/net/fake.ts' as string)) as Fake;
      // eslint-disable-next-line no-new-func
      return (new Function('return ' + source)() as (f: Fake, a: unknown) => Promise<unknown>)(fake, arg);
    },
    { source: body.toString(), arg },
  ) as Promise<T>;
}

atEachWidth(() => {
  test('records last across a reload, and a sign-in reloads to the return path', async ({ page }) => {
    await installFakeRepo(page, fakeRepoConfig({ apps: { k1: 'g-finished' }, updatedAt: { k1: '2026-11-01T00:00:00.000Z' } }));
    await page.goto('/');
    await expectNoAxeFindings(page);

    expect(await inPage(page, async (f) => (await f.fakeAuth().restore()).account?.handle ?? 'none', null)).toBe('none');
    const list = await inPage(page, async (f) => (await f.fakeRepo().list()).map((a) => [a.key, a.record !== undefined]), null);
    expect(list).toEqual([['k1', true]]);
    const made = await inPage(page, async (f) => {
      const repo = f.fakeRepo();
      const got = await repo.get('k1');
      if (typeof got !== 'object' || !('record' in got)) throw new Error('not opened');
      return (await repo.create(got.record)).key;
    }, null);

    const navigated = page.waitForURL('**/?returned');
    void inPage(page, async (f) => f.fakeAuth().signIn('tester.example.com', '/?returned'), null).catch(() => {});
    await navigated;
    await expectNoAxeFindings(page);
    const account = await inPage(page, async (f) => {
      const r = await f.fakeAuth().restore();
      return r.account ? { did: r.account.did, handle: r.account.handle, keys: (await r.account.repo.list()).map((a) => a.key) } : null;
    }, null);
    expect(account).toEqual({ did: FAKE_DID, handle: FAKE_HANDLE, keys: expect.arrayContaining(['k1', made]) });
    // The page restores at each load too, so the restores are left out; the signed-in load
    // lists for the dashboard, and the test lists once more.
    expect((await fakeRepoLog(page)).map((c) => c.call).filter((c) => c !== 'restore')).toEqual(['list', 'get', 'create', 'signIn', 'list', 'list']);
  });

  test('a failure switch set mid-test holds across a reload', async ({ page }) => {
    await installFakeRepo(page, fakeRepoConfig({ signedIn: true, apps: { k1: 'g-finished' } }));
    await page.goto('/');
    await setFakeFailures(page, { put: 'network' });
    await page.reload();
    const result = await inPage(page, async (f) => {
      const repo = f.fakeRepo();
      return repo.put('k1', ((await repo.get('k1')) as unknown as { record: never }).record);
    }, null);
    expect(result).toEqual({ ok: false, why: 'network', reason: "Can't reach the server." });
    await expectNoAxeFindings(page);
  });
});
