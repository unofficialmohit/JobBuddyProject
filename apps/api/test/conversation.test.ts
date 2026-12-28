import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { emailMessages } from '@jobbuddy/db';
import type { Conversation, EmailView, MailMessage } from '@jobbuddy/shared';
import { createTestApp, signup, type TestApp } from '@api-test/helpers';
import { inboxMail, mailFakes } from '@api-test/mail-fakes';

/* In-memory database only: companies are shared rows, test data must not reach a real project. */
const onRealDb = !!process.env.TEST_DATABASE_URL;

let clock = new Date('2026-12-21T05:00:00Z');
const advance = (hours: number) => (clock = new Date(clock.getTime() + hours * 3_600_000));
const { mailer, inbox, sent, failNext, mailbox, searches, receive } = mailFakes();

const auth = (token: string) => ({ authorization: `Bearer ${token}` });
let t: TestApp;
let u: Awaited<ReturnType<typeof signup>>;
let jobId: string;

const get = (path: string) => t.http.get(`/api/v1${path}`).set(auth(u.access));
const post = (path: string, body: object = {}) => t.http.post(`/api/v1${path}`).set(auth(u.access)).send(body);

const conversation = async (): Promise<Conversation> => {
  const res = await get(`/jobs/${jobId}/conversation`);
  expect(res.status).toBe(200);
  return res.body.conversation as Conversation;
};
const send = async (to: string, subject = 'React Native role') => {
  const res = await post(`/jobs/${jobId}/send`, { to, subject, body: 'Hi, I would like to apply.', resumeId: null });
  expect(res.status).toBe(200);
  return res.body.email as EmailView;
};

