import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CoreDeps } from '@jobbuddy/core';
import type { ContactListResponse, ContactView, DiscoveryResult } from '@jobbuddy/shared';
import { createTestApp, signup, type TestApp } from '@api-test/helpers';

/* Runs on the in-memory database only: companies are shared rows, test data must not reach a real project. */
const onRealDb = !!process.env.TEST_DATABASE_URL;

const json = (body: unknown) => new Response(JSON.stringify(body));
let hunterCalls = 0;

/** Fake network: Beta Labs' site and Hunter answer; everything else is a 404. No real request is ever made. */
const fetch: NonNullable<CoreDeps['fetch']> = url => {
  if (url === 'https://betalabs.io/robots.txt') return Promise.resolve(new Response('User-agent: *\nAllow: /'));
  if (url === 'https://betalabs.io/careers')
    return Promise.resolve(new Response('<p>Send your CV to hr@betalabs.io</p>'));
  if (url.startsWith('https://api.hunter.io/v2/domain-search')) {
    hunterCalls++;
    return Promise.resolve(
      json({
        data: {
          domain: 'betalabs.io',
          emails: [
            {
              value: 'meera@betalabs.io',
              first_name: 'Meera',
              last_name: 'Iyer',
              position: 'Recruiter',
              confidence: 97,
              verification: { status: 'valid' },
            },
          ],
        },
      }),
    );
  }
  return Promise.resolve(new Response('', { status: 404 }));
};

const auth = (token: string) => ({ authorization: `Bearer ${token}` });
const profile = {
  name: 'Test User',
  designations: ['Frontend Developer'],
  skills: ['React', 'TypeScript'],
  experienceMonths: 36,
  workModes: ['remote'],
};

let t: TestApp;
let u: Awaited<ReturnType<typeof signup>>;

const importJob = async (company: string, text: string): Promise<string> => {
  const res = await t.http.post('/api/v1/jobs/import').set(auth(u.access)).send({ company, text });
  expect(res.status).toBe(201);
  return res.body.job.id as string;
};
const discover = async (jobId: string, force = false): Promise<DiscoveryResult> => {
  const res = await t.http.post(`/api/v1/jobs/${jobId}/contacts/discover`).set(auth(u.access)).send({ force });
  expect(res.status).toBe(200);
  return res.body.result as DiscoveryResult;
};
const stepOf = (r: DiscoveryResult, step: string) => r.steps.find(s => s.step === step)!;

beforeAll(async () => {
  t = await createTestApp(
    { hunter: { apiKey: 'env-hunter' } },
    { fetch, hasMx: d => Promise.resolve(d === 'gamma.dev'), sleep: () => Promise.resolve() },
  );
  u = await signup(t, 'contacts');
  await t.http.put('/api/v1/profile').set(auth(u.access)).send(profile);
});
afterAll(() => t.cleanup());

