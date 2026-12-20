import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CoreDeps } from '@jobbuddy/core';
import {
  type CampaignView,
  type DraftResult,
  type EmailDetail,
  type EmailView,
  type JobCampaign,
  type ResumeMatch,
  type TemplateView,
} from '@jobbuddy/shared';
import { createTestApp, signup, type TestApp } from '@api-test/helpers';

/* In-memory database only: companies are shared rows, test data must not reach a real project. */
const onRealDb = !!process.env.TEST_DATABASE_URL;

type Mailer = NonNullable<CoreDeps['mailer']>;
type Inbox = NonNullable<CoreDeps['inbox']>;
type Sent = Parameters<Mailer['send']>[1];
type InboxMsg = Awaited<ReturnType<Inbox['scan']>>['messages'][number];

/* ---------- fakes: clock, mailer, inbox, AI ---------- */

let clock = new Date('2026-12-21T05:00:00Z'); // Monday 10:30 in India
const advance = (minutes: number) => (clock = new Date(clock.getTime() + minutes * 60_000));

const sent: Sent[] = [];
const failNext: unknown[] = [];
const mailer: Mailer = {
  send(_creds, mail) {
    const err = failNext.shift();
    if (err) return Promise.reject(err as Error);
    sent.push(mail);
    return Promise.resolve();
  },
};

let incoming: InboxMsg[] = [];
const scans: unknown[] = [];
const inbox: Inbox = {
  scan(_creds, state, _since, wanted) {
    scans.push(state);
    const messages = incoming.filter(m => wanted(m).want);
    incoming = [];
    return Promise.resolve({ messages, state: { uidValidity: '7', lastUid: 100 + scans.length } });
  },
};

const json = (body: unknown) => new Response(JSON.stringify(body));
const fetch: NonNullable<CoreDeps['fetch']> = (url, init) => {
  if (url === 'https://api.openai.com/v1/chat/completions') {
    const body = JSON.parse(init!.body as string) as { messages: { content: string }[] };
    const system = body.messages[0]!.content;
    const content = system.includes('rewrite job-application emails')
      ? JSON.stringify({ subject: 'Polished subject', body: 'Polished body' })
      : system.includes('tailor one resume')
        ? JSON.stringify({
            score: 64,
            summary: 'Good React Native base; no Kotlin shown.',
            strengths: ['React Native', 'TypeScript'],
            gaps: [
              { item: 'Native Android', why: 'Low priority', fix: 'Add if true', importance: 'low' },
              {
                item: 'Kotlin',
                why: 'The posting asks for native modules',
                fix: 'Add a Kotlin project',
                importance: 'high',
              },
            ],
            missingKeywords: ['Kotlin', 'Kotlin'],
          })
        : system.includes('judge how well')
          ? '{"score": 4.4, "reason": "React Native and TypeScript match; no native Kotlin."}'
          : system.includes('You read a resume')
            ? JSON.stringify({ name: 'Asha Rao', email: 'asha@mail.com', designations: ['React Native Developer'] })
            : 'I have shipped React Native apps used by thousands of riders, in the TypeScript stack this role uses.';
    return Promise.resolve(json({ choices: [{ message: { content } }] }));
  }
  return Promise.resolve(new Response('', { status: 404 }));
};

const auth = (token: string) => ({ authorization: `Bearer ${token}` });
let t: TestApp;
let u: Awaited<ReturnType<typeof signup>>;
const jobs: Record<string, string> = {};

