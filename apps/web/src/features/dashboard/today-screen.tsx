'use client';

import Link from 'next/link';
import { useMemo } from 'react';
import { groupThreads } from '@jobbuddy/shared';
import { EmptyState, LoadError } from '@web/components/common/empty-state';
import { FitScore } from '@web/components/common/status';
import { Block, Workspace } from '@web/components/common/workspace';
import { Button } from '@web/components/ui/button';
import { Skeleton } from '@web/components/ui/skeleton';
import { useSettings } from '@web/features/account/api';
import { useJobs } from '@web/features/jobs/api';
import { useEmails, useSummary } from '@web/features/outreach/api';
import { Rate } from '@web/features/outreach/campaigns-screen';
import { day, num, plural, workModeLabel } from '@web/lib/format';
import { tx } from '@web/i18n';

const NEW_MATCHES = {
  bucket: ['qualified' as const],
  status: ['new' as const],
  mode: [],
  q: '',
  sort: 'score' as const,
};

function Waiting() {
  const { data: summary } = useSummary();
  const { data: settings } = useSettings();
  if (!summary) return <Skeleton className="h-24" />;
  const rules = settings?.sending;
  return (
    <div className="flex flex-col gap-4 rounded-lg border bg-card p-5 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <p className="text-lg font-semibold">
          {summary.drafts
            ? tx('today.draftsToReview', { count: plural(summary.drafts, 'draft') })
            : tx('today.noDrafts')}
        </p>
        <p className="text-sm text-muted-foreground">
          {summary.queued
            ? tx('today.queued', { count: plural(summary.queued, 'approvedEmail') })
            : tx('today.nothingQueued')}
          {rules ? ` ${tx('today.sendingRuns', { start: rules.windowStart, end: rules.windowEnd })}` : ''}
        </p>
      </div>
      {summary.drafts ? (
        <Button asChild size="lg">
          <Link href="/review">{tx('today.reviewDrafts')}</Link>
        </Button>
      ) : (
        <Button asChild variant="outline" size="lg">
          <Link href="/jobs">{tx('today.findJobs')}</Link>
        </Button>
      )}
    </div>
  );
}

function TodayLine() {
  const { data: summary } = useSummary();
  if (!summary) return null;
  const { today } = summary;
  const facts: [string, string][] = [
    [tx('today.sentToday'), tx('today.sentOf', { sent: num(today.sent), limit: num(today.limit) })],
    [tx('today.leftToday'), num(today.remaining)],
    [tx('today.repliesToday'), num(today.replies)],
    [tx('today.bouncesToday'), num(today.bounces)],
  ];
  return (
    <dl className="tabular flex flex-wrap gap-x-8 gap-y-2 text-sm">
      {facts.map(([label, value]) => (
        <div key={label} className="flex items-baseline gap-2">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="font-semibold">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Replies() {
  const replied = useEmails({ status: ['replied'] });
  const threads = useMemo(
    () => groupThreads(replied.data?.pages.flatMap(p => p.emails) ?? []).slice(0, 5),
    [replied.data],
  );
  return (
    <Block
      title={tx('today.replies')}
      action={
        <Button variant="link" size="sm" asChild>
          <Link href="/outbox?view=replied">{tx('today.allReplies')}</Link>
        </Button>
      }
    >
      {replied.isPending ? (
        <Skeleton className="h-24" />
      ) : !threads.length ? (
        <p className="text-sm text-muted-foreground">{tx('today.noReplies')}</p>
      ) : (
        <ul className="divide-y rounded-lg border bg-card">
          {threads.map(t => {
            const last = [...t.steps].reverse().find(s => s.status === 'replied') ?? t.first;
            return (
              <li key={t.id}>
                <Link href={`/outbox?thread=${t.id}`} className="flex items-baseline gap-3 px-4 py-3 hover:bg-muted/50">
                  <span className="min-w-0 flex-1 truncate">
                    <span className="font-medium">{t.first.contact?.name ?? t.first.to}</span>
                    <span className="text-muted-foreground"> · {t.first.company}</span>
                  </span>
                  <span className="tabular flex-none text-sm text-muted-foreground">
                    {tx('today.emailed', { date: day(last.sentAt) })}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Block>
  );
}

function NewMatches() {
  const jobs = useJobs(NEW_MATCHES);
  const list = jobs.data?.pages[0]?.jobs.slice(0, 5) ?? [];
  const total = jobs.data?.pages[0]?.total ?? 0;
  return (
    <Block
      title={tx('today.newQualified')}
      action={
        <Button variant="link" size="sm" asChild>
          <Link href="/jobs">{total > 5 ? tx('today.allN', { n: num(total) }) : tx('today.allJobs')}</Link>
        </Button>
      }
    >
      {jobs.isPending ? (
        <Skeleton className="h-40" />
      ) : jobs.error ? (
        <LoadError query={jobs} />
      ) : !list.length ? (
        <p className="text-sm text-muted-foreground">{tx('today.noNewJobs')}</p>
      ) : (
        <ul className="divide-y rounded-lg border bg-card">
          {list.map(job => (
            <li key={job.id}>
              <Link href={`/jobs?job=${job.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-muted/50">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{job.title}</span>
                  <span className="block truncate text-sm text-muted-foreground">
                    {job.company}
                    {job.workMode ? ` · ${workModeLabel(job.workMode)}` : ''}
                    {job.location ? ` · ${job.location}` : ''}
                  </span>
                </span>
                <FitScore score={job.match.score} bucket={job.match.bucket} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Block>
  );
}

function CampaignFunnel() {
  const { data: summary } = useSummary();
  if (!summary?.campaigns.length) return null;
  return (
    <Block title={tx('today.campaigns')}>
      <div className="overflow-x-auto rounded-lg border bg-card">
        <table className="tabular w-full min-w-[32rem] text-sm">
          <caption className="sr-only">{tx('today.funnelCaption')}</caption>
          <thead className="text-left text-muted-foreground">
            <tr className="border-b">
              <th scope="col" className="px-4 py-2.5 font-medium">
                {tx('today.colCampaign')}
              </th>
              <th scope="col" className="px-4 py-2.5 text-right font-medium">
                {tx('today.colDrafted')}
              </th>
              <th scope="col" className="px-4 py-2.5 text-right font-medium">
                {tx('today.colSent')}
              </th>
              <th scope="col" className="px-4 py-2.5 text-right font-medium">
                {tx('today.colReplied')}
              </th>
            </tr>
          </thead>
          <tbody>
            {summary.campaigns.map(c => (
              <tr key={c.id} className="border-b last:border-0">
                <th scope="row" className="px-4 py-2.5 text-left font-medium">
                  <Link href={`/campaigns/${c.id}`} className="hover:underline">
                    {c.name}
                  </Link>
                </th>
                <td className="px-4 py-2.5 text-right">{num(c.drafted)}</td>
                <td className="px-4 py-2.5 text-right">{num(c.sent)}</td>
                <td className="px-4 py-2.5 text-right">
                  <Rate part={c.replied} whole={c.sent} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Block>
  );
}

export function TodayScreen() {
  const summary = useSummary();
  return (
    <Workspace title={tx('today.title')} tools={<TodayLine />}>
      {summary.error ? (
        <EmptyState title={tx('today.loadError')}>
          <LoadError query={summary} />
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-10">
          <Waiting />
          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-10 lg:grid-cols-2">
            <Replies />
            <NewMatches />
          </div>
          <CampaignFunnel />
        </div>
      )}
    </Workspace>
  );
}
