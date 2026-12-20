import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { schedulerLocks } from '@jobbuddy/db';
import type { BoardView, JobListResponse, JobSourceStatus, JobView, RefreshResult } from '@jobbuddy/shared';
import { createTestApp, signup, type TestApp } from '@api-test/helpers';
import { jobsFetch } from '@api-test/jobs-fixtures';

/*
 * Jobs are one shared table, so these tests run on the in-memory database only:
 * fixture jobs must never land in a real Supabase project.
 */
const onRealDb = !!process.env.TEST_DATABASE_URL;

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

let t: TestApp;
let u: Awaited<ReturnType<typeof signup>>;
let firstRun: RefreshResult;

beforeAll(async () => {
  t = await createTestApp({}, { fetch: jobsFetch });
  u = await signup(t, 'jobs');
});
afterAll(() => t.cleanup());

const list = async (query = ''): Promise<JobListResponse> => {
  const res = await t.http.get(`/api/v1/jobs${query}`).set(auth(u.access));
  expect(res.status).toBe(200);
  return res.body as JobListResponse;
};

describe.skipIf(onRealDb)('jobs', () => {
  it('needs a profile before refreshing', async () => {
    const res = await t.http.post('/api/v1/jobs/refresh').set(auth(u.access));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('PROFILE_REQUIRED');
  });

  it('refresh fetches, filters, dedupes, stores and scores', async () => {
    expect((await t.http.put('/api/v1/profile').set(auth(u.access)).send(profile)).status).toBe(200);
    const res = await t.http.post('/api/v1/jobs/refresh').set(auth(u.access));
    expect(res.status).toBe(200);
    firstRun = res.body.result;
    // Okta engineer (greenhouse + remotive copy → once), US-only remote, worldwide remote; Account Executive filtered out
    expect(firstRun.added).toBe(3);
    expect(firstRun.scored).toBe(3);
    const stat = (s: string) => firstRun.stats.find(x => x.source === s);
    expect(stat('greenhouse')).toMatchObject({ fetched: 1, kept: 1 });
    expect(stat('remotive')).toMatchObject({ fetched: 2, kept: 1 });
    expect(firstRun.buckets.rejected).toBeGreaterThanOrEqual(1);
  });

  it('lists by score with reasons; dismissed hidden; rejected available by filter', async () => {
    const all = await list();
    expect(all.total).toBe(3);
    const scores = all.jobs.map(j => j.match.score);
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
    const okta = all.jobs.find(j => j.company === 'Okta')!;
    expect(okta).toMatchObject({ source: 'greenhouse', location: 'Bengaluru, India', workMode: 'hybrid' });
    expect(okta.match.bucket).toBe('qualified');
    expect(okta.match.reasons.map(r => r.factor)).toContain('skills');

    const rejected = await list('?bucket=rejected');
    expect(rejected.jobs.map(j => j.company)).toEqual(['Stateside']);
    expect(rejected.jobs[0]!.match.reasons.find(r => r.factor === 'location')!.text).toMatch(
      /not open to your country/,
    );
  });

  it('cursor pagination walks every job once, for both sorts', async () => {
    for (const sort of ['score', 'recent']) {
      const full = (await list(`?sort=${sort}`)).jobs.map(j => j.id);
      const seen: string[] = [];
      let cursor: string | null = null;
      do {
        const page: JobListResponse = await list(`?sort=${sort}&limit=1${cursor ? `&cursor=${cursor}` : ''}`);
        seen.push(...page.jobs.map(j => j.id));
        cursor = page.nextCursor;
      } while (cursor);
      expect(seen).toEqual(full);
    }
    expect((await list('?cursor=garbage')).jobs).toHaveLength(3); // a bad cursor starts from the top
  });

  it('job detail has the description; other users and bad ids get 404', async () => {
    const [job] = (await list()).jobs as [JobView];
    const res = await t.http.get(`/api/v1/jobs/${job.id}`).set(auth(u.access));
    expect(res.status).toBe(200);
    expect(res.body.job.description.length).toBeGreaterThan(5);

    const other = await signup(t, 'jobs-other');
    expect((await t.http.get(`/api/v1/jobs/${job.id}`).set(auth(other.access))).status).toBe(404);
    expect((await t.http.get('/api/v1/jobs/not-a-uuid').set(auth(u.access))).status).toBe(404);
    expect((await t.http.get('/api/v1/jobs')).status).toBe(401);
  });

  it('shortlist, dismiss and undo', async () => {
    const [job] = (await list()).jobs as [JobView];
    const act = (action: string) => t.http.patch(`/api/v1/jobs/${job.id}/match`).set(auth(u.access)).send({ action });

    expect((await act('shortlist')).body.job.match.status).toBe('shortlisted');
    expect((await act('dismiss')).body.job.match.status).toBe('dismissed');
    expect((await list()).jobs.map(j => j.id)).not.toContain(job.id);
    expect((await list('?status=dismissed')).jobs.map(j => j.id)).toEqual([job.id]);
    expect((await act('undo')).body.job.match.status).toBe('shortlisted');
    expect((await act('explode')).status).toBe(400);
  });

  it('a second refresh adds nothing new and keeps statuses', async () => {
    const res = await t.http.post('/api/v1/jobs/refresh').set(auth(u.access));
    expect(res.body.result).toMatchObject({ added: 0, scored: 0 });
    expect((await list('?status=shortlisted')).total).toBe(1);
    const last = await t.http.get('/api/v1/jobs/refresh/last').set(auth(u.access));
    expect(last.body.last.trigger).toBe('manual');
  });

  it('streams live refresh progress and closes with a done event when the refresh ends', async () => {
    const stream = t.http
      .get('/api/v1/jobs/refresh/stream?wait=5000')
      .set(auth(u.access))
      .buffer(true)
      .parse((res, cb) => {
        let text = '';
        res.on('data', (c: Buffer) => (text += c.toString()));
        res.on('end', () => cb(null, text));
      });
    // open the stream first, then start the refresh (the test sources answer at once)
    const streaming = stream.then(r => r);
    await new Promise(r => setTimeout(r, 100));
    await t.http.post('/api/v1/jobs/refresh').set(auth(u.access));
    const res = await streaming;
    expect(res.headers['content-type']).toContain('text/event-stream');
    const body = res.body as string;
    expect(body).toContain('data: {"progress":');
    expect(body.trimEnd().endsWith('event: done\ndata: {}')).toBe(true);
  });

  it('closes the stream at once when no refresh runs and none is waited for', async () => {
    const res = await t.http
      .get('/api/v1/jobs/refresh/stream?wait=0')
      .set(auth(u.access))
      .buffer(true)
      .parse((r, cb) => {
        let text = '';
        r.on('data', (c: Buffer) => (text += c.toString()));
        r.on('end', () => cb(null, text));
      });
    expect(res.body).toBe('event: done\ndata: {}\n\n');
  });

  it('lists job sources with their last outcome, and a source turned off is skipped', async () => {
    const sources = async () => {
      const res = await t.http.get('/api/v1/jobs/sources').set(auth(u.access));
      expect(res.status).toBe(200);
      return res.body.sources as JobSourceStatus[];
    };
    const of = (list: JobSourceStatus[], s: string) => list.find(x => x.source === s)!;

    const before = await sources();
    expect(before.some(x => x.source === ('manual' as string))).toBe(false);
    expect(of(before, 'remotive')).toMatchObject({ enabled: true, ready: true, needs: null });
    expect(of(before, 'remotive').last).toMatchObject({ fetched: 2 });
    // no keys in tests: key-based sources say what they need
    expect(before.some(x => x.source === ('careerjet' as string))).toBe(false);
    for (const keyed of ['jooble', 'findwork']) expect(of(before, keyed)).toMatchObject({ ready: false, needs: 'key' });

    const off = await t.http
      .put('/api/v1/jobs/sources')
      .set(auth(u.access))
      .send({ disabled: ['remotive'] });
    expect(off.status).toBe(200);
    expect(of(off.body.sources as JobSourceStatus[], 'remotive').enabled).toBe(false);
    const run = await t.http.post('/api/v1/jobs/refresh').set(auth(u.access));
    expect((run.body.result as RefreshResult).stats.some(x => x.source === 'remotive')).toBe(false);

    const bad = await t.http
      .put('/api/v1/jobs/sources')
      .set(auth(u.access))
      .send({ disabled: ['nope'] });
    expect(bad.status).toBe(400);
    await t.http.put('/api/v1/jobs/sources').set(auth(u.access)).send({ disabled: [] });
    expect(of(await sources(), 'remotive').enabled).toBe(true);
  });

  it('only one refresh per user at a time', async () => {
    await t.db
      .insert(schedulerLocks)
      .values({ name: `refresh:${u.userId}`, holder: 'someone-else', expiresAt: new Date(Date.now() + 60_000) });
    const res = await t.http.post('/api/v1/jobs/refresh').set(auth(u.access));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('BUSY');
    // an expired lock is taken over
    await t.db.update(schedulerLocks).set({ expiresAt: new Date(Date.now() - 1000) });
    expect((await t.http.post('/api/v1/jobs/refresh').set(auth(u.access))).status).toBe(200);
  });

  it('imports a pasted link (same row as the scan) and pasted text (new row, always scored)', async () => {
    const before = (await list()).total;
    const link = await t.http
      .post('/api/v1/jobs/import')
      .set(auth(u.access))
      .send({ url: 'https://job-boards.greenhouse.io/okta/jobs/1' });
    expect(link.status).toBe(201);
    expect(link.body.job.company).toBe('Okta');
    expect((await list()).total).toBe(before);

    const text = await t.http
      .post('/api/v1/jobs/import')
      .set(auth(u.access))
      .send({ text: 'Barista\nMake coffee for our office in Pune. Morning shifts, great team.', company: 'Bean Co' });
    expect(text.status).toBe(201);
    expect(text.body.job).toMatchObject({ source: 'manual', title: 'Barista', company: 'Bean Co' });
    expect(text.body.job.match.bucket).toBe('rejected');

    const bad = await t.http.post('/api/v1/jobs/import').set(auth(u.access)).send({});
    expect(bad.status).toBe(400);
  });

  it('boards: seeded list, add a careers page, reject unknown links', async () => {
    const boards = await t.http.get('/api/v1/jobs/boards').set(auth(u.access));
    expect(boards.body.boards.length).toBeGreaterThan(20);
    expect((boards.body.boards as BoardView[]).every(b => b.seeded)).toBe(true);

    const added = await t.http
      .post('/api/v1/jobs/boards')
      .set(auth(u.access))
      .send({ url: 'https://jobs.lever.co/newco', company: 'NewCo' });
    expect(added.status).toBe(201);
    expect(added.body.board).toMatchObject({ type: 'lever', slug: 'newco', seeded: false });
    const again = await t.http.get('/api/v1/jobs/boards').set(auth(u.access));
    expect((again.body.boards as BoardView[]).some(b => b.slug === 'newco')).toBe(true);

    const unknown = await t.http
      .post('/api/v1/jobs/boards')
      .set(auth(u.access))
      .send({ url: 'https://example.com/careers' });
    expect(unknown.status).toBe(400);
  });

  it('scheduler refreshes users who are due, once', async () => {
    const due = await signup(t, 'jobs-due');
    await t.http.put('/api/v1/profile').set(auth(due.access)).send(profile);
    const scheduler = t.core.startScheduler({ tickMs: 3_600_000 });
    try {
      await scheduler.tick();
    } finally {
      scheduler.stop();
    }
    const last = await t.http.get('/api/v1/jobs/refresh/last').set(auth(due.access));
    expect(last.body.last).toMatchObject({ trigger: 'schedule' });
    // the user who refreshed by hand a moment ago was not due
    const mine = await t.http.get('/api/v1/jobs/refresh/last').set(auth(u.access));
    expect(mine.body.last.trigger).toBe('manual');
    expect((await list()).total).toBeGreaterThan(0);
  });
});
