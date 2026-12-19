import type { EmailStatus, EmailView } from '@jobbuddy/shared';
import { tx } from '@web/i18n';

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

export const stepName = (step: number) =>
  step === 0 ? tx('outreach.firstEmail') : tx('outreach.followUpN', { n: step });
