import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { CoreDeps } from '@jobbuddy/core';
import type { DraftResult, JobResume, OptimizedResume, ResumeView, TemplateView } from '@jobbuddy/shared';
import { createTestApp, signup, type TestApp } from '@api-test/helpers';
import { mailFakes } from '@api-test/mail-fakes';

const onRealDb = !!process.env.TEST_DATABASE_URL;

const RESUME = `Asha Rao
asha@mail.com, +91 98765 43210, Pune
Mobile engineer with 3 years of experience.
Skills: React Native, TypeScript
Mobile Engineer, Ridely, Jan 2023 - Present
Built the rider app used by 12,000 riders.
B.Tech Computer Science, Pune University, 2022`;

/** What the fake AI writes: "Kotlin" and "40%" are not in the resume above. */
const WRITTEN = {
  name: 'Asha Rao',
  headline: 'React Native Developer',
  contact: ['Pune'],
  sections: [
    { heading: 'Summary', text: 'Mobile engineer with 3 years of experience in React Native and TypeScript.' },
    { heading: 'Skills', items: [{ title: 'Mobile', text: 'React Native, TypeScript, Kotlin' }] },
    {
      heading: 'Experience',
      items: [
        {
          title: 'Mobile Engineer',
          org: 'Ridely',
          dates: 'Jan 2023 - Present',
          bullets: ['Built the React Native rider app used by 12,000 riders.', 'Cut crashes by 40%.'],
        },
      ],
    },
    { heading: 'Education', items: [{ title: 'B.Tech Computer Science', org: 'Pune University', dates: '2022' }] },
  ],
  changes: ['Put React Native first.'],
  missing: ['Native Android modules'],
};

type AiAnswer = { status?: number; content: string };
let writer: AiAnswer;
const asked: string[] = [];
const fetch: NonNullable<CoreDeps['fetch']> = (url, init) => {
  if (url !== 'https://api.openai.com/v1/chat/completions') return Promise.resolve(new Response('', { status: 404 }));
  const body = JSON.parse(init!.body as string) as { messages: { content: string }[] };
  const system = body.messages[0]!.content;
  const answer: AiAnswer = system.includes("rewrite one person's resume")
    ? writer
    : system.includes('Write the instructions for that assistant')
      ? { content: 'Here you go:\n- Lead with the rider app.\n* Use the word "React Native".' }
      : system.includes('tailor one resume')
        ? {
            content: JSON.stringify({
              score: 64,
              summary: 'Good base.',
              strengths: [],
              gaps: [{ item: 'Kotlin', why: 'asked for', fix: 'Add a Kotlin project if true', importance: 'high' }],
              missingKeywords: ['Kotlin'],
            }),
          }
        : { content: 'I built the rider app at Ridely.' };
  asked.push(system.slice(0, 60));
  return Promise.resolve(
    new Response(
      JSON.stringify({ choices: [{ message: { content: answer.content } }], error: { message: 'no credit' } }),
      {
        status: answer.status ?? 200,
      },
    ),
  );
};

const { mailer, inbox, sent } = mailFakes();
const auth = (token: string) => ({ authorization: `Bearer ${token}` });
const pdf = (text = 'x') => Buffer.from(`%PDF-1.4\n% ${text}\n`).toString('base64');

let t: TestApp;
let u: Awaited<ReturnType<typeof signup>>;
let jobId: string;
let otherJobId: string;
let usual: ResumeView;
let second: ResumeView;
let templateId: string;

const call = (method: 'get' | 'post' | 'put' | 'patch' | 'delete', path: string, body?: object) => {
  const req = t.http[method](`/api/v1${path}`).set(auth(u.access));
  return body ? req.send(body) : req;
};
const jobResume = async (): Promise<JobResume> => (await call('get', `/jobs/${jobId}/resume`)).body.resume as JobResume;
const optimize = async (resumeId: string): Promise<OptimizedResume> => {
  const res = await call('post', `/jobs/${jobId}/resume/optimize`, { resumeId });
  expect(res.status).toBe(200);
  return res.body.result as OptimizedResume;
};

beforeEach(() => {
  writer = { content: JSON.stringify(WRITTEN) };
  asked.length = 0;
});
beforeAll(async () => {
  t = await createTestApp({}, { fetch, mailer, inbox });
  u = await signup(t, 'job-resume');
  await call('put', '/profile', {
    name: 'Asha Rao',
    designations: ['React Native Developer'],
    skills: ['React Native', 'TypeScript'],
    experienceMonths: 40,
    workModes: ['remote'],
  });
  const importJob = async (company: string) => {
    const text = 'React Native Developer\nWe need React Native, TypeScript and Kotlin for our mobile app. Remote.';
    return (await call('post', '/jobs/import', { company, text })).body.job.id as string;
  };
  jobId = await importJob('Acme');
  otherJobId = await importJob('Beta');
  usual = (await call('post', '/resumes', { fileName: 'usual.pdf', contentBase64: pdf(), text: RESUME })).body
    .resume as ResumeView;
  second = (await call('post', '/resumes', { fileName: 'second.pdf', contentBase64: pdf(), text: 'Second resume' }))
    .body.resume as ResumeView;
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
  const templates = (await call('get', '/templates')).body.templates as TemplateView[]; // also creates the starter set
  templateId = templates.find(x => x.kind === 'initial')!.id;
});
afterAll(() => t.cleanup());

