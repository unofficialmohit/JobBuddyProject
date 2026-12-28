'use client';

import type { Route } from 'next';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import {
  OUTBOX_VIEWS,
  groupThreads,
  nextDue,
  nextSendingTime,
  outboxRows,
  repliedAt,
  threadStatus,
  type OutboxRow,
  type OutboxView,
  type SendingRules,
  type Thread,
} from '@jobbuddy/shared';
import { EmptyState, ErrorNote } from '@web/components/common/empty-state';
import { StatusText } from '@web/components/common/status';
import { ThreadLine } from '@web/components/common/thread-line';
import { Workspace } from '@web/components/common/workspace';
import { Button } from '@web/components/ui/button';
import { Skeleton } from '@web/components/ui/skeleton';
import { useSettings } from '@web/features/account/api';
import { useEmails, type ConversationSource } from '@web/features/outreach/api';
import { ConversationSheet } from '@web/features/outreach/conversation-sheet';
import { dayTime, num, plural } from '@web/lib/format';
import { tx } from '@web/i18n';

const VIEWS = Object.keys(OUTBOX_VIEWS) as OutboxView[];
const viewLabel = (view: OutboxView) => tx(`outreach.outbox.views.${view}`);

/**
 * When the last answer came, or when the next email goes out: its due time moved into the sending window (the cap
 * and gaps can add more).
 */
function when(t: Thread, rules: SendingRules | undefined, now: number): string {
  const replied = repliedAt(t);
  if (replied) return tx('conversation.repliedAt', { when: dayTime(replied) });
  const due = nextDue(t);
  if (due?.scheduledAt) {
    const from = new Date(Math.max(new Date(due.scheduledAt).getTime(), now));
    const at = rules ? nextSendingTime(rules, from) : from;
    const first = due.step === 0;
    if (!at) return first ? tx('outreach.outbox.sendsWhenAllowed') : tx('outreach.outbox.followUpWhenAllowed');
    if (at.getTime() <= now) return first ? tx('outreach.outbox.sendsNow') : tx('outreach.outbox.followUpNow');
    const time = dayTime(at.toISOString());
    return first ? tx('outreach.outbox.sendsAt', { when: time }) : tx('outreach.outbox.followUpAt', { when: time });
  }
  const lastSent = [...t.steps].reverse().find(s => s.sentAt);
  return lastSent ? tx('outreach.outbox.sentAt', { when: dayTime(lastSent.sentAt) }) : '';
}

const personOf = (t: Thread) => t.first.contact?.name ?? t.first.to;

/** Who the row speaks for, and how many others got an email about the same job. */
function People({ row }: { row: OutboxRow }) {
  const others = row.threads.length - 1;
  return (
    <>
      {personOf(row.lead)}
      {others ? (
        <span className="text-muted-foreground" title={row.threads.map(personOf).join(', ')}>
          {' '}
          +{num(others)}
        </span>
      ) : null}
    </>
  );
}

