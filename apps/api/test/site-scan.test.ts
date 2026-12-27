import { afterEach, describe, expect, it } from 'vitest';
import type { CoreDeps } from '@jobbuddy/core';
import type { JobSourceStatus, JobView, SiteCheck, SiteScanStatus } from '@jobbuddy/shared';
import { siteChecks, siteScans } from '@jobbuddy/db';
import { eq } from 'drizzle-orm';
import { createTestApp, signup, type TestApp } from '@api-test/helpers';

/* The scan of every company site, on three or four fake sites. No request leaves the process. */
const onRealDb = !!process.env.TEST_DATABASE_URL;
const WORKER = 'http://127.0.0.1:4100';
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const auth = (token: string) => ({ authorization: `Bearer ${token}` });

const board = (slug: string, company: string) => ({
  key: slug,
  name: company,
  url: `https://jobs.lever.co/${slug}`,
  board: { type: 'lever' as const, slug, company, domain: null },
});
const page = (key: string, name: string) => ({ key, name, url: `https://${key}.example/careers`, board: null });
const leverJob = (id: string, text = 'Frontend Developer') => ({
  id,
  text,
  hostedUrl: `https://jobs.lever.co/x/${id}`,
  createdAt: Date.now(),
  categories: { location: 'Bengaluru, India' },
  descriptionPlain: 'React and TypeScript.',
});
const workerJob = (title: string, url: string) => ({ externalId: url, title, company: 'From The Page', url });

type Answer = () => Response | Promise<Response>;
/** `boards`: lever slug → answer. `pages`: career page URL → jobs, or an error text. Reads are recorded in order. */
function fakeWorld(opts: {
  boards?: Record<string, Answer>;
  pages?: Record<string, unknown[] | string>;
  up?: boolean;
}) {
  const reads: string[] = [];
  let busy = 0;
  let mostAtOnce = 0;
  const fetch: NonNullable<CoreDeps['fetch']> = async (url, init) => {
    const lever = /api\.(?:eu\.)?lever\.co\/v0\/postings\/([^/?]+)/.exec(url)?.[1];
    if (url === `${WORKER}/v1/health`) {
      if (opts.up === false) throw new Error('connect ECONNREFUSED');
      return json({ ok: true });
    }
    if (url === `${WORKER}/v1/jobs/search`) {
      const { sources, careerPages } = JSON.parse(init?.body as string) as { sources: string[]; careerPages: string[] };
      if (!sources.includes('careers')) return json({ results: sources.map(source => ({ source, jobs: [] })) });
      expect(careerPages).toHaveLength(1);
      reads.push(careerPages[0]!);
      mostAtOnce = Math.max(mostAtOnce, ++busy);
      await new Promise(r => setTimeout(r, 2));
      busy--;
      const found = opts.pages?.[careerPages[0]!] ?? [];
      return json({
        results: [
          typeof found === 'string'
            ? { source: 'careers', jobs: [], error: found }
            : { source: 'careers', jobs: found, error: null },
        ],
      });
    }
    if (lever && opts.boards?.[lever]) {
      reads.push(lever);
      mostAtOnce = Math.max(mostAtOnce, ++busy);
      await new Promise(r => setTimeout(r, 2));
      busy--;
      return opts.boards[lever]();
    }
    return json({}, 404);
  };
  return { fetch, reads, mostAtOnce: () => mostAtOnce };
}

let t: TestApp | undefined;
afterEach(async () => {
  await t?.cleanup();
  t = undefined;
});

