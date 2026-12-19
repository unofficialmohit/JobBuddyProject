import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CoreDeps } from '@jobbuddy/core';
import type { JobListResponse, RefreshResult } from '@jobbuddy/shared';
import { createTestApp, signup, type TestApp } from '@api-test/helpers';

/* A job stored from one board must not be stored again when another board lists it later. */
const onRealDb = !!process.env.TEST_DATABASE_URL;
const auth = (token: string) => ({ authorization: `Bearer ${token}` });

const state: { remotive: unknown[]; arbeitnow: unknown[] } = { remotive: [], arbeitnow: [] };
const fetch: NonNullable<CoreDeps['fetch']> = url => {
  if (url.includes('remotive.com')) return Promise.resolve(new Response(JSON.stringify({ jobs: state.remotive })));
  if (url.includes('arbeitnow.com'))
    return Promise.resolve(new Response(JSON.stringify({ data: url.includes('page=1') ? state.arbeitnow : [] })));
  return Promise.resolve(new Response('not found', { status: 404 }));
};

let t: TestApp;
let u: Awaited<ReturnType<typeof signup>>;
beforeAll(async () => {
  t = await createTestApp({}, { fetch });
  u = await signup(t, 'dedupe');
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
      workModes: ['remote'],
    });
});
afterAll(() => t.cleanup());

const refresh = async () =>
  (await t.http.post('/api/v1/jobs/refresh').set(auth(u.access))).body.result as RefreshResult;
const list = async () => (await t.http.get('/api/v1/jobs').set(auth(u.access))).body as JobListResponse;

describe.skipIf(onRealDb)('re-fetching a job already stored from another source', () => {
  it('keeps one row and fills its missing salary from the other board', async () => {
    state.remotive = [
      {
        id: 1,
        url: 'https://remotive.com/remote-jobs/software-dev/1',
        title: 'Frontend Developer',
        company_name: 'Acme Inc',
        candidate_required_location: 'Worldwide',
        publication_date: '2026-12-15T00:00:00Z',
        description: '<p>React and TypeScript.</p>',
      },
    ];
    expect((await refresh()).added).toBe(1);

    state.remotive = [];
    state.arbeitnow = [
      {
        slug: 'acme-frontend',
        company_name: 'ACME Ltd',
        title: 'Frontend Developer',
        remote: true,
        location: 'Berlin',
        url: 'https://www.arbeitnow.com/jobs/acme-frontend',
        description: 'Salary £60,000 - £70,000 a year. React and TypeScript.',
      },
    ];
    const second = await refresh();
    expect(second.added).toBe(0);
    expect(second.stats.find(s => s.source === 'arbeitnow')).toMatchObject({ fetched: 1 });

    const all = await list();
    expect(all.total).toBe(1);
    expect(all.jobs[0]).toMatchObject({ source: 'remotive', company: 'Acme Inc' });
    expect(all.jobs[0]!.salary).toMatchObject({ min: 60000, max: 70000 });
  });
});
