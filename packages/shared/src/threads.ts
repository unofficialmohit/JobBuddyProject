import type { ConversationThread, MailMessage } from '@shared/conversation';
import type { EmailDetail, EmailStatus, EmailView } from '@shared/outreach';

/* How the apps arrange emails: the steps sent to one person, and everything about one job. */

/** One person's emails: the first one and its follow-ups. */
export type Thread = { id: string; first: EmailView; steps: EmailView[] };

/** Emails grouped by thread, newest thread first, steps in order. Threads whose first email is not loaded are left out. */
export function groupThreads(emails: EmailView[]): Thread[] {
  const byThread = new Map<string, EmailView[]>();
  for (const e of emails) {
    const list = byThread.get(e.threadId);
    if (list) list.push(e);
    else byThread.set(e.threadId, [e]);
  }
  const threads: Thread[] = [];
  for (const [id, steps] of byThread) {
    steps.sort((a, b) => a.step - b.step);
    const first = steps.find(s => s.step === 0);
    if (first) threads.push({ id, first, steps });
  }
  return threads.sort((a, b) => b.first.createdAt.localeCompare(a.first.createdAt));
}

const ACTIVE: EmailStatus[] = ['sending', 'sent', 'replied', 'bounced', 'failed'];

/** What a thread is doing now: its latest step that went out (or failed), else its first email's status. */
export function threadStatus(t: Thread): EmailStatus {
  if (t.steps.some(s => s.status === 'replied')) return 'replied';
  if (t.steps.some(s => s.status === 'bounced')) return 'bounced';
  const latest = [...t.steps].reverse().find(s => ACTIVE.includes(s.status));
  return latest?.status ?? t.first.status;
}

/** The next step waiting to go out, if any. */
export const nextDue = (t: Thread) => t.steps.find(s => s.status === 'queued' && s.scheduledAt);

/** When the latest answer in a thread came, if there is one. */
export const repliedAt = (t: Thread) => t.steps.find(s => s.repliedAt)?.repliedAt ?? null;

/** When something last happened in a thread: an answer came, or an email went out. */
const lastActivity = (t: Thread) =>
  t.steps.reduce((latest, s) => [latest, s.repliedAt ?? '', s.sentAt ?? ''].sort().at(-1)!, t.first.createdAt);

/** The outbox's filters and the thread statuses each one shows. */
export const OUTBOX_VIEWS = {
  all: ['queued', 'sending', 'sent', 'replied', 'bounced', 'failed', 'cancelled'],
  waiting: ['queued', 'sending'],
  sent: ['sent'],
  replied: ['replied'],
  problems: ['bounced', 'failed'],
  cancelled: ['cancelled'],
} satisfies Record<string, EmailStatus[]>;
export type OutboxView = keyof typeof OUTBOX_VIEWS;

/** One job in the outbox, with everyone emailed about it. */
export type OutboxRow = {
  /** the job's id; the thread's for an email whose job no longer exists */
  id: string;
  job: EmailView['job'];
  company: string;
  /** the thread the row speaks for: an answered one first, else the one active last */
  lead: Thread;
  /** every thread of the job, the one active last first */
  threads: Thread[];
};

/** The jobs that have a thread in this view, the one with the latest mail first. */
export function outboxRows(threads: Thread[], view: OutboxView = 'all'): OutboxRow[] {
  const shown: readonly EmailStatus[] = OUTBOX_VIEWS[view];
  const byActivity = threads
    .map(thread => ({ thread, at: lastActivity(thread) }))
    .sort((a, b) => b.at.localeCompare(a.at))
    .map(t => t.thread);
  const byJob = new Map<string, Thread[]>();
  for (const t of byActivity) {
    const key = t.first.job?.id ?? t.id;
    byJob.set(key, [...(byJob.get(key) ?? []), t]);
  }
  return [...byJob].flatMap(([id, list]) => {
    const inView = list.filter(t => shown.includes(threadStatus(t)));
    const lead = inView.find(t => threadStatus(t) === 'replied') ?? inView[0];
    return lead ? [{ id, job: lead.first.job, company: lead.first.company, lead, threads: list }] : [];
  });
}

/* ---------- one conversation ---------- */

/** An email of the thread, or a mail that came back (or was written as an answer). */
export type ConversationEntry =
  | { kind: 'email'; id: string; at: string | null; email: EmailDetail }
  | { kind: 'message'; id: string; at: string; message: MailMessage };

/** Sorts after every date. */
const LAST = '9';
const isWaiting = (e: EmailDetail) => e.status === 'queued' || e.status === 'sending';

/** Everything in a thread by time; an email that never went out stands where it ended, one still waiting comes last. */
export function conversationEntries(thread: ConversationThread): ConversationEntry[] {
  const emails = thread.emails.map((email): ConversationEntry => {
    const at = email.sentAt ?? (isWaiting(email) ? null : (email.events.at(-1)?.at ?? email.createdAt));
    return { kind: 'email', id: email.id, at, email };
  });
  const messages = thread.messages.map((m): ConversationEntry => ({ kind: 'message', id: m.id, at: m.at, message: m }));
  // sorting keeps the order of equal ones: an answer that came in the same second stays under its email
  return [...emails, ...messages].sort((a, b) => (a.at ?? LAST).localeCompare(b.at ?? LAST));
}

/** The entry to show unfolded: the latest answer from a person, else the latest email that went out. */
export function latestEntryId(entries: ConversationEntry[]): string | null {
  const newest = [...entries].reverse();
  const answer = newest.find(e => e.kind === 'message' && e.message.direction === 'in' && !e.message.auto);
  return (answer ?? newest.find(e => e.kind === 'email' && !!e.email.sentAt) ?? newest[0])?.id ?? null;
}