const importJob = async (company: string, title: string) => {
  const text = `${title}\nWe need React Native and TypeScript for our mobile app. Remote in India.`;
  const res = await t.http.post('/api/v1/jobs/import').set(auth(u.access)).send({ company, text });
  expect(res.status).toBe(201);
  return res.body.job.id as string;
};
const addContact = async (company: string, email: string, name: string, role: string) => {
  const res = await t.http.post('/api/v1/contacts').set(auth(u.access)).send({ company, email, name, role });
  expect(res.status).toBe(201);
};
const emails = async (q: string): Promise<EmailView[]> => {
  const res = await t.http.get(`/api/v1/emails?${q}`).set(auth(u.access));
  expect(res.status).toBe(200);
  return res.body.emails as EmailView[];
};
/** The main campaign's thread to an address (the "Second" campaign also drafts to one of them). */
const thread = async (to: string) =>
  (await emails('limit=100')).filter(e => e.to === to && e.campaign !== 'Second').sort((a, b) => a.step - b.step);

beforeAll(async () => {
  t = await createTestApp({}, { fetch, mailer, inbox, now: () => clock });
  u = await signup(t, 'outreach');
  await t.http
    .put('/api/v1/profile')
    .set(auth(u.access))
    .send({
      name: 'Asha Rao',
      phone: '+91 98765 43210',
      links: { github: 'https://github.com/asha' },
      designations: ['React Native Developer'],
      skills: ['React Native', 'TypeScript'],
      experienceMonths: 40,
      workModes: ['remote'],
    });
  jobs.acme = await importJob('Acme', 'React Native Developer');
  jobs.acme2 = await importJob('Acme', 'Senior Mobile Developer');
  jobs.beta = await importJob('Beta Labs', 'Mobile Engineer');
  jobs.gamma = await importJob('Gamma', 'React Native Engineer');
  jobs.delta = await importJob('Delta', 'App Developer');
  await addContact('Acme', 'nina@acme.dev', 'Nina Shah', 'Technical Recruiter');
  await addContact('Beta Labs', 'raj@betalabs.io', 'Raj Mehta', 'HR Manager');
  await addContact('Gamma', 'careers@gamma.dev', 'Careers Team', 'Careers inbox');
});
afterAll(() => t.cleanup());

