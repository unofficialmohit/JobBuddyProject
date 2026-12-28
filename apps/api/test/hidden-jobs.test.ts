import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { jobs, outboundEmails } from '@jobbuddy/db';
import type {
  BlockedCompany,
  EmailView,
  JobDetail,
  JobListResponse,
  RefreshResult,
  TemplateView,
} from '@jobbuddy/shared';
import { createTestApp, signup, type TestApp } from '@api-test/helpers';
import { inboxMail, mailFakes } from '@api-test/mail-fakes';

const onRealDb = !!process.env.TEST_DATABASE_URL;

const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
type Listing = { id: number; company_name: string; publication_date: string };
let listings: Listing[] = [
  { id: 1, company_name: 'Acme', publication_date: daysAgo(12) },
  { id: 2, company_name: 'Beta', publication_date: daysAgo(12) },
];
/** One job board with a React job per listing; every other source answers empty. */
const fetch = (url: string) => {
  const answer = url.includes('remotive.com')
    ? listings.map(l => ({
        ...l,
        url: `https://remotive.com/remote-jobs/software-dev/${l.id}`,
        title: 'React Developer',
        candidate_required_location: 'Worldwide',
        description: `<p>React and TypeScript at ${l.company_name}, listing ${l.id}. 2+ years of experience.</p>`,
      }))
    : [];
  return Promise.resolve(
    new Response(JSON.stringify({ jobs: answer, data: [], hits: [], jobPostings: [], facets: [] })),
  );
};

const { mailer, inbox, sent, receive } = mailFakes();
const auth = (token: string) => ({ authorization: `Bearer ${token}` });
let t: TestApp;
let u: Awaited<ReturnType<typeof signup>>;

const call = (method: 'get' | 'post' | 'put' | 'delete', path: string, body?: object) => {
  const req = t.http[method](`/api/v1${path}`).set(auth(u.access));
  return body ? req.send(body) : req;
};
const list = async (query = '') => {
  const res = (await call('get', `/jobs${query}`)).body as JobListResponse;
  expect(res.total).toBe(res.jobs.length); // the count leaves out the same jobs as the list
  return res.jobs.map(j => j.company).sort();
};
const refresh = async () => (await call('post', '/jobs/refresh')).body.result as RefreshResult;
const jobAt = async (company: string) => {
  const rows = await t.db.select().from(jobs);
  const views = await Promise.all(rows.map(async j => (await call('get', `/jobs/${j.id}`)).body.job as JobDetail));
  return views.find(j => j.company === company)!;
};
const email = async (jobId: string, to: string) =>
  (await call('post', `/jobs/${jobId}/send`, { to, subject: 'Hello', body: 'Hi', resumeId: null })).body
    .email as EmailView;

beforeAll(async () => {
  t = await createTestApp({}, { fetch, mailer, inbox });
  u = await signup(t, 'hidden');
  await call('put', '/profile', {
    name: 'Asha Rao',
    designations: ['React Developer'],
    skills: ['React', 'TypeScript'],
    experienceMonths: 40,
    workModes: ['remote'],
  });
  await call('put', '/settings/smtp', {
    preset: 'gmail',
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    user: 'asha.sender@gmail.com',
    password: 'app-password-1234',
    fromName: 'Asha Rao',
    imapHost: 'imap.gmail.com',
    imapPort: 993,
  });
  await refresh();
});
afterAll(() => t.cleanup());