export function OutboxScreen() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const view = VIEWS.find(v => v === params.get('view')) ?? 'all';
  const emails = useEmails({ status: OUTBOX_VIEWS.all });
  const rules = useSettings().data?.sending;
  const [now] = useState(() => Date.now());
  const rows = useMemo(() => {
    const threads = groupThreads(emails.data?.pages.flatMap(p => p.emails) ?? []);
    return Object.fromEntries(VIEWS.map(v => [v, outboxRows(threads, v)])) as Record<OutboxView, OutboxRow[]>;
  }, [emails.data]);
  const all = rows.all;
  const shown = rows[view];
  const jobId = params.get('job');
  const emailId = params.get('thread'); // links from other pages, and emails whose job no longer exists
  const source = useMemo<ConversationSource | null>(
    () => (jobId ? { jobId } : emailId ? { emailId } : null),
    [jobId, emailId],
  );

  const go = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    router.replace(`${pathname}?${next.toString()}` as Route, { scroll: false });
  };
  const open = (row: OutboxRow) => go(row.job ? { job: row.job.id, thread: null } : { thread: row.id, job: null });

  return (
    <Workspace
      title={tx('outreach.outbox.title')}
      description={tx('outreach.outbox.description')}
      scope={
        emails.data ? (
          <>
            <span>
              {plural(shown.length, 'job')}
              {view !== 'all' ? ` ${tx('outreach.outbox.ofAll', { n: num(all.length) })}` : ''}
            </span>
            {emails.hasNextPage ? <span>{tx('outreach.outbox.older')}</span> : null}
          </>
        ) : null
      }
    >
      <div role="group" aria-label={tx('outreach.outbox.show')} className="mb-4 flex flex-wrap gap-1.5">
        {VIEWS.map(v => (
          <button
            key={v}
            type="button"
            aria-pressed={v === view}
            onClick={() => go({ view: v === 'all' ? null : v })}
            className="tabular rounded-md border px-3 py-1 text-sm text-muted-foreground aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground"
          >
            {viewLabel(v)} <span className="opacity-80">{num(rows[v].length)}</span>
          </button>
        ))}
      </div>

      {emails.isPending ? (
        <Skeleton className="h-72 w-full" />
      ) : emails.error ? (
        <ErrorNote error={emails.error} />
      ) : !all.length ? (
        <EmptyState
          title={tx('outreach.outbox.none')}
          action={
            <Button asChild>
              <Link href="/review">{tx('outreach.outbox.goReview')}</Link>
            </Button>
          }
        >
          {tx('outreach.outbox.noneHelp')}
        </EmptyState>
      ) : !shown.length ? (
        <EmptyState title={tx('outreach.outbox.noneInView', { view: viewLabel(view).toLowerCase() })} />
      ) : (
        <>
          {/* phones: one stacked row per job, so status and timing stay in view */}
          <ul className="divide-y rounded-lg border bg-card md:hidden">
            {shown.map(row => (
              <li key={row.id} className="relative flex flex-col gap-1.5 px-4 py-3 text-sm hover:bg-muted/50">
                <span className="flex items-baseline justify-between gap-3">
                  <button
                    type="button"
                    className="min-w-0 truncate text-left font-medium after:absolute after:inset-0"
                    onClick={() => open(row)}
                  >
                    {row.job?.title ?? row.company}
                  </button>
                  <StatusText status={threadStatus(row.lead)} />
                </span>
                <span className="truncate text-muted-foreground">
                  {row.job ? `${row.company} · ` : ''}
                  <People row={row} />
                </span>
                <span className="flex items-center justify-between gap-3">
                  <ThreadLine steps={row.lead.steps} />
                  <span className="tabular text-muted-foreground">{when(row.lead, rules, now)}</span>
                </span>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto rounded-lg border bg-card md:block">
            <table className="w-full min-w-[48rem] text-sm">
              <caption className="sr-only">{tx('outreach.outbox.caption')}</caption>
              <thead className="text-left text-muted-foreground">
                <tr className="border-b">
                  <th scope="col" className="sticky left-0 bg-card px-4 py-2.5 font-medium">
                    {tx('outreach.outbox.colJob')}
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    {tx('outreach.outbox.colTo')}
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    {tx('outreach.outbox.colThread')}
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    {tx('outreach.outbox.colStatus')}
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    {tx('outreach.outbox.colWhen')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.map(row => (
                  <tr key={row.id} className="border-b last:border-0 hover:bg-muted/50">
                    <th scope="row" className="sticky left-0 bg-card px-4 py-3 text-left font-medium">
                      <button
                        type="button"
                        className="block max-w-[22rem] text-left hover:underline"
                        onClick={() => open(row)}
                      >
                        <span className="block truncate">{row.job?.title ?? row.company}</span>
                        {row.job ? (
                          <span className="block truncate font-normal text-muted-foreground">{row.company}</span>
                        ) : null}
                      </button>
                    </th>
                    <td className="max-w-[16rem] truncate px-4 py-3">
                      <People row={row} />
                    </td>
                    <td className="px-4 py-3">
                      <ThreadLine steps={row.lead.steps} />
                    </td>
                    <td className="px-4 py-3">
                      <StatusText status={threadStatus(row.lead)} />
                    </td>
                    <td className="tabular px-4 py-3 whitespace-nowrap text-muted-foreground">
                      {when(row.lead, rules, now)}
                    </td>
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
          {emails.isFetchingNextPage ? tx('outreach.outbox.loading') : tx('outreach.outbox.loadOlder')}
        </Button>
      ) : null}

      <ConversationSheet source={source} onClose={() => go({ job: null, thread: null })} />
    </Workspace>
  );
}