describe.skipIf(onRealDb)('cold email: draft, review, send, track', () => {
  let campaign: CampaignView;
  let templates: TemplateView[];

  it('starter templates and a campaign with two follow-ups', async () => {
    const res = await t.http.get('/api/v1/templates').set(auth(u.access));
    templates = res.body.templates as TemplateView[];
    expect(templates.filter(x => x.kind === 'initial')).toHaveLength(3);
    expect(templates.filter(x => x.kind === 'follow_up')).toHaveLength(2);

    const bad = await t.http
      .post('/api/v1/templates')
      .set(auth(u.access))
      .send({ name: 'x', kind: 'initial', subject: 'Hi', body: 'Hello {{frstName}}' });
    expect(bad.status).toBe(400);

    const created = await t.http
      .post('/api/v1/campaigns')
      .set(auth(u.access))
      .send({
        name: 'Mobile roles',
        templateId: templates.find(x => x.kind === 'initial')!.id,
        followUpTemplateIds: templates.filter(x => x.kind === 'follow_up').map(x => x.id),
      });
    expect(created.status).toBe(201);
    campaign = created.body.campaign as CampaignView;
    expect(campaign).toMatchObject({ status: 'active', attachResume: true, useAi: false });

    const pdf = Buffer.from('%PDF-1.4\n% resume\n').toString('base64');
    const notPdf = await t.http
      .put('/api/v1/resume')
      .set(auth(u.access))
      .send({ fileName: 'cv.pdf', contentBase64: Buffer.from('hello').toString('base64') });
    expect(notPdf.status).toBe(400);
    const up = await t.http.put('/api/v1/resume').set(auth(u.access)).send({
      fileName: 'Asha Rao CV',
      contentBase64: pdf,
      text: 'Asha Rao\nasha@mail.com\nReact Native Developer with 3 years of experience. Skills: React Native, TypeScript',
    });
    expect(up.body.resume).toMatchObject({ fileName: 'Asha Rao CV.pdf', hasText: true });
  });

  it('drafts one thread per job and skips what it must not send', async () => {
    const res = await t.http
      .post(`/api/v1/campaigns/${campaign.id}/drafts`)
      .set(auth(u.access))
      .send({ items: [jobs.acme, jobs.beta, jobs.gamma, jobs.acme2, jobs.delta].map(jobId => ({ jobId })) });
    expect(res.status).toBe(200);
    const result = res.body.result as DraftResult;
    expect(result.created.map(e => e.to)).toEqual(['nina@acme.dev', 'raj@betalabs.io', 'careers@gamma.dev']);
    expect(result.skipped).toEqual([
      { jobId: jobs.acme2, reason: 'Acme was contacted in the last 30 days.' },
      { jobId: jobs.delta, reason: 'No contact for this company yet. Run contact discovery first.' },
    ]);

    const nina = result.created[0]!;
    expect(nina.subject).toBe('React Native Developer at Acme');
    expect(nina.body).toContain('Hi Nina,');
    expect(nina.body).toContain('My resume is attached.');
    expect(nina.body).toContain('GitHub: https://github.com/asha');
    expect(nina.body).not.toContain('{{');
    expect(result.created[2]!.body).toContain('Hi there,'); // a careers inbox has no first name

    const drafts = await emails('status=draft');
    expect(drafts).toHaveLength(9); // 3 threads × (first email + 2 follow-ups)
    expect(drafts.filter(e => e.step > 0).every(e => e.subject.startsWith('Re: '))).toBe(true);
    const waiting = await t.http.get('/api/v1/dashboard/summary').set(auth(u.access));
    expect(waiting.body.summary).toMatchObject({ drafts: 3, queued: 0 }); // threads to review, not rows
    const listed = await t.http.get('/api/v1/campaigns').set(auth(u.access));
    expect(listed.body.campaigns[0]).toMatchObject({ counts: { draft: 9 }, threads: { draft: 3 } });

    // drafting the same job into the same campaign again is refused
    const again = await t.http
      .post(`/api/v1/campaigns/${campaign.id}/drafts`)
      .set(auth(u.access))
      .send({ items: [{ jobId: jobs.beta }] });
    expect((again.body.result as DraftResult).created).toHaveLength(0);

    // a job may join other campaigns too: the second draft goes to the same address, with a warning
    const member = await t.http.get(`/api/v1/jobs/${jobs.beta}/campaign`).set(auth(u.access));
    expect(member.body.campaign).toMatchObject({
      campaignId: campaign.id,
      toEmail: 'raj@betalabs.io',
      status: 'draft',
    });
    const none = await t.http.get(`/api/v1/jobs/${jobs.delta}/campaign`).set(auth(u.access));
    expect(none.body.campaign).toBeNull();
    const other = await t.http
      .post('/api/v1/campaigns')
      .set(auth(u.access))
      .send({ name: 'Second', templateId: campaign.templateId });
    const moved = await t.http
      .post(`/api/v1/campaigns/${other.body.campaign.id}/drafts`)
      .set(auth(u.access))
      .send({ items: [{ jobId: jobs.beta }] });
    const second = moved.body.result as DraftResult;
    expect(second.skipped).toEqual([]);
    expect(second.created.map(e => e.to)).toEqual(['raj@betalabs.io']);
    expect(second.warnings).toEqual([
      { jobId: jobs.beta, reason: expect.stringMatching(/already emailed raj@betalabs.io/) },
    ]);
    const both = await t.http.get(`/api/v1/jobs/${jobs.beta}/campaigns`).set(auth(u.access));
    expect((both.body.campaigns as JobCampaign[]).map(c => c.campaignName)).toEqual([campaign.name, 'Second']);
  });

  it('edits a draft; approval needs an email account', async () => {
    const [nina] = await thread('nina@acme.dev');
    const edited = await t.http
      .patch(`/api/v1/emails/${nina!.id}`)
      .set(auth(u.access))
      .send({ subject: 'React Native role at Acme' });
    expect((edited.body.email as EmailDetail).subject).toBe('React Native role at Acme');

    const noSmtp = await t.http.post('/api/v1/emails/approve').set(auth(u.access)).send({ campaignId: campaign.id });
    expect(noSmtp.status).toBe(409);
    expect(noSmtp.body.error.code).toBe('SETUP_REQUIRED');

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
    const ok = await t.http.post('/api/v1/emails/approve').set(auth(u.access)).send({ campaignId: campaign.id });
    expect(ok.body).toEqual({ approved: 3 });
    expect(await emails('status=queued')).toHaveLength(9);
  });

  it('sends one email at a time, spaced out, with the resume and no automated footer', async () => {
    await t.core.engine.sendTick();
    expect(sent).toHaveLength(1);
    await t.core.engine.sendTick();
    expect(sent).toHaveLength(1); // the gap after a send has not passed

    advance(9);
    await t.core.engine.sendTick();
    advance(9);
    await t.core.engine.sendTick();
    expect(sent.map(m => m.to).sort()).toEqual(['careers@gamma.dev', 'nina@acme.dev', 'raj@betalabs.io']);

    const first = sent.find(m => m.to === 'nina@acme.dev')!;
    expect(first.subject).toBe('React Native role at Acme');
    // no automated footer: the email ends with what the user wrote
    expect(first.text).not.toMatch(/reply "no"|not relevant/i);
    expect(first.messageId).toMatch(/^<[0-9a-f-]+@gmail\.com>$/);
    expect(first.attachment?.fileName).toBe('Asha Rao CV.pdf');
    expect(first.inReplyTo).toBeUndefined();

    const [ninaFirst, ninaFollow] = await thread('nina@acme.dev');
    expect(ninaFirst!.status).toBe('sent');
    expect(new Date(ninaFollow!.scheduledAt!).getTime() - new Date(ninaFirst!.sentAt!).getTime()).toBe(3 * 86_400_000);

    const summary = await t.http.get('/api/v1/dashboard/summary').set(auth(u.access));
    // today's limit follows the warm-up ramp: 5 on the first sending day, not the full dailyLimit of 20
    expect(summary.body.summary.today).toMatchObject({ sent: 3, limit: 5, remaining: 2 });
    expect((summary.body.summary.campaigns as { id: string }[]).find(c => c.id === campaign.id)).toMatchObject({
      drafted: 3,
      sent: 3,
      replied: 0,
    });

    // nothing goes out after the window closes, even when due
    clock = new Date('2026-12-21T12:00:00Z'); // 17:30 in India
    await t.core.engine.sendTick();
    expect(sent).toHaveLength(3);
  });

  it('a reply stops the follow-ups; a bounce suppresses the address', async () => {
    const id = (to: string) => sent.find(m => m.to === to)!.messageId;
    incoming = [
      {
        uid: 101,
        from: 'nina@acme.dev',
        subject: 'Re: React Native role at Acme',
        inReplyTo: id('nina@acme.dev'),
        references: [id('nina@acme.dev').slice(1, -1).toLowerCase()],
        headers: {},
        text: "Thanks Asha, let's talk on Tuesday.\n\nOn Mon, Asha wrote:\n> Hi Nina",
      },
      {
        uid: 102,
        from: 'mailer-daemon@googlemail.com',
        subject: 'Delivery Status Notification (Failure)',
        inReplyTo: null,
        references: [],
        headers: { 'content-type': 'multipart/report; report-type=delivery-status' },
        text: `Final-Recipient: rfc822; raj@betalabs.io\nAction: failed\nStatus: 5.1.1\n\nMessage-ID: ${id('raj@betalabs.io')}`,
      },
      {
        uid: 103,
        from: 'newsletter@shop.com',
        subject: 'Sale',
        inReplyTo: null,
        references: [],
        headers: {},
        text: 'buy',
      },
    ];
    expect(await t.core.engine.checkInbox(u.userId)).toEqual({ replies: 1, bounces: 1, optOuts: 0 });

    expect((await thread('nina@acme.dev')).map(e => e.status)).toEqual(['replied', 'cancelled', 'cancelled']);
    expect((await thread('raj@betalabs.io')).map(e => e.status)).toEqual(['bounced', 'cancelled', 'cancelled']);
    const sup = await t.http.get('/api/v1/suppressions').set(auth(u.access));
    expect(sup.body.suppressions).toMatchObject([{ email: 'raj@betalabs.io', reason: 'bounced' }]);

    const detail = await t.http.get(`/api/v1/emails/${(await thread('nina@acme.dev'))[0]!.id}`).set(auth(u.access));
    expect((detail.body.email as EmailDetail).events.map(e => e.type)).toEqual(['approved', 'sent', 'replied']);
  });

  it('the follow-up goes out in the same thread three days later; "no thanks" opts out', async () => {
    clock = new Date('2026-12-24T07:00:00Z'); // Thursday 12:30 in India
    await t.core.engine.sendTick();
    expect(sent).toHaveLength(4);
    const follow = sent[3]!;
    const firstGamma = sent.find(m => m.to === 'careers@gamma.dev')!;
    expect(follow.to).toBe('careers@gamma.dev');
    expect(follow.subject).toMatch(/^Re: /);
    expect(follow.inReplyTo).toBe(firstGamma.messageId);
    expect(follow.references).toEqual([firstGamma.messageId]);
    expect(follow.attachment).toBeUndefined();

    incoming = [
      {
        uid: 104,
        from: 'careers@gamma.dev',
        subject: 'Re: React Native Engineer at Gamma',
        inReplyTo: null,
        references: [],
        headers: {},
        text: 'No thanks.',
      },
    ];
    expect(await t.core.engine.checkInbox(u.userId)).toEqual({ replies: 1, bounces: 0, optOuts: 1 });
    expect((await thread('careers@gamma.dev')).map(e => e.status)).toEqual(['replied', 'replied', 'cancelled']);
    expect(scans[1]).toEqual({ uidValidity: '7', lastUid: 101 }); // the inbox is read from where it stopped

    const summary = await t.http.get('/api/v1/dashboard/summary').set(auth(u.access));
    expect(summary.body.summary.today).toMatchObject({ sent: 1, replies: 1 });
    expect((summary.body.summary.campaigns as { id: string }[]).find(c => c.id === campaign.id)).toMatchObject({
      drafted: 3,
      sent: 3,
      replied: 2,
      bounced: 1,
    });
  });

  it('AI: fit score, an AI opener on a draft, and retries then a bounce from the mail server', async () => {
    await t.http
      .put('/api/v1/settings/ai')
      .set(auth(u.access))
      .send({ enabled: true, provider: 'openai', model: 'gpt-test', apiKey: 'sk-test-key-123456' });

    const fit = await t.http.post(`/api/v1/jobs/${jobs.delta}/ai-score`).set(auth(u.access));
    expect(fit.body.ai).toEqual({
      score: 4.4,
      reason: 'React Native and TypeScript match; no native Kotlin.',
      decision: 'apply',
    });
    const job = await t.http.get(`/api/v1/jobs/${jobs.delta}`).set(auth(u.access));
    expect(job.body.job.match.ai.score).toBe(4.4);

    await addContact('Delta', 'lead@delta.dev', 'Ravi Kumar', 'Engineering Manager');
    const lead = templates.find(x => x.name === 'To an engineering lead')!;
    const c2 = await t.http
      .post('/api/v1/campaigns')
      .set(auth(u.access))
      .send({ name: 'Leads', templateId: lead.id, useAi: true, attachResume: false });
    const draft = await t.http
      .post(`/api/v1/campaigns/${c2.body.campaign.id}/drafts`)
      .set(auth(u.access))
      .send({ items: [{ jobId: jobs.delta }] });
    const email = (draft.body.result as DraftResult).created[0]!;
    expect(email.body).toContain('I have shipped React Native apps used by thousands of riders');
    expect(email.body).not.toContain('resume'); // not attached and no public link: no resume line at all

    const rewritten = await t.http.post(`/api/v1/emails/${email.id}/rewrite`).set(auth(u.access));
    expect((rewritten.body.email as EmailDetail).status).toBe('draft');

    await t.http
      .post('/api/v1/emails/approve')
      .set(auth(u.access))
      .send({ ids: [email.id] });
    advance(30);
    failNext.push({ responseCode: 421, response: '421 4.7.0 Try again later' });
    await t.core.engine.sendTick();
    let [d] = await thread('lead@delta.dev');
    expect(d).toMatchObject({ status: 'queued', attempts: 1, error: '421 4.7.0 Try again later' });

    advance(11);
    failNext.push({ responseCode: 550, response: '550 5.1.1 The email account does not exist' });
    await t.core.engine.sendTick();
    [d] = await thread('lead@delta.dev');
    expect(d).toMatchObject({ status: 'bounced', attempts: 2 });
    const sup = await t.http.get('/api/v1/suppressions').set(auth(u.access));
    expect((sup.body.suppressions as { email: string }[]).map(s => s.email)).toContain('lead@delta.dev');
  });

  it('reads the resume into profile fields, and manages the do-not-email list', async () => {
    const parsed = await t.http.post('/api/v1/resume/parse').set(auth(u.access));
    expect(parsed.body.result).toMatchObject({
      source: 'ai',
      data: {
        name: 'Asha Rao',
        email: 'asha@mail.com',
        designations: ['React Native Developer'],
        experienceMonths: 36,
      },
    });

    await t.http.post('/api/v1/suppressions').set(auth(u.access)).send({ email: 'Someone@X.com' });
    const list = await t.http.get('/api/v1/suppressions').set(auth(u.access));
    expect(list.body.suppressions[0]).toMatchObject({ email: 'someone@x.com', reason: 'manual' });
    const del = await t.http.delete('/api/v1/suppressions/someone@x.com').set(auth(u.access));
    expect(del.status).toBe(204);
  });

  it('from a job: resume match, a direct email (twice to one address, with a warning), history and send now', async () => {
    const resumeId = ((await t.http.get('/api/v1/resumes').set(auth(u.access))).body.resumes[0] as { id: string }).id;

    const match = await t.http.post(`/api/v1/jobs/${jobs.gamma}/resume-match`).set(auth(u.access)).send({ resumeId });
    expect(match.status).toBe(200);
    expect(match.body.match).toMatchObject({ resumeId, score: 64, missingKeywords: ['Kotlin'] });
    expect((match.body.match as ResumeMatch).gaps.map(g => g.item)).toEqual(['Kotlin', 'Native Android']);
    // the successful answer is saved; the job page reads it back
    const saved = await t.http.get(`/api/v1/jobs/${jobs.gamma}/resume-matches`).set(auth(u.access));
    expect(saved.body.matches).toEqual([match.body.match]);

    // rephrase: the AI's {subject, body}
    const reph = await t.http
      .post(`/api/v1/jobs/${jobs.gamma}/rephrase`)
      .set(auth(u.access))
      .send({ subject: 'hi', body: 'rough body' });
    expect(reph.status).toBe(200);
    expect(reph.body.email).toEqual({ subject: 'Polished subject', body: 'Polished body' });

    // compose: prefilled from the template, warns that the company was emailed before
    const composed = await t.http
      .post(`/api/v1/jobs/${jobs.gamma}/compose`)
      .set(auth(u.access))
      .send({ to: 'HR@gamma.dev', resumeId });
    expect(composed.status).toBe(200);
    expect(composed.body.email).toMatchObject({ to: 'hr@gamma.dev', resumeId, contactId: null });
    expect(composed.body.email.body).not.toContain('{{');
    expect(composed.body.email.warnings).toEqual([
      expect.stringMatching(/already emailed someone at Gamma .*careers@gamma\.dev on \d{4}-\d{2}-\d{2}/i),
    ]);

    const before = sent.length;
    const send = (subject: string) =>
      t.http
        .post(`/api/v1/jobs/${jobs.gamma}/send`)
        .set(auth(u.access))
        .send({ to: 'hr@gamma.dev', subject, body: 'Hello', resumeId });
    const first = await send('First try');
    expect(first.status).toBe(200);
    expect(first.body.email).toMatchObject({ status: 'sent', campaignId: null, attachmentName: 'Asha Rao CV.pdf' });
    expect(sent[before]).toMatchObject({ to: 'hr@gamma.dev', subject: 'First try' });
    expect(sent[before]!.attachment?.fileName).toBe('Asha Rao CV.pdf');

    // the same address again: allowed, and compose says so first
    const again = await t.http
      .post(`/api/v1/jobs/${jobs.gamma}/compose`)
      .set(auth(u.access))
      .send({ to: 'hr@gamma.dev' });
    expect(again.body.email.warnings).toEqual([expect.stringMatching(/already emailed hr@gamma.dev/)]);
    expect((await send('Second try')).body.email.status).toBe('sent');
    // the recipient list can badge addresses that were emailed before
    const emailed = await t.http.get(`/api/v1/jobs/${jobs.gamma}/emailed`).set(auth(u.access));
    expect((emailed.body.emailed as { email: string }[]).map(e => e.email)).toEqual(
      expect.arrayContaining(['hr@gamma.dev', 'careers@gamma.dev']),
    );

    // a suppressed address is refused
    await t.http.post('/api/v1/suppressions').set(auth(u.access)).send({ email: 'no@gamma.dev' });
    const refused = await t.http
      .post(`/api/v1/jobs/${jobs.gamma}/send`)
      .set(auth(u.access))
      .send({ to: 'no@gamma.dev', subject: 's', body: 'b', resumeId: null });
    expect(refused.status).toBe(400);

    // history: both direct emails and the campaign thread, newest first
    const history = await t.http.get(`/api/v1/jobs/${jobs.gamma}/emails`).set(auth(u.access));
    const rows = history.body.emails as EmailView[];
    expect(rows.slice(0, 2).map(e => [e.subject, e.campaign])).toEqual([
      ['Second try', null],
      ['First try', null],
    ]);
    expect(rows.some(e => e.to === 'careers@gamma.dev' && e.campaign === campaign.name)).toBe(true);

    // send now: a queued campaign email goes out at once, outside the sending window
    const extra = await t.http
      .post('/api/v1/campaigns')
      .set(auth(u.access))
      .send({ name: 'Urgent', templateId: campaign.templateId });
    const drafted = await t.http
      .post(`/api/v1/campaigns/${extra.body.campaign.id}/drafts`)
      .set(auth(u.access))
      .send({ items: [{ jobId: jobs.acme }] });
    const result = drafted.body.result as DraftResult;
    expect(result.skipped).toEqual([]);
    const draft = result.created[0]!;
    await t.http
      .post('/api/v1/emails/approve')
      .set(auth(u.access))
      .send({ ids: [draft.id] });
    clock = new Date('2026-12-26T20:00:00Z'); // Saturday night: outside the window
    const now = await t.http.post(`/api/v1/emails/${draft.id}/send-now`).set(auth(u.access));
    expect(now.status).toBe(200);
    expect(now.body.email.status).toBe('sent');
    const twice = await t.http.post(`/api/v1/emails/${draft.id}/send-now`).set(auth(u.access));
    expect(twice.status).toBe(400);
  });
});