describe.skipIf(onRealDb)('contact discovery', () => {
  it('the API finders run first: a confident result stops the waterfall before the free methods', async () => {
    const before = hunterCalls;
    const id = await importJob(
      'Acme',
      'Frontend Developer\nReact role. Apply by writing to careers@acme.dev with your CV.',
    );
    const r = await discover(id);
    expect(hunterCalls).toBe(before + 1);
    expect(r.steps[0]!.step).toBe('hunter');
    expect(stepOf(r, 'hunter')).toMatchObject({ status: 'found', found: 1 });
    expect(stepOf(r, 'job_post').status).toBe('skipped');
    expect(r.contacts.map(c => [c.email, c.source])).toEqual([['meera@betalabs.io', 'hunter']]);
  });

  it('with the API finders turned off, an email in the job post stops the waterfall', async () => {
    const off = await t.http
      .put('/api/v1/contacts/finders')
      .set(auth(u.access))
      .send({ disabled: ['hunter'] });
    expect(off.status).toBe(200);
    const before = hunterCalls;
    const id = await importJob(
      'Zeta Works',
      'Frontend Developer\nReact role. Apply by writing to careers@zetaworks.dev with your CV.',
    );
    const r = await discover(id);
    expect(r.contacts.map(c => [c.email, c.source, c.confidence])).toEqual([
      ['careers@zetaworks.dev', 'job_post', 'high'],
    ]);
    expect(stepOf(r, 'hunter')).toMatchObject({ status: 'skipped', note: 'turned off' });
    expect(stepOf(r, 'website').status).toBe('skipped');
    expect(hunterCalls).toBe(before);
    await t.http.put('/api/v1/contacts/finders').set(auth(u.access)).send({ disabled: [] });
  });

  it('a finder service first; repeated runs use the cache unless forced', async () => {
    const before = hunterCalls;
    const id = await importJob(
      'Beta Labs',
      'Frontend Developer\nWe build tools. Learn more at https://betalabs.io/about today.',
    );
    const r = await discover(id);
    expect(r.domain).toBe('betalabs.io');
    expect(stepOf(r, 'hunter')).toMatchObject({ status: 'found', found: 1 });
    expect(stepOf(r, 'website').status).toBe('skipped'); // stopped: Hunter found a verified recruiter
    expect(hunterCalls).toBe(before + 1);

    // Hunter ran in the last 30 days: it is not asked (or paid) again
    const again = await discover(id);
    expect(stepOf(again, 'hunter').status).toBe('cached');
    expect(hunterCalls).toBe(before + 1);
  });

  it('streams the lookup steps and closes with a done event when the lookup ends', async () => {
    const id = await importJob(
      'Theta Co',
      'Frontend Developer\nReact role. Apply by writing to careers@thetaco.dev with your CV.',
    );
    const streaming = t.http
      .get(`/api/v1/jobs/${id}/contacts/discover/stream?wait=5000`)
      .set(auth(u.access))
      .buffer(true)
      .parse((r, cb) => {
        let text = '';
        r.on('data', (c: Buffer) => (text += c.toString()));
        r.on('end', () => cb(null, text));
      })
      .then(r => r);
    await new Promise(r => setTimeout(r, 100));
    await discover(id);
    const res = await streaming;
    expect(res.headers['content-type']).toContain('text/event-stream');
    expect(res.body).toContain('data: {"step":"hunter"}');
    expect((res.body as string).trimEnd().endsWith('event: done\ndata: {}')).toBe(true);
  });

  it('cached steps are reported, and force reruns them', async () => {
    const id = await importJob('Delta', 'Frontend Developer\nNo links in this post at all, just React work for you.');
    const first = await discover(id);
    expect(first.domain).toBe('betalabs.io'); // Hunter found a domain from the company name (fixture answers for any)
    const second = await discover(id);
    expect(['cached', 'skipped']).toContain(stepOf(second, 'hunter').status);
    await discover(id, true);
    expect(hunterCalls).toBeGreaterThanOrEqual(2);
  });

  it('guessed inboxes only for a domain with a mail server, and only when nothing real was found', async () => {
    const t2 = await createTestApp(
      {},
      { fetch, hasMx: d => Promise.resolve(d === 'gamma.dev'), sleep: () => Promise.resolve() },
    );
    try {
      const v = await signup(t2, 'pattern');
      await t2.http.put('/api/v1/profile').set(auth(v.access)).send(profile);
      const job = await t2.http.post('/api/v1/jobs/import').set(auth(v.access)).send({
        company: 'Gamma',
        text: 'Frontend Developer\nSee https://gamma.dev for more about us and our React work.',
      });
      const res = await t2.http.post(`/api/v1/jobs/${job.body.job.id}/contacts/discover`).set(auth(v.access)).send({});
      const r = res.body.result as DiscoveryResult;
      expect(stepOf(r, 'hunter').note).toBe('no API key');
      expect(r.contacts.map(c => [c.email, c.source, c.confidence, c.verified])).toEqual([
        ['careers@gamma.dev', 'pattern', 'low', false],
        ['hr@gamma.dev', 'pattern', 'low', false],
        ['jobs@gamma.dev', 'pattern', 'low', false],
      ]);
    } finally {
      await t2.cleanup();
    }
  });

  it('email finders: status per step, and turned-off steps are skipped with a note', async () => {
    const t2 = await createTestApp(
      {},
      { fetch, hasMx: d => Promise.resolve(d === 'gamma.dev'), sleep: () => Promise.resolve() },
    );
    try {
      const v = await signup(t2, 'finders');
      await t2.http.put('/api/v1/profile').set(auth(v.access)).send(profile);
      const list = (await t2.http.get('/api/v1/contacts/finders').set(auth(v.access))).body.finders as {
        finder: string;
        enabled: boolean;
        ready: boolean;
        needs: string | null;
      }[];
      const by = (f: string) => list.find(x => x.finder === f)!;
      expect(list.map(x => x.finder)).not.toContain('job_post');
      expect(by('hunter')).toMatchObject({ enabled: true, ready: false, needs: 'key' });
      expect(by('ai')).toMatchObject({ ready: false, needs: 'ai' });
      expect(by('scraper')).toMatchObject({ ready: false, needs: 'scraper' });
      expect(by('pattern')).toMatchObject({ ready: true, needs: null });

      const put = await t2.http
        .put('/api/v1/contacts/finders')
        .set(auth(v.access))
        .send({ disabled: ['pattern', 'website'] });
      expect(put.status).toBe(200);
      expect((put.body.finders as typeof list).filter(x => !x.enabled).map(x => x.finder)).toEqual([
        'website',
        'pattern',
      ]);
      expect(
        (
          await t2.http
            .put('/api/v1/contacts/finders')
            .set(auth(v.access))
            .send({ disabled: ['job_post'] })
        ).status,
      ).toBe(400);

      const job = await t2.http.post('/api/v1/jobs/import').set(auth(v.access)).send({
        company: 'Gamma',
        text: 'Frontend Developer\nSee https://gamma.dev for more about us and our React work.',
      });
      const res = await t2.http.post(`/api/v1/jobs/${job.body.job.id}/contacts/discover`).set(auth(v.access)).send({});
      const r = res.body.result as DiscoveryResult;
      expect(stepOf(r, 'pattern')).toMatchObject({ status: 'skipped', note: 'turned off' });
      expect(stepOf(r, 'website')).toMatchObject({ status: 'skipped', note: 'turned off' });
      expect(r.contacts).toEqual([]);
    } finally {
      await t2.cleanup();
    }
  });

  it('manual add, CSV import, list with cursor, delete; other users see nothing', async () => {
    const add = await t.http
      .post('/api/v1/contacts')
      .set(auth(u.access))
      .send({ email: 'Raj@Zeta.in', name: 'Raj', role: 'HR Manager', company: 'Zeta' });
    expect(add.status).toBe(201);
    expect(add.body.contact).toMatchObject({
      email: 'raj@zeta.in',
      source: 'manual',
      confidence: 'high',
      company: 'Zeta',
    });

    const csv = 'email,name,company\nraj@zeta.in,Raj,Zeta\nlee@omega.io,Lee,Omega\nbad,,Omega\n';
    const imp = await t.http.post('/api/v1/contacts/import').set(auth(u.access)).send({ csv });
    expect(imp.body.result).toEqual({
      added: 1,
      skipped: 1,
      errors: [{ line: 4, message: expect.any(String) as string }],
    });

    const seen: ContactView[] = [];
    let cursor: string | null = null;
    do {
      const page: ContactListResponse = (
        await t.http.get(`/api/v1/contacts?limit=2${cursor ? `&cursor=${cursor}` : ''}`).set(auth(u.access))
      ).body;
      seen.push(...page.contacts);
      cursor = page.nextCursor;
    } while (cursor);
    expect(new Set(seen.map(c => c.email)).size).toBe(seen.length);
    expect(seen.map(c => c.email)).toEqual(
      expect.arrayContaining(['raj@zeta.in', 'lee@omega.io', 'meera@betalabs.io']),
    );
    const search = (await t.http.get('/api/v1/contacts?q=omega').set(auth(u.access))).body as ContactListResponse;
    expect(search.contacts.map(c => c.email)).toEqual(['lee@omega.io']);

    const other = await signup(t, 'contacts-other');
    expect(
      ((await t.http.get('/api/v1/contacts').set(auth(other.access))).body as ContactListResponse).contacts,
    ).toEqual([]);
    expect((await t.http.delete(`/api/v1/contacts/${add.body.contact.id}`).set(auth(other.access))).status).toBe(404);
    expect((await t.http.delete(`/api/v1/contacts/${add.body.contact.id}`).set(auth(u.access))).status).toBe(204);
  });

  it('discovery needs the job in your list', async () => {
    const other = await signup(t, 'contacts-nojob');
    const anyJob = await importJob(
      'Acme',
      'Frontend Developer\nReact role. Apply by writing to careers@acme.dev with your CV.',
    );
    expect(
      (await t.http.post(`/api/v1/jobs/${anyJob}/contacts/discover`).set(auth(other.access)).send({})).status,
    ).toBe(404);
    expect((await t.http.post('/api/v1/jobs/nope/contacts/discover').set(auth(u.access)).send({})).status).toBe(404);
  });
});