describe.skipIf(onRealDb)('a resume for one job', () => {
  it('picks one of the uploaded resumes for a job, and uses it for its emails', async () => {
    expect(await jobResume()).toEqual({ chosenId: null, own: null });
    const picked = await call('put', `/jobs/${jobId}/resume`, { resumeId: second.id });
    expect(picked.body.resume).toEqual({ chosenId: second.id, own: null });
    const compose = async (id: string) =>
      (await call('post', `/jobs/${id}/compose`, { to: 'hr@acme.dev' })).body.email.resumeId as string;
    expect(await compose(jobId)).toBe(second.id);
    expect(await compose(otherJobId)).toBe(usual.id); // other jobs keep the default one

    // deleting it falls back to the default
    await call('delete', `/resumes/${second.id}`);
    expect(await jobResume()).toEqual({ chosenId: null, own: null });
    expect(await compose(jobId)).toBe(usual.id);
  });

  it('uploads a resume for this job only', async () => {
    const big = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(1_900_000, 32)]).toString('base64');
    const up = await call('post', `/jobs/${jobId}/resume`, {
      fileName: 'acme.pdf',
      contentBase64: big,
      text: 'For Acme',
    });
    expect(up.status).toBe(201); // a 2 MB file is not stopped by the body limit
    const own = (up.body.resume as JobResume).own!;
    expect(up.body.resume).toMatchObject({ chosenId: own.id, own: { fileName: 'acme.pdf', notes: null } });

    // it is not one of the user's resumes, and no other job or campaign can use it
    const listed = (await call('get', '/resumes')).body.resumes as ResumeView[];
    expect(listed.map(r => r.id)).toEqual([usual.id]);
    expect((await call('put', `/jobs/${otherJobId}/resume`, { resumeId: own.id })).status).toBe(404);
    expect((await call('patch', `/resumes/${own.id}`, { name: 'x' })).status).toBe(404);
    expect((await call('post', `/resumes/${own.id}/default`)).status).toBe(404);
    const campaign = { name: 'Bad', templateId, resumeId: own.id };
    expect((await call('post', '/campaigns', campaign)).status).toBe(400);
    expect((await call('get', `/resumes/${own.id}/file`)).status).toBe(200); // but it can be previewed

    // a second upload replaces it; removing it goes back to the usual resume
    const again = await call('post', `/jobs/${jobId}/resume`, {
      fileName: 'acme-2.pdf',
      contentBase64: pdf(),
      text: 'v2',
    });
    expect(again.body.resume).toMatchObject({ own: { fileName: 'acme-2.pdf' } });
    expect((await call('get', `/resumes/${own.id}/file`)).status).toBe(404);
    expect((await call('delete', `/jobs/${jobId}/resume`)).body.resume).toEqual({ chosenId: null, own: null });
    expect((await call('post', `/jobs/${jobId}/resume`, { fileName: 'a.pdf', contentBase64: 'aGVsbG8=' })).status).toBe(
      400,
    );
  });

  it('writes a resume with AI, as a PDF whose text can be read, and says what to check', async () => {
    expect((await call('post', `/jobs/${jobId}/resume/optimize`, { resumeId: usual.id })).body.error.code).toBe(
      'SETUP_REQUIRED',
    );
    await call('put', '/settings/ai', {
      enabled: true,
      provider: 'openai',
      model: 'gpt-test',
      apiKey: 'sk-test-key-123456',
    });

    const result = await optimize(usual.id);
    if (!result.made) throw new Error(result.reason);
    const own = result.resume.own!;
    expect(result.resume.chosenId).toBe(own.id);
    expect(own).toMatchObject({ fileName: 'Asha Rao - React Native Developer.pdf', hasText: true });
    expect(own.notes).toEqual({
      changes: ['Put React Native first.'],
      // made up by the AI: the number and the skill are not in the resume
      check: ['Cut crashes by 40%.', 'Kotlin'],
      missing: ['Native Android modules'],
    });

    const file = await call('get', `/resumes/${own.id}/file`);
    expect((file.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
    const saved = await t.core.resume.file(u.userId, own.id);
    // the email and phone the AI left out are back
    for (const part of [
      'Asha Rao',
      'asha@mail.com',
      '98765 43210',
      'Mobile Engineer',
      'Ridely',
      'Built the React Native rider app',
    ])
      expect(saved!.text).toContain(part);
    expect(await jobResume()).toEqual(result.resume); // still there after a reload
  });

  it('is attached to a direct email and to a campaign email for this job', async () => {
    const { own } = await jobResume();
    const direct = { to: 'hr@acme.dev', subject: 's', body: 'b', resumeId: own!.id };
    expect((await call('post', `/jobs/${jobId}/send`, direct)).body.email.attachmentName).toBe(own!.fileName);
    expect((await call('post', `/jobs/${otherJobId}/send`, direct)).status).toBe(400); // made for the other job

    const campaign = await call('post', '/campaigns', { name: 'C', templateId, resumeId: usual.id });
    for (const [company, email] of [
      ['Acme', 'nina@acme.dev'],
      ['Beta', 'raj@beta.dev'],
    ])
      await call('post', '/contacts', { company, email, name: 'Someone' });
    const items = [{ jobId }, { jobId: otherJobId }];
    await call('put', '/settings/sending', { companyCooldownDays: 0 });
    const drafted = await call('post', `/campaigns/${campaign.body.campaign.id}/drafts`, { items });
    const { created } = drafted.body.result as DraftResult;
    expect(created).toHaveLength(2);
    await call('post', '/emails/approve', { ids: created.map(e => e.id) });
    for (const e of created) await call('post', `/emails/${e.id}/send-now`);
    const attached = (to: string) => sent.find(m => m.to === to)!.attachment?.fileName;
    expect(attached('nina@acme.dev')).toBe(own!.fileName);
    expect(attached('raj@beta.dev')).toBe('usual.pdf');
  });

  it('gives a prompt for another AI when this one cannot write the resume', async () => {
    await call('post', `/jobs/${jobId}/resume-match`, { resumeId: usual.id });
    const kept = await jobResume();

    // it answers, but not with a resume: it still writes what the other AI should do
    writer = { content: '{"name": "Asha Rao", "sections": [' };
    const cut = await optimize(usual.id);
    if (cut.made) throw new Error('expected a prompt');
    expect(cut.reason).toMatch(/JSON/);
    expect(cut.prompt).toContain('- Lead with the rider app.\n- Use the word "React Native".');
    expect(cut.prompt).not.toContain('Here you go');
    expect(cut.prompt).toContain('Built the rider app used by 12,000 riders.');
    expect(cut.prompt).toContain('We need React Native, TypeScript and Kotlin');

    // most of the resume is missing from the answer
    writer = { content: JSON.stringify({ ...WRITTEN, contact: [], sections: [{ heading: 'Summary', text: 'Hi' }] }) };
    expect(await optimize(usual.id)).toMatchObject({ made: false });

    // letters the PDF font does not have
    writer = { content: JSON.stringify({ ...WRITTEN, headline: 'モバイル開発者' }) };
    expect(await optimize(usual.id)).toMatchObject({
      made: false,
      reason: expect.stringMatching(/letters: モ/) as string,
    });

    // it cannot be reached at all: the notes of the last check are used, without asking again
    writer = { status: 402, content: '' };
    asked.length = 0;
    const down = await optimize(usual.id);
    if (down.made) throw new Error('expected a prompt');
    expect(down.reason).toMatch(/out of credit/);
    expect(down.prompt).toContain('- Kotlin: Add a Kotlin project if true');
    expect(asked).toHaveLength(1);

    expect(await jobResume()).toEqual(kept); // the resume made before is still there
  });

  it('writes the prompt on its own too, with or without an AI set up', async () => {
    const prompt = async () => {
      const res = await call('post', `/jobs/${jobId}/resume/prompt`, { resumeId: usual.id });
      expect(res.status).toBe(200);
      return res.body.prompt as string;
    };
    expect(await prompt()).toContain('Lead with the rider app');
    await call('put', '/settings/ai', { enabled: false });
    const plain = await prompt();
    expect(plain).toContain('Rewrite my resume for the job below.');
    expect(plain).toContain('- Kotlin: Add a Kotlin project if true');
  });

  it('other users cannot see or change it', async () => {
    const other = await signup(t, 'job-resume-other');
    const as = auth(other.access);
    expect((await t.http.get(`/api/v1/jobs/${jobId}/resume`).set(as)).status).toBe(404);
    expect((await t.http.put(`/api/v1/jobs/${jobId}/resume`).set(as).send({ resumeId: usual.id })).status).toBe(404);
    const upload = { fileName: 'a.pdf', contentBase64: pdf() };
    expect((await t.http.post(`/api/v1/jobs/${jobId}/resume`).set(as).send(upload)).status).toBe(404);
  });
});
