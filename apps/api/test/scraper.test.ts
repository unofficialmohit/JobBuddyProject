import { afterEach, describe, expect, it } from 'vitest';
import type { CoreDeps } from '@jobbuddy/core';
import type { DiscoveryResult, EmailFinderStatus, JobSourceStatus, JobView, RefreshResult } from '@jobbuddy/shared';
import { createTestApp, signup, type TestApp } from '@api-test/helpers';
import { jobsFetch } from '@api-test/jobs-fixtures';

/* The scraper worker is faked through the injectable fetch: no request ever leaves the process. */
const onRealDb = !!process.env.TEST_DATABASE_URL;
const WORKER = 'http://127.0.0.1:4100';
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

type Calls = {
  search: { body: Record<string, unknown>; token: string | null }[];
  emails: number;
  emailBodies: Record<string, unknown>[];
  health: number;
};

/** Fake worker + the usual job fixtures. `emails` answers /v1/emails/scrape. */
function fakeFetch(opts: { up?: boolean; emails?: unknown; scrapy?: boolean; results?: unknown[] } = {}) {
  const calls: Calls = { search: [], emails: 0, emailBodies: [], health: 0 };
  const fetch: NonNullable<CoreDeps['fetch']> = (url, init) => {
    if (url.startsWith(WORKER)) {
      if (opts.up === false) return Promise.reject(new Error('connect ECONNREFUSED'));
      const path = url.slice(WORKER.length);
      if (path === '/v1/health') {
        calls.health++;
        return Promise.resolve(json({ ok: true, version: '1.0.0', sources: [], scrapy: opts.scrapy }));
      }
      if (path === '/v1/jobs/search') {
        const headers = new Headers(init?.headers);
        calls.search.push({ body: JSON.parse(init?.body as string), token: headers.get('x-scraper-token') });
        return Promise.resolve(
          json({
            results: opts.results ?? [
              {
                source: 'linkedin',
                jobs: [
                  {
                    externalId: '3912345678',
                    title: 'Senior Frontend Engineer',
                    company: 'Okta',
                    location: 'Bengaluru, India',
                    url: 'https://www.linkedin.com/jobs/view/3912345678',
                    description: 'React and TypeScript.',
                  },
                ],
                error: null,
                durationMs: 5,
              },
              { source: 'naukri', jobs: [], error: 'HTTP 429 from naukri.com', durationMs: 5 },
              {
                source: 'wellfound',
                jobs: [
                  {
                    externalId: 'wf-1',
                    title: 'Frontend Developer',
                    company: 'Startup Co',
                    location: 'Remote',
                    remote: true,
                    url: 'https://wellfound.com/jobs/wf-1',
                    description: 'React role.',
                    salary: null,
                  },
                ],
                error: null,
                durationMs: 5,
              },
            ],
          }),
        );
      }
      if (path === '/v1/emails/scrape') {
        calls.emails++;
        calls.emailBodies.push(JSON.parse(init?.body as string));
        return Promise.resolve(json(opts.emails ?? { emails: [], pagesVisited: 1, error: null }));
      }
      return Promise.resolve(json({}, 404));
    }
    if (url === 'https://betalabs.io/robots.txt') return Promise.resolve(new Response('User-agent: *\nAllow: /'));
    if (url === 'https://betalabs.io/careers')
      return Promise.resolve(new Response('<p>Send your CV to hr@betalabs.io</p>'));
    return jobsFetch(url, init);
  };
  return { fetch, calls };
}

const auth = (token: string) => ({ authorization: `Bearer ${token}` });
const profile = {
  name: 'Test User',
  designations: ['Frontend Developer'],
  skills: ['React', 'TypeScript', 'Redux', 'Node'],
  experienceMonths: 48,
  country: 'IN',
  cities: ['Bangalore'],
  workModes: ['remote', 'hybrid'],
};

let t: TestApp | undefined;
afterEach(async () => {
  await t?.cleanup();
  t = undefined;
});

async function setup(fetch: NonNullable<CoreDeps['fetch']>, withWorker: boolean) {
  t = await createTestApp(
    {},
    { fetch, sleep: () => Promise.resolve(), hasMx: () => Promise.resolve(false) },
    withWorker ? { url: WORKER, token: 'secret-token' } : undefined,
  );
  const u = await signup(t, 'scraper');
  await t.http.put('/api/v1/profile').set(auth(u.access)).send(profile);
  return { t, u };
}

