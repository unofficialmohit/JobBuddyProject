import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CoreDeps } from '@jobbuddy/core';
import type { CampaignView, ResumeView, TemplateView } from '@jobbuddy/shared';
import { createTestApp, signup, type TestApp } from '@api-test/helpers';

/* In-memory database only: companies are shared rows, test data must not reach a real project. */
const onRealDb = !!process.env.TEST_DATABASE_URL;

type Mailer = NonNullable<CoreDeps['mailer']>;
type Sent = Parameters<Mailer['send']>[1];

let clock = new Date('2026-12-21T05:00:00Z'); // Monday 10:30 in India
const advance = (minutes: number) => (clock = new Date(clock.getTime() + minutes * 60_000));
const sent: Sent[] = [];
const mailer: Mailer = {
  send(_creds, mail) {
    sent.push(mail);
    return Promise.resolve();
  },
};

const auth = (token: string) => ({ authorization: `Bearer ${token}` });
const pdf = (label: string) => Buffer.from(`%PDF-1.4\n% ${label}\n`).toString('base64');
let t: TestApp;
let u: Awaited<ReturnType<typeof signup>>;
let other: Awaited<ReturnType<typeof signup>>;

const add = async (token: string, fileName: string, name?: string) => {
  const res = await t.http
    .post('/api/v1/resumes')
    .set(auth(token))
    .send({ fileName, contentBase64: pdf(fileName), ...(name ? { name } : {}) });
  expect(res.status).toBe(201);
  return res.body.resume as ResumeView;
};
const list = async (token: string) =>
  ((await t.http.get('/api/v1/resumes').set(auth(token))).body.resumes as ResumeView[]).map(r => ({
    name: r.name,
    isDefault: r.isDefault,
  }));

beforeAll(async () => {
  t = await createTestApp({}, { mailer, now: () => clock });
  u = await signup(t, 'resumes');
  other = await signup(t, 'resumes-other');
});
afterAll(() => t.cleanup());