async function setup(world: ReturnType<typeof fakeWorld>, companySites: CoreDeps['companySites'], deps: CoreDeps = {}) {
  t = await createTestApp(
    {},
    { fetch: world.fetch, sleep: () => new Promise(r => setTimeout(r, 1)), companySites, ...deps },
    { url: WORKER },
  );
  const u = await signup(t, 'scan');
  await t.http
    .put('/api/v1/profile')
    .set(auth(u.access))
    .send({
      name: 'Test User',
      designations: ['Frontend Developer'],
      skills: ['React', 'TypeScript'],
      experienceMonths: 48,
      country: 'IN',
      cities: ['Bangalore'],
      workModes: ['remote', 'hybrid'],
    });
  const app = t;
  const get = async <T>(path: string) => (await app.http.get(`/api/v1/jobs${path}`).set(auth(u.access))).body as T;
  return {
    t,
    u,
    status: async () => (await get<{ scan: SiteScanStatus }>('/site-scan')).scan,
    sites: async () => (await get<{ sites: SiteCheck[] }>('/site-scan/sites')).sites,
    jobs: async () => (await get<{ jobs: JobView[] }>('/?bucket=qualified,review,rejected')).jobs,
    sources: async () => (await get<{ sources: JobSourceStatus[] }>('/sources')).sources,
    refresh: () => app.http.post('/api/v1/jobs/refresh').set(auth(u.access)),
    startNow: () => app.http.post('/api/v1/jobs/site-scan').set(auth(u.access)),
    async until(state: SiteScanStatus['state']) {
      for (let i = 0; i < 400; i++) {
        const s = (await get<{ scan: SiteScanStatus }>('/site-scan')).scan;
        if (s.state === state) return s;
        await new Promise(r => setTimeout(r, 10));
      }
      throw new Error(`the scan never became ${state}: ${JSON.stringify(await this.status())}`);
    },
  };
}