describe.skipIf(onRealDb)('scraper worker: jobs', () => {
  it('merges worker jobs with other sources, dedupes, and a failing worker source reports its error', async () => {
    const { fetch, calls } = fakeFetch();
    const { t, u } = await setup(fetch, true);
    const res = await t.http.post('/api/v1/jobs/refresh').set(auth(u.access));
    expect(res.status).toBe(200);
    const run = res.body.result as RefreshResult;
    const stat = (s: string) => run.stats.find(x => x.source === s);

    // one worker call for all enabled worker sources; career pages are left to the background scan
    expect(calls.search).toHaveLength(1);
    expect(calls.search[0]!.token).toBe('secret-token');
    expect(calls.search[0]!.body).toMatchObject({
      sources: ['linkedin', 'naukri', 'wellfound', 'builtin', 'jobbank', 'jobberman', 'brightermonday'],
      careerPages: [],
      // the profile is in India and wants remote work
      remoteOnly: ['builtin', 'jobbank', 'jobberman', 'brightermonday'],
    });

    expect(stat('linkedin')).toMatchObject({ fetched: 1, kept: 0 }); // same job as the Greenhouse copy
    expect(stat('wellfound')).toMatchObject({ fetched: 1, kept: 1 });
    expect(stat('naukri')).toMatchObject({ fetched: 0, error: 'HTTP 429 from naukri.com' });
    expect(stat('greenhouse')).toMatchObject({ fetched: 1, kept: 1 });
    expect(stat('careers')).toBeUndefined();
    // Okta (greenhouse + remotive + linkedin → once), US-only remote, worldwide remote, plus Startup Co
    expect(run.added).toBe(4);

    const list = await t.http.get('/api/v1/jobs?bucket=qualified,review,rejected').set(auth(u.access));
    const okta = (list.body.jobs as { company: string; source: string }[]).filter(j => j.company === 'Okta');
    expect(okta).toHaveLength(1);
    expect(okta[0]!.source).toBe('greenhouse');
  });

  it('a source that does not cover the country gives its remote jobs, and none when remote work is not wanted', async () => {
    const card = { company: 'Lagos Apps', description: 'React role.', salary: null };
    const { fetch, calls } = fakeFetch({
      results: [
        {
          source: 'jobberman',
          jobs: [
            {
              ...card,
              externalId: 'jm-1',
              title: 'Frontend Developer',
              location: 'Remote (Work From Home)',
              remote: true,
              url: 'https://www.jobberman.com/listings/jm-1',
            },
            {
              ...card,
              externalId: 'jm-2',
              title: 'Senior Frontend Developer',
              location: 'Lagos',
              remote: false,
              url: 'https://www.jobberman.com/listings/jm-2',
            },
            // a job the worker could not read fully must not cost the other jobs and sources
            { ...card, externalId: 'jm-3', title: 'Frontend Developer', company: null, url: 'https://x.test/jm-3' },
          ],
          error: null,
          durationMs: 5,
        },
      ],
    });
    const { t, u } = await setup(fetch, true);
    const jobberman = async () =>
      ((await t.http.get('/api/v1/jobs/sources').set(auth(u.access))).body.sources as JobSourceStatus[]).find(
        s => s.source === 'jobberman',
      );
    const refresh = async () =>
      (await t.http.post('/api/v1/jobs/refresh').set(auth(u.access))).body.result as RefreshResult;

    expect(await jobberman()).toMatchObject({ ready: true, needs: null, remoteOnly: true });
    expect((await refresh()).stats.find(s => s.source === 'jobberman')).toMatchObject({ fetched: 1, kept: 1 });
    const list = await t.http.get('/api/v1/jobs?bucket=qualified,review,rejected').set(auth(u.access));
    const jobs = (list.body.jobs as JobView[]).filter(j => j.source === 'jobberman');
    expect(jobs.map(j => [j.title, j.workMode])).toEqual([['Frontend Developer', 'remote']]);
    expect(jobs[0]!.match.bucket).not.toBe('rejected');

    await t.http
      .put('/api/v1/profile')
      .set(auth(u.access))
      .send({ ...profile, workModes: ['office'] });
    expect(await jobberman()).toMatchObject({ ready: false, needs: 'country', remoteOnly: false });
    expect((await refresh()).stats.some(s => s.source === 'jobberman')).toBe(false);
    expect(calls.search.at(-1)!.body).toMatchObject({ sources: ['linkedin', 'naukri', 'wellfound'], remoteOnly: [] });
  });

  it('without SCRAPER_URL the worker sources need the scraper and are skipped', async () => {
    const { fetch, calls } = fakeFetch();
    const { t, u } = await setup(fetch, false);
    const sources = (await t.http.get('/api/v1/jobs/sources').set(auth(u.access))).body.sources as JobSourceStatus[];
    for (const name of ['linkedin', 'naukri', 'wellfound', 'careers'])
      expect(sources.find(s => s.source === name)).toMatchObject({ ready: false, needs: 'scraper' });
    const run = (await t.http.post('/api/v1/jobs/refresh').set(auth(u.access))).body.result as RefreshResult;
    expect(run.stats.some(s => ['linkedin', 'naukri', 'wellfound', 'careers'].includes(s.source))).toBe(false);
    expect(calls.search).toHaveLength(0);
    expect(calls.health).toBe(0);
  });

  it('says which sources and finders use Scrapy, and only where the worker runs it', async () => {
    const using = async (scrapy: boolean) => {
      const { t: app, u } = await setup(fakeFetch({ scrapy }).fetch, true);
      const sources = (await app.http.get('/api/v1/jobs/sources').set(auth(u.access))).body
        .sources as JobSourceStatus[];
      const finders = (await app.http.get('/api/v1/contacts/finders').set(auth(u.access))).body
        .finders as EmailFinderStatus[];
      await app.cleanup();
      t = undefined;
      return [...sources.filter(s => s.scrapy).map(s => s.source), ...finders.filter(f => f.scrapy).map(f => f.finder)];
    };
    expect((await using(true)).sort()).toEqual(
      ['brightermonday', 'builtin', 'careers', 'jobbank', 'jobberman', 'scraper'].sort(),
    );
    expect(await using(false)).toEqual([]);
  });

  it('an unreachable worker fails only the worker sources', async () => {
    const { fetch } = fakeFetch({ up: false });
    const { t, u } = await setup(fetch, true);
    const run = (await t.http.post('/api/v1/jobs/refresh').set(auth(u.access))).body.result as RefreshResult;
    expect(run.stats.find(s => s.source === 'linkedin')?.error).toMatch(/not reachable/);
    expect(run.stats.find(s => s.source === 'greenhouse')?.error).toBeUndefined();
    expect(run.added).toBe(3);
  });
});