describe.skipIf(onRealDb)('jobs left out of the lists', () => {
  it('jobs already emailed are hidden only when the user asks for it', async () => {
    const acme = await jobAt('Acme');
    await email(acme.id, 'hr@acme.dev');
    expect((await call('get', '/settings')).body.settings.jobs).toEqual({ hideEmailed: false });
    expect(await list()).toEqual(['Acme', 'Beta']);

    const on = await call('put', '/settings/jobs', { hideEmailed: true });
    expect(on.body.settings.jobs).toEqual({ hideEmailed: true });
    expect(await list()).toEqual(['Beta']);
    expect(await list('?sort=recent')).toEqual(['Beta']);
    expect((await call('get', `/jobs/${acme.id}`)).status).toBe(200); // still there, e.g. from the outbox
    expect((await call('put', '/settings/jobs', { hideEmailed: 'yes' })).status).toBe(400);

    await call('put', '/settings/jobs', { hideEmailed: false });
    expect(await list()).toEqual(['Acme', 'Beta']);
    await call('put', '/settings/jobs', { hideEmailed: true });
  });

  it('an email that bounced did not reach anyone: the job stays', async () => {
    const beta = await jobAt('Beta');
    const mail = await email(beta.id, 'gone@beta.dev');
    expect(await list()).toEqual([]);
    receive([
      inboxMail({
        uid: 1,
        from: 'mailer-daemon@googlemail.com',
        subject: 'Delivery Status Notification (Failure)',
        text: `Action: failed\nStatus: 5.1.1\n\nMessage-ID: ${sent.at(-1)!.messageId}`,
      }),
    ]);
    await t.core.engine.checkInbox(u.userId);
    expect((await call('get', `/emails/${mail.id}`)).body.email.status).toBe('bounced');
    expect(await list()).toEqual(['Beta']);
  });

  it('a job the company posts again is a new job: it shows, with the new link', async () => {
    const before = await jobAt('Acme');
    // the same listing with a renewed date is not a new job
    listings = [{ id: 1, company_name: 'Acme', publication_date: daysAgo(1) }, listings[1]!];
    await refresh();
    expect(await list()).toEqual(['Beta']);

    listings = [{ id: 9, company_name: 'Acme', publication_date: daysAgo(0) }, listings[1]!];
    await refresh();
    expect(await list()).toEqual(['Acme', 'Beta']);
    const after = await jobAt('Acme');
    expect(after).toMatchObject({ id: before.id, url: 'https://remotive.com/remote-jobs/software-dev/9' });
    expect(after.description).toContain('listing 9');

    await email(after.id, 'hr2@acme.dev'); // emailed for the new posting too
    expect(await list()).toEqual(['Beta']);
    await call('put', '/settings/jobs', { hideEmailed: false });
  });

  it('a blocked company’s jobs are left out until it is unblocked', async () => {
    const acme = await jobAt('Acme');
    expect(acme).toMatchObject({ companyBlocked: false, companyWaiting: 0 });
    const res = await call('put', `/companies/${acme.companyId}/block`);
    expect(res.body).toMatchObject({ blocked: [{ id: acme.companyId, name: 'Acme' }], cancelled: 0 });
    expect(await list()).toEqual(['Beta']);
    expect(await list('?q=acme')).toEqual([]);
    expect((await jobAt('Acme')).companyBlocked).toBe(true);
    await call('put', `/companies/${acme.companyId}/block`); // twice is fine
    expect((await call('get', '/companies/blocked')).body.blocked).toHaveLength(1);

    // new jobs of the company are not counted as found, and are there once it is unblocked
    await t.db.delete(jobs).where(eq(jobs.id, acme.id));
    const found = await refresh();
    expect(found).toMatchObject({ added: 1, scored: 0 });
    expect(await list()).toEqual(['Beta']);
    const off = await call('delete', `/companies/${acme.companyId}/block`);
    expect(off.body).toEqual({ blocked: [] as BlockedCompany[] });
    expect(await list()).toEqual(['Acme', 'Beta']);

    expect((await call('put', '/companies/00000000-0000-4000-8000-000000000000/block')).status).toBe(404);
    expect((await t.http.get('/api/v1/companies/blocked')).status).toBe(401);
  });

  it('blocking says how many emails still wait, and cancels them only when asked', async () => {
    const beta = await jobAt('Beta');
    const templates = (await call('get', '/templates')).body.templates as TemplateView[];
    const campaign = await call('post', '/campaigns', {
      name: 'C',
      templateId: templates.find(x => x.kind === 'initial')!.id,
      followUpTemplateIds: [templates.find(x => x.kind === 'follow_up')!.id],
    });
    await call('post', '/contacts', { company: 'Beta', email: 'raj@beta.dev', name: 'Raj' });
    await call('put', '/settings/sending', { companyCooldownDays: 0 });
    await call('post', `/campaigns/${campaign.body.campaign.id}/drafts`, { items: [{ jobId: beta.id }] });
    expect((await jobAt('Beta')).companyWaiting).toBe(2); // the first email and its follow-up

    const waiting = async () =>
      (await t.db.select().from(outboundEmails).where(eq(outboundEmails.status, 'draft'))).length;
    expect((await call('put', `/companies/${beta.companyId}/block`)).body.cancelled).toBe(0);
    expect(await waiting()).toBe(2);
    const res = await call('put', `/companies/${beta.companyId}/block`, { cancelEmails: true });
    expect(res.body.cancelled).toBe(2);
    expect(await waiting()).toBe(0);
  });
});
