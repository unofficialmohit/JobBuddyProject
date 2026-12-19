'use client';

import type { Route } from 'next';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { nextSendingTime, type EmailStatus, type SendingRules } from '@jobbuddy/shared';
import { EmptyState, ErrorNote } from '@web/components/common/empty-state';
import { StatusText } from '@web/components/common/status';
import { ThreadLine } from '@web/components/common/thread-line';
import { Workspace } from '@web/components/common/workspace';
import { Button } from '@web/components/ui/button';
import { Skeleton } from '@web/components/ui/skeleton';
import { useSettings } from '@web/features/account/api';
import { useEmails } from '@web/features/outreach/api';
import { ThreadSheet } from '@web/features/outreach/thread-sheet';
import { groupThreads, nextDue, threadStatus, type Thread } from '@web/features/outreach/threads';
import { dayTime, num, plural } from '@web/lib/format';

const SENT_STATUSES: EmailStatus[] = ['queued', 'sending', 'sent', 'replied', 'bounced', 'failed', 'cancelled'];

const VIEWS: { key: string; label: string; match: (s: EmailStatus) => boolean }[] = [
  { key: 'all', label: 'All', match: () => true },
  { key: 'waiting', label: 'Waiting to send', match: s => s === 'queued' || s === 'sending' },
  { key: 'sent', label: 'Sent', match: s => s === 'sent' },
  { key: 'replied', label: 'Replied', match: s => s === 'replied' },
  { key: 'problems', label: 'Bounced or failed', match: s => s === 'bounced' || s === 'failed' },
  { key: 'cancelled', label: 'Cancelled', match: s => s === 'cancelled' },
];

/** When the next email goes out: its due time moved into the sending window (the cap and gaps can add more). */
function when(t: Thread, rules: SendingRules | undefined, now: number): string {
  const due = nextDue(t);
  if (due?.scheduledAt) {
    const from = new Date(Math.max(new Date(due.scheduledAt).getTime(), now));
    const at = rules ? nextSendingTime(rules, from) : from;
    const what = due.step === 0 ? 'Sends' : 'Follow-up';
    if (!at) return `${what} when your sending days allow`;
    return at.getTime() <= now ? `${what} now` : `${what} ${dayTime(at.toISOString())}`;
  }
  const lastSent = [...t.steps].reverse().find(s => s.sentAt);
  return lastSent ? `Sent ${dayTime(lastSent.sentAt)}` : '';
}

export function OutboxScreen() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const viewKey = params.get('view') ?? 'all';
  const view = VIEWS.find(v => v.key === viewKey) ?? VIEWS[0]!;
  const emails = useEmails({ status: SENT_STATUSES });
  const rules = useSettings().data?.sending;
  const [now] = useState(() => Date.now());
  const all = useMemo(() => groupThreads(emails.data?.pages.flatMap(p => p.emails) ?? []), [emails.data]);
  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const v of VIEWS) c[v.key] = all.filter(t => v.match(threadStatus(t))).length;
    return c;
  }, [all]);
  const shown = all.filter(t => view.match(threadStatus(t)));
  const open = all.find(t => t.id === params.get('thread')) ?? null;

  const go = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    router.replace(`${pathname}?${next.toString()}` as Route, { scroll: false });
  };

  return (
    <Workspace
      title="Outbox"
      description="Every approved email and its follow-ups. Replies and bounces are read from your inbox every 10 minutes."
      scope={
        emails.data ? (
          <>
            <span>
              {plural(shown.length, 'thread')}
              {view.key !== 'all' ? ` of ${num(all.length)}` : ''}
            </span>
            {emails.hasNextPage ? <span>Older threads not loaded yet</span> : null}
          </>
        ) : null
      }
    >
      <div role="group" aria-label="Show" className="mb-4 flex flex-wrap gap-1.5">
        {VIEWS.map(v => (
          <button
            key={v.key}
            type="button"
            aria-pressed={v.key === view.key}
            onClick={() => go({ view: v.key === 'all' ? null : v.key, thread: null })}
            className="tabular rounded-md border px-3 py-1 text-sm text-muted-foreground aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground"
          >
            {v.label} <span className="opacity-80">{counts[v.key] ?? 0}</span>
          </button>
        ))}
      </div>

      {emails.isPending ? (
        <Skeleton className="h-72 w-full" />
      ) : emails.error ? (
        <ErrorNote error={emails.error} />
      ) : !all.length ? (
        <EmptyState
          title="Nothing approved yet"
          action={
            <Button asChild>
              <Link href="/review">Go to Review</Link>
            </Button>
          }
        >
          Approved emails appear here, with each follow-up on the same line.
        </EmptyState>
      ) : !shown.length ? (
        <EmptyState title={`No threads are ${view.label.toLowerCase()}`} />
      ) : (
        <>
          {/* phones: one stacked row per thread, so status and timing stay in view */}
          <ul className="divide-y rounded-lg border bg-card md:hidden">
            {shown.map(t => (
              <li key={t.id} className="relative flex flex-col gap-1.5 px-4 py-3 text-sm hover:bg-muted/50">
                <span className="flex items-baseline justify-between gap-3">
                  <button
                    type="button"
                    className="min-w-0 truncate text-left font-medium after:absolute after:inset-0"
                    onClick={() => go({ thread: t.id })}
                  >
                    {t.first.company}
                  </button>
                  <StatusText status={threadStatus(t)} />
                </span>
                <span className="truncate text-muted-foreground">
                  {t.first.contact?.name ?? t.first.to}
                  {t.first.job ? ` · ${t.first.job.title}` : ''}
                </span>
                <span className="flex items-center justify-between gap-3">
                  <ThreadLine steps={t.steps} />
                  <span className="tabular text-muted-foreground">{when(t, rules, now)}</span>
                </span>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto rounded-lg border bg-card md:block">
            <table className="w-full min-w-[48rem] text-sm">
              <caption className="sr-only">Email threads</caption>
              <thead className="text-left text-muted-foreground">
                <tr className="border-b">
                  <th scope="col" className="sticky left-0 bg-card px-4 py-2.5 font-medium">
                    Company
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    To
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    Thread
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    Status
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    When
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.map(t => (
                  <tr key={t.id} className="border-b last:border-0 hover:bg-muted/50">
                    <th scope="row" className="sticky left-0 bg-card px-4 py-3 text-left font-medium">
                      <button type="button" className="text-left hover:underline" onClick={() => go({ thread: t.id })}>
                        {t.first.company}
                        {t.first.job ? (
                          <span className="block max-w-[18rem] truncate font-normal text-muted-foreground">
                            {t.first.job.title}
                          </span>
                        ) : null}
                      </button>
                    </th>
                    <td className="max-w-[16rem] truncate px-4 py-3">{t.first.contact?.name ?? t.first.to}</td>
                    <td className="px-4 py-3">
                      <ThreadLine steps={t.steps} />
                    </td>
                    <td className="px-4 py-3">
                      <StatusText status={threadStatus(t)} />
                    </td>
                    <td className="tabular px-4 py-3 whitespace-nowrap text-muted-foreground">{when(t, rules, now)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {emails.hasNextPage ? (
        <Button
          variant="outline"
          className="mt-3"
          onClick={() => void emails.fetchNextPage()}
          disabled={emails.isFetchingNextPage}
        >
          {emails.isFetchingNextPage ? 'Loading…' : 'Load older threads'}
        </Button>
      ) : null}

      <ThreadSheet thread={open} onOpenChange={o => !o && go({ thread: null })} />
    </Workspace>
  );
}