describe.skipIf(onRealDb)('several resumes', () => {
  let frontend: ResumeView;
  let backend: ResumeView;
  let third: ResumeView;

  it('the first resume is the default; the old single-resume endpoint edits the default', async () => {
    expect((await t.http.get('/api/v1/resumes').set(auth(u.access))).body.resumes).toEqual([]);
    frontend = await add(u.access, 'frontend.pdf', 'Frontend resume');
    expect(frontend).toMatchObject({ name: 'Frontend resume', isDefault: true });
    backend = await add(u.access, 'backend.pdf');
    expect(backend).toMatchObject({ name: 'backend', isDefault: false });

    const old = await t.http.get('/api/v1/resume').set(auth(u.access));
    expect(old.body.resume).toMatchObject({ id: frontend.id, isDefault: true });
    const put = await t.http
      .put('/api/v1/resume')
      .set(auth(u.access))
      .send({ fileName: 'new-frontend.pdf', contentBase64: pdf('new') });
    expect(put.body.resume).toMatchObject({ id: frontend.id, fileName: 'new-frontend.pdf', name: 'Frontend resume' });

    const bad = await t.http
      .post('/api/v1/resumes')
      .set(auth(u.access))
      .send({ fileName: 'x.pdf', contentBase64: Buffer.from('hello').toString('base64') });
    expect(bad.status).toBe(400);

    // over 2 MB is refused (and a body of that size still reaches validation, not the body-size limit)
    const big = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(2 * 1024 * 1024)]).toString('base64');
    for (const call of [
      t.http.post('/api/v1/resumes').set(auth(u.access)).send({ fileName: 'big.pdf', contentBase64: big }),
      t.http.put('/api/v1/resume').set(auth(u.access)).send({ fileName: 'big.pdf', contentBase64: big }),
    ]) {
      const res = await call;
      expect(res.status).toBe(400);
    }
    const justUnder = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(1024 * 1024)]).toString('base64');
    const fine = await t.http
      .post('/api/v1/resumes')
      .set(auth(u.access))
      .send({ fileName: 'ok.pdf', contentBase64: justUnder });
    expect(fine.status).toBe(201);
    await t.http.delete(`/api/v1/resumes/${fine.body.resume.id}`).set(auth(u.access));
  });

  it('renames, sets the default, and keeps resumes private to their owner', async () => {
    const renamed = await t.http.patch(`/api/v1/resumes/${backend.id}`).set(auth(u.access)).send({ name: 'Backend' });
    expect(renamed.body.resume.name).toBe('Backend');
    expect((await t.http.patch(`/api/v1/resumes/${backend.id}`).set(auth(u.access)).send({ name: '' })).status).toBe(
      400,
    );

    for (const call of [
      t.http.patch(`/api/v1/resumes/${backend.id}`).set(auth(other.access)).send({ name: 'Mine' }),
      t.http.post(`/api/v1/resumes/${backend.id}/default`).set(auth(other.access)),
      t.http.get(`/api/v1/resumes/${backend.id}/file`).set(auth(other.access)),
      t.http.delete(`/api/v1/resumes/${backend.id}`).set(auth(other.access)),
    ]) {
      expect((await call).status).toBe(404);
    }
    expect(await list(other.access)).toEqual([]);

    const file = await t.http.get(`/api/v1/resumes/${backend.id}/file`).set(auth(u.access));
    expect(file.status).toBe(200);
    expect(file.headers['content-type']).toContain('application/pdf');

    const made = await t.http.post(`/api/v1/resumes/${backend.id}/default`).set(auth(u.access));
    expect(made.body.resume.isDefault).toBe(true);
    expect(await list(u.access)).toEqual([
      { name: 'Backend', isDefault: true },
      { name: 'Frontend resume', isDefault: false },
    ]);
  });

  it('a campaign picks its own resume; only one of the user’s own', async () => {
    const tpl = ((await t.http.get('/api/v1/templates').set(auth(u.access))).body.templates as TemplateView[]).find(
      x => x.kind === 'initial',
    )!;
    const foreign = await add(other.access, 'foreign.pdf');
    const rejected = await t.http
      .post('/api/v1/campaigns')
      .set(auth(u.access))
      .send({ name: 'Bad', templateId: tpl.id, resumeId: foreign.id });
    expect(rejected.status).toBe(400);

    const own = await t.http
      .post('/api/v1/campaigns')
      .set(auth(u.access))
      .send({ name: 'Frontend roles', templateId: tpl.id, resumeId: frontend.id });
    expect(own.body.campaign).toMatchObject({ resumeId: frontend.id, resumeName: 'Frontend resume' });
    const plain = await t.http
      .post('/api/v1/campaigns')
      .set(auth(u.access))
      .send({ name: 'Any roles', templateId: tpl.id });
    expect(plain.body.campaign).toMatchObject({ resumeId: null, resumeName: 'Backend' }); // the default

    const patched = await t.http
      .patch(`/api/v1/campaigns/${plain.body.campaign.id}`)
      .set(auth(u.access))
      .send({ resumeId: foreign.id });
    expect(patched.status).toBe(400);
    const swapped = await t.http
      .patch(`/api/v1/campaigns/${plain.body.campaign.id}`)
      .set(auth(u.access))
      .send({ resumeId: frontend.id });
    expect(swapped.body.campaign.resumeName).toBe('Frontend resume');
    const cleared = await t.http
      .patch(`/api/v1/campaigns/${plain.body.campaign.id}`)
      .set(auth(u.access))
      .send({ resumeId: null });
    expect(cleared.body.campaign).toMatchObject({ resumeId: null, resumeName: 'Backend' });
  });

  it('sends the campaign’s resume, and the default when it has none', async () => {
    await t.http
      .put('/api/v1/profile')
      .set(auth(u.access))
      .send({
        name: 'Asha Rao',
        designations: ['React Native Developer'],
        skills: ['React Native', 'TypeScript'],
        experienceMonths: 40,
        workModes: ['remote'],
      });
    await t.http.put('/api/v1/settings/smtp').set(auth(u.access)).send({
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
    const tpl = ((await t.http.get('/api/v1/templates').set(auth(u.access))).body.templates as TemplateView[]).find(
      x => x.kind === 'initial',
    )!;
    const campaigns = (await t.http.get('/api/v1/campaigns').set(auth(u.access))).body.campaigns as CampaignView[];
    const withResume = campaigns.find(c => c.name === 'Frontend roles')!;
    const withDefault = campaigns.find(c => c.name === 'Any roles')!;
    expect(tpl.id).toBeTruthy();

    for (const [campaign, company, to] of [
      [withResume, 'Acme', 'nina@acme.dev'],
      [withDefault, 'Beta Labs', 'raj@betalabs.io'],
    ] as const) {
      const job = await t.http
        .post('/api/v1/jobs/import')
        .set(auth(u.access))
        .send({
          company,
          text: `Developer\nWe need React Native and TypeScript for our mobile app at ${company}. Remote in India.`,
        });
      await t.http.post('/api/v1/contacts').set(auth(u.access)).send({ company, email: to, name: 'Hiring Lead' });
      const drafted = await t.http
        .post(`/api/v1/campaigns/${campaign.id}/drafts`)
        .set(auth(u.access))
        .send({ items: [{ jobId: job.body.job.id }] });
      expect(drafted.body.result.created).toHaveLength(1);
      await t.http.post('/api/v1/emails/approve').set(auth(u.access)).send({ campaignId: campaign.id });
    }
    await t.core.engine.sendTick();
    advance(9);
    await t.core.engine.sendTick();
    const attachment = (to: string) => sent.find(m => m.to === to)?.attachment?.fileName;
    expect(attachment('nina@acme.dev')).toBe('new-frontend.pdf');
    expect(attachment('raj@betalabs.io')).toBe('backend.pdf'); // the default
  });

  it('deleting the default promotes the newest; deleted resumes fall back; the last one can go', async () => {
    third = await add(u.access, 'third.pdf', 'Third');
    const del = await t.http.delete(`/api/v1/resumes/${backend.id}`).set(auth(u.access)); // the default
    expect(del.status).toBe(204);
    expect(await list(u.access)).toEqual([
      { name: 'Third', isDefault: true },
      { name: 'Frontend resume', isDefault: false },
    ]);

    await t.http.delete(`/api/v1/resumes/${frontend.id}`).set(auth(u.access));
    const campaigns = (await t.http.get('/api/v1/campaigns').set(auth(u.access))).body.campaigns as CampaignView[];
    expect(campaigns.find(c => c.name === 'Frontend roles')).toMatchObject({ resumeId: null, resumeName: 'Third' });

    await t.http.delete(`/api/v1/resumes/${third.id}`).set(auth(u.access));
    expect(await list(u.access)).toEqual([]);
    expect((await t.http.get('/api/v1/resume').set(auth(u.access))).body.resume).toBeNull();
  });
});