describe.skipIf(onRealDb)('scan of every company site', () => {
  it('a refresh starts it: every site is read one at a time, and each result is kept', async () => {
    const world = fakeWorld({
      boards: {
        acme: () => json([leverJob('a1'), leverJob('a2', 'Accountant')]),
        linked: () => json([leverJob('l1')]),
      },
      pages: {
        'https://plain.example/careers': [
          workerJob('Senior Frontend Developer', 'https://plain.example/jobs/1'),
          workerJob('Office Manager', 'https://plain.example/jobs/2'),
        ],
        // only links to its job board: the board is read for the real openings
        'https://links.example/careers': [workerJob('Open roles (Lever)', 'https://jobs.lever.co/linked')],
        'https://gone.example/careers': 'HTTP 404 from gone.example',
      },
    });
    const s = await setup(world, [
      board('acme', 'Acme'),
      page('plain', 'Plain'),
      page('links', 'Links'),
      page('gone', 'Gone'),
    ]);
    expect(await s.status()).toMatchObject({ state: 'never', finishedAt: null });
    expect((await s.sites()).every(x => x.status === 'waiting')).toBe(true);

    expect((await s.refresh()).status).toBe(200);
    const done = await s.until('done');
    expect(done).toMatchObject({ total: 4, done: 4, failed: 1, added: 3, current: null });
    expect(done.finishedAt).not.toBeNull();
    expect(world.mostAtOnce()).toBe(1);

    const sites = Object.fromEntries((await s.sites()).map(x => [x.id, x]));
    expect(sites.acme).toMatchObject({ status: 'ok', jobs: 1, error: null });
    expect(sites.plain).toMatchObject({ status: 'ok', jobs: 1 });
    expect(sites.links).toMatchObject({ status: 'ok', jobs: 1 });
    expect(sites.gone).toMatchObject({ status: 'failed', jobs: 0, error: 'Page not found' });
    expect((await s.jobs()).map(j => j.company).sort()).toEqual(['Acme', 'From The Page', 'Links']);
    // the sources screen shows the career pages' own numbers
    expect((await s.sources()).find(x => x.source === 'careers')?.last).toMatchObject({ fetched: 2 });
  });

  it('is not repeated by the next refresh, but "check again" scans everything once more', async () => {
    const world = fakeWorld({ boards: { acme: () => json([leverJob('a1')]) } });
    const s = await setup(world, [board('acme', 'Acme')]);
    await s.refresh();
    const first = await s.until('done');
    await s.refresh();
    await new Promise(r => setTimeout(r, 50));
    expect(world.reads).toEqual(['acme']);

    expect((await s.startNow()).status).toBe(202);
    for (let i = 0; i < 200 && world.reads.length < 2; i++) await new Promise(r => setTimeout(r, 5));
    const second = await s.until('done');
    expect(world.reads).toEqual(['acme', 'acme']);
    expect(second.added).toBe(0);
    expect(second.finishedAt! > first.finishedAt!).toBe(true);
  });

  it('continues a scan that was cut short, without reading the finished sites again', async () => {
    const world = fakeWorld({ boards: { acme: () => json([]), beta: () => json([]) } });
    const s = await setup(world, [board('acme', 'Acme'), board('beta', 'Beta')]);
    const startedAt = new Date(Date.now() - 60_000);
    const before = new Date(Date.now() - 86_400_000);
    await s.t.db.insert(siteScans).values({ userId: s.u.userId, startedAt, finishedAt: before, total: 2 });
    await s.t.db
      .insert(siteChecks)
      .values({ userId: s.u.userId, site: 'acme', status: 'ok', jobs: 3, checkedAt: new Date() });
    expect(await s.status()).toMatchObject({ state: 'paused', total: 2, done: 1, finishedAt: before.toISOString() });

    await s.t.core.jobs.siteScan.resumeAll();
    await s.until('done');
    expect(world.reads).toEqual(['beta']);
    expect((await s.sites()).find(x => x.id === 'acme')).toMatchObject({ status: 'ok', jobs: 3 });
  });

  it('gives a site that failed for a passing reason a second try, after the others', async () => {
    const world = fakeWorld({
      boards: { beta: () => json([]) },
      pages: { 'https://down.example/careers': 'down.example: TimeoutError (timed out)' },
    });
    const s = await setup(world, [page('down', 'Down'), board('beta', 'Beta')]);
    await s.refresh();
    expect(await s.until('done')).toMatchObject({ done: 2, failed: 1 });
    expect(world.reads).toEqual(['https://down.example/careers', 'beta', 'https://down.example/careers']);
    expect((await s.sites())[0]).toMatchObject({ status: 'failed', error: 'The site took too long to answer' });
  });

  it('pauses instead of failing every page when the worker is away, and leaves the scan unfinished', async () => {
    const world = fakeWorld({ boards: { acme: () => json([]) }, up: false });
    const s = await setup(world, [page('plain', 'Plain'), board('acme', 'Acme')]);
    await s.startNow();
    await s.until('paused');
    for (let i = 0; i < 200 && s.t.core.jobs.siteScan.progress(s.u.userId); i++)
      await new Promise(r => setTimeout(r, 10));
    expect(world.reads).toEqual(['acme']);
    expect(await s.status()).toMatchObject({ state: 'paused', done: 1, failed: 0, finishedAt: null });
  });

  it('leaves out the sites of sources that are turned off', async () => {
    const world = fakeWorld({ boards: { acme: () => json([]) } });
    const s = await setup(world, [page('plain', 'Plain'), board('acme', 'Acme')]);
    await s.t.http
      .put('/api/v1/jobs/sources')
      .set(auth(s.u.access))
      .send({ disabled: ['careers'] });
    expect((await s.sites()).map(x => x.id)).toEqual(['acme']);
  });

  it('streams one event per site and ends with the scan', async () => {
    const world = fakeWorld({ boards: { acme: () => json([]), beta: () => json([]) } });
    const s = await setup(world, [board('acme', 'Acme'), board('beta', 'Beta')]);
    const stream = s.t.http.get('/api/v1/jobs/site-scan/stream?wait=5000').set(auth(s.u.access)).buffer(true);
    const text = stream.then(r => r.text);
    await new Promise(r => setTimeout(r, 50));
    await s.startNow();
    const events = (await text)
      .split('\n\n')
      .filter(b => b.startsWith('data:'))
      .map(b => (JSON.parse(b.slice(5)) as { scan: { status: SiteScanStatus; site: SiteCheck | null } }).scan);
    expect(events.flatMap(e => (e.site ? [[e.site.id, e.status.done]] : []))).toEqual([
      ['acme', 1],
      ['beta', 2],
    ]);
    expect(events.map(e => e.status.current)).toContain('Beta');
    expect(await s.t.db.select().from(siteScans).where(eq(siteScans.userId, s.u.userId))).toHaveLength(1);
  });
});