beforeAll(async () => {
  t = await createTestApp({}, { mailer, inbox, now: () => clock });
  u = await signup(t, 'conversation');
  await t.http
    .put('/api/v1/profile')
    .set(auth(u.access))
    .send({
      name: 'Asha Rao',
      designations: ['React Native Developer'],
      skills: ['React Native'],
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
  const job = await post('/jobs/import', {
    company: 'Acme',
    text: 'React Native Developer\nWe need React Native and TypeScript for our mobile app. Remote in India.',
  });
  jobId = job.body.job.id as string;
});
afterAll(() => t.cleanup());

describe.skipIf(onRealDb)('the emails of one job as a conversation', () => {
  let nina: EmailView;
  let reply: MailMessage;

  it('groups what was sent by recipient, the latest first', async () => {
    expect(await conversation()).toMatchObject({
      job: { title: 'React Native Developer' },
      company: 'Acme',
      threads: [],
    });
    nina = await send('nina@acme.dev');
    advance(1);
    await send('raj@acme.dev');
    const c = await conversation();
    expect(c.threads.map(x => x.emails.map(e => e.to))).toEqual([['raj@acme.dev'], ['nina@acme.dev']]);
    expect(c.threads[1]!.emails[0]!.events.map(e => e.type)).toEqual(['sent']);
  });

  it('keeps the full text of a reply, with who wrote it and when', async () => {
    advance(2);
    const text =
      'Hi Asha,\n\nCan you talk on Tuesday at 4 pm?\n\nNina\n\nOn Mon, Asha wrote:\n> Hi, I would like to apply.';
    receive([
      inboxMail({
        uid: 1,
        from: 'nina@acme.dev',
        name: 'Nina Shah',
        subject: 'Re: React Native role',
        references: [sent[0]!.messageId.slice(1, -1).toLowerCase()],
        attachments: ['questions.pdf'],
        at: clock,
        text: `${text.replaceAll('\n', '\r\n')}\0\r\n`, // as mail servers send it, with a stray NUL
      }),
    ]);
    await t.core.engine.checkInbox(u.userId);

    const c = await conversation();
    expect(c.threads[0]!.id).toBe(nina.threadId); // the one that just answered comes first
    reply = c.threads[0]!.messages[0]!;
    expect(reply).toEqual({
      id: expect.any(String) as string,
      emailId: nina.id,
      threadId: nina.threadId,
      direction: 'in',
      address: 'nina@acme.dev',
      name: 'Nina Shah',
      subject: 'Re: React Native role',
      body: text,
      auto: false,
      attachments: ['questions.pdf'],
      at: clock.toISOString(),
    });
    // the outbox row knows when the answer came
    const list = await get('/emails?status=replied');
    expect(list.body.emails).toMatchObject([{ id: nina.id, repliedAt: clock.toISOString() }]);
    // an email opens the conversation of its whole job
    expect((await get(`/emails/${nina.id}/conversation`)).body.conversation).toEqual(c);
  });

  it('answers in the same thread, and shows the answer', async () => {
    advance(1);
    const res = await post(`/emails/${nina.id}/reply`, { body: 'Tuesday at 4 works for me.', messageId: reply.id });
    expect(res.status).toBe(201);
    const mail = sent.at(-1)!;
    expect(mail).toMatchObject({
      to: 'nina@acme.dev',
      subject: 'Re: React Native role', // "Re:" once
      text: 'Tuesday at 4 works for me.\n',
      inReplyTo: '<in-1@mail.test>',
      references: [sent[0]!.messageId, '<in-1@mail.test>'],
    });
    expect(mail.attachment).toBeUndefined();
    const messages = (await conversation()).threads[0]!.messages;
    expect(messages.map(m => [m.direction, m.body.split('\n')[0]])).toEqual([
      ['in', 'Hi Asha,'],
      ['out', 'Tuesday at 4 works for me.'],
    ]);
    expect(messages[1]).toEqual(res.body.message);
  });

  it('follows an answered thread: a second reply to another address, and an out-of-office note', async () => {
    advance(24);
    const answer = sent.at(-1)!;
    receive([
      inboxMail({
        uid: 2,
        from: 'nina@acme.dev',
        replyTo: 'hiring@acme.dev',
        subject: 'Re: React Native role',
        references: [answer.messageId.slice(1, -1).toLowerCase()], // she answers the user's own answer
        at: clock,
        text: 'Great, see you then.',
      }),
      inboxMail({
        uid: 3,
        from: 'raj@acme.dev',
        subject: 'Automatic reply: React Native role',
        references: [sent[1]!.messageId.slice(1, -1).toLowerCase()],
        at: clock,
        text: 'I am away until Monday.',
      }),
    ]);
    expect(await t.core.engine.checkInbox(u.userId)).toEqual({ replies: 0, bounces: 0, optOuts: 0 });
    const [first, second] = (await conversation()).threads;
    expect([first, second].map(x => x!.messages.at(-1)!.body).sort()).toEqual([
      'Great, see you then.',
      'I am away until Monday.',
    ]);
    const raj = [first, second].find(x => x!.emails[0]!.to === 'raj@acme.dev')!;
    expect(raj.messages).toMatchObject([{ auto: true }]);
    expect(raj.emails[0]!.status).toBe('sent'); // an automatic answer is not a reply
    expect(raj.emails[0]!.repliedAt).toBeNull();

    // without a mail picked, the answer goes to the latest one, where its sender wants answers
    await post(`/emails/${nina.id}/reply`, { body: 'Thank you!' });
    expect(sent.at(-1)).toMatchObject({ to: 'hiring@acme.dev', inReplyTo: '<in-2@mail.test>' });
  });

  it('reads the same mail once, and never takes the user’s own mail for a reply', async () => {
    const before = (await conversation()).threads.flatMap(x => x.messages).length;
    const own = await send('asha.sender@gmail.com');
    receive([
      inboxMail({
        uid: 4,
        from: 'nina@acme.dev',
        subject: 'Re: React Native role',
        messageId: '<in-2@mail.test>',
        text: 'Great, see you then.',
      }),
      // a test to one's own address lands in the inbox as well
      inboxMail({
        uid: 5,
        from: 'asha.sender@gmail.com',
        subject: 'React Native role',
        messageId: sent.at(-1)!.messageId,
        text: 'Hi, I would like to apply.',
      }),
    ]);
    await t.core.engine.checkInbox(u.userId);
    const c = await conversation();
    expect(c.threads.flatMap(x => x.messages)).toHaveLength(before);
    expect(c.threads.find(x => x.id === own.threadId)!.emails[0]!.status).toBe('sent');
  });

  it('says why an answer cannot go out, and keeps nothing it did not send', async () => {
    const count = sent.length;
    const missing = await post(`/emails/${nina.id}/reply`, { body: 'x', messageId: nina.id });
    expect(missing.status).toBe(404);
    expect((await post(`/emails/${nina.id}/reply`, { body: '  ' })).status).toBe(400);

    failNext.push(Object.assign(new Error('try later'), { responseCode: 451, response: '451 try later' }));
    const failed = await post(`/emails/${nina.id}/reply`, { body: 'Hello?' });
    expect(failed.status).toBe(422);
    expect(failed.body.error.message).toContain('451 try later');

    await post('/suppressions', { email: 'hiring@acme.dev' });
    const listed = await post(`/emails/${nina.id}/reply`, { body: 'Hello?' });
    expect(listed.body.error.message).toMatch(/do-not-email list/);
    await t.http.delete('/api/v1/suppressions/hiring@acme.dev').set(auth(u.access));

    expect(sent).toHaveLength(count);
    const bodies = (await conversation()).threads.flatMap(x => x.messages.map(m => m.body));
    expect(bodies).not.toContain('Hello?');
  });

  it('someone who said no can still get an answer written by hand', async () => {
    const lead = await send('lead@acme.dev');
    receive([
      inboxMail({
        uid: 6,
        from: 'lead@acme.dev',
        subject: 'Re: React Native role',
        at: clock,
        text: 'Not interested right now, but do you know Kotlin?',
      }),
    ]);
    expect(await t.core.engine.checkInbox(u.userId)).toMatchObject({ replies: 1, optOuts: 1 });
    expect(
      (await post(`/jobs/${jobId}/send`, { to: 'lead@acme.dev', subject: 's', body: 'b', resumeId: null })).status,
    ).toBe(400);
    expect((await post(`/emails/${lead.id}/reply`, { body: 'Yes, two years of it.' })).status).toBe(201);
  });

  it('an answer that bounces shows up in the conversation', async () => {
    receive([
      inboxMail({
        uid: 7,
        from: 'mailer-daemon@googlemail.com',
        subject: 'Delivery Status Notification (Failure)',
        headers: { 'content-type': 'multipart/report; report-type=delivery-status' },
        text: `Action: failed\nStatus: 5.2.2\nDiagnostic-Code: smtp; 552 5.2.2 The mailbox\n is full\n\nMessage-ID: ${sent.at(-1)!.messageId}`,
      }),
    ]);
    await t.core.engine.checkInbox(u.userId);
    const lead = (await conversation()).threads.find(x => x.emails[0]!.to === 'lead@acme.dev')!;
    expect(lead.emails[0]!.status).toBe('replied');
    expect(lead.messages.find(m => m.auto)).toMatchObject({ body: '552 5.2.2 The mailbox is full' });
  });

  it('replies that came before the app kept their text are read once more', async () => {
    // an app version that did not keep replies: the state has no mark, and the thread is marked replied without a mail
    const old = await send('old@acme.dev');
    receive([
      inboxMail({
        uid: 8,
        from: 'old@acme.dev',
        subject: 'Re: React Native role',
        at: clock,
        text: 'Please send your CV.',
      }),
    ]);
    await t.core.engine.checkInbox(u.userId);
    await t.db.delete(emailMessages).where(eq(emailMessages.threadId, old.threadId));
    await t.core.settings.saveImapState(u.userId, { uidValidity: '7', lastUid: 200 });
    expect((await conversation()).threads.find(x => x.id === old.threadId)!.messages).toEqual([]);

    searches.length = 0;
    await t.core.engine.checkInbox(u.userId);
    expect(searches).toHaveLength(1);
    expect(searches[0]).toContain('old@acme.dev');
    expect((await conversation()).threads.find(x => x.id === old.threadId)!.messages).toMatchObject([
      { direction: 'in', body: 'Please send your CV.' },
    ]);
    await t.core.engine.checkInbox(u.userId);
    expect(searches).toHaveLength(1); // only once
    expect(mailbox.length).toBeGreaterThan(5);
  });

  it('other users cannot read or answer it', async () => {
    const other = await signup(t, 'conversation-other');
    const as = auth(other.access);
    expect((await t.http.get(`/api/v1/jobs/${jobId}/conversation`).set(as)).status).toBe(404);
    expect((await t.http.get(`/api/v1/emails/${nina.id}/conversation`).set(as)).status).toBe(404);
    expect((await t.http.post(`/api/v1/emails/${nina.id}/reply`).set(as).send({ body: 'x' })).status).toBe(404);
  });
});