describe.skipIf(onRealDb)('scraper worker: emails', () => {
  const importAndDiscover = async (tt: TestApp, access: string) => {
    const job = await tt.http.post('/api/v1/jobs/import').set(auth(access)).send({
      company: 'Beta Labs',
      text: 'Frontend Developer\nWe build tools. Learn more at https://betalabs.io/about today.',
    });
    const res = await tt.http.post(`/api/v1/jobs/${job.body.job.id}/contacts/discover`).set(auth(access)).send({});
    return res.body.result as DiscoveryResult;
  };

  it('merges the scraper result with the website step: deduped, higher confidence, name and role kept', async () => {
    const { fetch, calls } = fakeFetch({
      emails: {
        emails: [
          {
            email: 'HR@betalabs.io',
            name: 'Priya Nair',
            role: 'Talent Partner',
            confidence: 'high',
            foundOn: 'https://betalabs.io/team',
          },
          {
            email: 'info@betalabs.io',
            name: null,
            role: null,
            confidence: 'medium',
            foundOn: 'https://betalabs.io/contact',
          },
        ],
        pagesVisited: 4,
        error: null,
      },
    });
    const { t, u } = await setup(fetch, true);
    const r = await importAndDiscover(t, u.access);
    expect(calls.emails).toBe(1);
    expect(r.steps.find(s => s.step === 'website')).toMatchObject({ status: 'found', found: 1 });
    expect(r.steps.find(s => s.step === 'scraper')).toMatchObject({ status: 'found', found: 2 });
    expect(r.contacts.map(c => c.email).sort()).toEqual(['hr@betalabs.io', 'info@betalabs.io']);
    expect(r.contacts.find(c => c.email === 'hr@betalabs.io')).toMatchObject({
      confidence: 'high',
      name: 'Priya Nair',
      role: 'Talent Partner',
    });
  });

  it('keeps SMTP-verified guesses as verified high-confidence contacts', async () => {
    const { fetch, calls } = fakeFetch({
      emails: {
        emails: [
          { email: 'careers@betalabs.io', confidence: 'high', method: 'smtp-verified', verified: true },
          { email: 'info@betalabs.io', confidence: 'medium', method: 'scraped' },
          { email: 'ann.lee@betalabs.io', confidence: 'high', method: 'commoncrawl', score: 40, mx: 'ok' },
        ],
        pagesVisited: 4,
        error: null,
        verification: { status: 'ok', catchAll: false, checked: 12 },
      },
    });
    const { t, u } = await setup(fetch, true);
    const r = await importAndDiscover(t, u.access);
    expect(calls.emailBodies[0]).toMatchObject({ company: 'Beta Labs', domain: 'betalabs.io' });
    expect(r.contacts.find(c => c.email === 'careers@betalabs.io')).toMatchObject({
      confidence: 'high',
      verified: true,
    });
    expect(r.contacts.find(c => c.email === 'info@betalabs.io')).toMatchObject({ verified: false });
    // the worker's score decides the confidence (40 is medium even if the worker said high)
    expect(r.contacts.find(c => c.email === 'ann.lee@betalabs.io')).toMatchObject({ confidence: 'medium' });
  });

  it('is skipped without SCRAPER_URL, and an unreachable worker is an error note, not a failure', async () => {
    const { fetch } = fakeFetch();
    const off = await setup(fetch, false);
    const r1 = await importAndDiscover(off.t, off.u.access);
    expect(r1.steps.find(s => s.step === 'scraper')).toMatchObject({ status: 'skipped' });
    await t?.cleanup();

    const down = await setup(fakeFetch({ up: false }).fetch, true);
    const r2 = await importAndDiscover(down.t, down.u.access);
    expect(r2.steps.find(s => s.step === 'scraper')).toMatchObject({ status: 'error' });
    expect(r2.contacts.map(c => c.email)).toEqual(['hr@betalabs.io']);
  });
});
