import { describe, expect, it } from 'vitest';
import {
  conversationEntries,
  groupThreads,
  latestEntryId,
  outboxRows,
  threadStatus,
  type ConversationThread,
  type EmailDetail,
  type EmailView,
  type MailMessage,
} from '@jobbuddy/shared';

const day = (n: number) => new Date(Date.UTC(2026, 11, n, 9)).toISOString();
const email = (over: Partial<EmailView> & { id: string }): EmailView => ({
  threadId: over.id,
  campaignId: null,
  campaign: null,
  step: 0,
  to: 'nina@acme.dev',
  contact: null,
  companyId: 'acme',
  company: 'Acme',
  job: { id: 'job-1', title: 'Engineer' },
  subject: 'Hello',
  body: 'Hi',
  status: 'sent',
  scheduledAt: null,
  sentAt: day(1),
  error: null,
  attempts: 1,
  attachmentName: null,
  repliedAt: null,
  createdAt: day(1),
  ...over,
});
const detail = (over: Partial<EmailDetail> & { id: string }): EmailDetail => ({ ...email(over), events: [], ...over });
const mail = (over: Partial<MailMessage> & { id: string; at: string }): MailMessage => ({
  emailId: 'a',
  threadId: 'a',
  direction: 'in',
  address: 'nina@acme.dev',
  name: null,
  subject: 'Re: Hello',
  body: 'Hi',
  auto: false,
  attachments: [],
  ...over,
});

describe('the outbox by job', () => {
  const threads = groupThreads([
    email({ id: 'a', status: 'replied', repliedAt: day(9), sentAt: day(1) }),
    email({ id: 'a2', threadId: 'a', step: 1, status: 'cancelled', sentAt: null }),
    email({ id: 'b', to: 'raj@acme.dev', status: 'bounced', sentAt: day(10) }),
    email({ id: 'c', job: { id: 'job-2', title: 'Designer' }, sentAt: day(5) }), // the same company, another job
    email({ id: 'd', job: null, company: 'Beta', status: 'queued', sentAt: null, createdAt: day(3) }),
    email({ id: 'e2', threadId: 'e', step: 1 }), // its first email is on a page not loaded yet
  ]);

  it('has one row per job, the latest mail first; two jobs of a company stay apart', () => {
    const rows = outboxRows(threads);
    expect(rows.map(r => [r.id, r.company, r.threads.map(t => t.id)])).toEqual([
      ['job-1', 'Acme', ['b', 'a']],
      ['job-2', 'Acme', ['c']],
      ['d', 'Beta', ['d']], // no job any more
    ]);
    expect(rows[0]!.lead.id).toBe('a'); // an answer says more than a later bounce
  });

  it('a filter shows a job when one of its threads fits, and speaks for that thread', () => {
    const problems = outboxRows(threads, 'problems');
    expect(problems.map(r => [r.id, r.lead.id, r.threads.length])).toEqual([['job-1', 'b', 2]]);
    expect(outboxRows(threads, 'waiting').map(r => r.id)).toEqual(['d']);
    expect(outboxRows(threads, 'cancelled')).toEqual([]);
    expect(threadStatus(threads.find(t => t.id === 'a')!)).toBe('replied');
  });
});

describe('a conversation', () => {
  const thread: ConversationThread = {
    id: 'a',
    emails: [
      detail({ id: 'a', sentAt: day(1), status: 'replied' }),
      detail({
        id: 'stopped',
        step: 1,
        sentAt: null,
        status: 'cancelled',
        events: [{ type: 'cancelled', detail: {}, at: day(3) }],
      }),
      detail({ id: 'waiting', step: 2, sentAt: null, status: 'queued', scheduledAt: day(2) }),
    ],
    messages: [
      mail({ id: 'auto', auto: true, at: day(2) }),
      mail({ id: 'answer', at: day(3) }),
      mail({ id: 'mine', direction: 'out', at: day(4) }),
    ],
  };

  it('reads in order of time, with what still waits at the end', () => {
    const entries = conversationEntries(thread);
    expect(entries.map(e => e.id)).toEqual(['a', 'auto', 'stopped', 'answer', 'mine', 'waiting']);
    expect(entries.at(-1)!.at).toBeNull();
    expect(latestEntryId(entries)).toBe('answer');
  });

  it('opens on the last email that went out while nobody answered', () => {
    const quiet = conversationEntries({ ...thread, messages: thread.messages.slice(0, 1) });
    expect(latestEntryId(quiet)).toBe('a');
    const unsent = conversationEntries({ ...thread, emails: thread.emails.slice(2), messages: [] });
    expect(latestEntryId(unsent)).toBe('waiting');
    expect(latestEntryId([])).toBeNull();
  });
});
