'use client';

import Link from 'next/link';
import { useMemo } from 'react';
import { EmptyState, ErrorNote } from '@web/components/common/empty-state';
import { FitScore } from '@web/components/common/status';
import { Block, Workspace } from '@web/components/common/workspace';
import { Button } from '@web/components/ui/button';
import { Skeleton } from '@web/components/ui/skeleton';
import { useSettings } from '@web/features/account/api';
import { useJobs } from '@web/features/jobs/api';
import { useEmails, useSummary } from '@web/features/outreach/api';
import { Rate } from '@web/features/outreach/campaigns-screen';
import { groupThreads } from '@web/features/outreach/threads';
import { WORK_MODE_LABEL, day, num, plural } from '@web/lib/format';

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
          {summary.drafts ? `${plural(summary.drafts, 'draft')} to review` : 'No drafts waiting'}
        </p>
        <p className="text-sm text-muted-foreground">
          {summary.queued
            ? `${plural(summary.queued, 'approved email')} queued, follow-ups included.`
            : 'Nothing queued to send.'}
          {rules ? ` Sending runs ${rules.windowStart}–${rules.windowEnd} on your chosen days.` : ''}
        </p>
      </div>
      {summary.drafts ? (
        <Button asChild size="lg">
          <Link href="/review">Review drafts</Link>
        </Button>
      ) : (
        <Button asChild variant="outline" size="lg">
          <Link href="/jobs">Find jobs to email</Link>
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
    ['Sent today', `${num(today.sent)} of ${num(today.limit)}`],
    ['Left today', num(today.remaining)],
    ['Replies today', num(today.replies)],
    ['Bounces today', num(today.bounces)],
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
      title="Replies"
      action={
        <Button variant="link" size="sm" asChild>
          <Link href="/outbox?view=replied">All replies</Link>
        </Button>
      }
    >
      {replied.isPending ? (
        <Skeleton className="h-24" />
      ) : !threads.length ? (
        <p className="text-sm text-muted-foreground">
          No replies yet. They show here as soon as the inbox check finds them.
        </p>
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
                  <span className="tabular flex-none text-sm text-muted-foreground">emailed {day(last.sentAt)}</span>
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
      title="New qualified jobs"
      action={
        <Button variant="link" size="sm" asChild>
          <Link href="/jobs">{total > 5 ? `All ${num(total)}` : 'All jobs'}</Link>
        </Button>
      }
    >
      {jobs.isPending ? (
        <Skeleton className="h-40" />
      ) : jobs.error ? (
        <ErrorNote error={jobs.error} />
      ) : !list.length ? (
        <p className="text-sm text-muted-foreground">No new qualified jobs. The next refresh runs within 6 hours.</p>
      ) : (
        <ul className="divide-y rounded-lg border bg-card">
          {list.map(job => (
            <li key={job.id}>
              <Link href={`/jobs?job=${job.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-muted/50">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{job.title}</span>
                  <span className="block truncate text-sm text-muted-foreground">
                    {job.company}
                    {job.workMode ? ` · ${WORK_MODE_LABEL[job.workMode]}` : ''}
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
    <Block title="Campaigns">
      <div className="overflow-x-auto rounded-lg border bg-card">
        <table className="tabular w-full min-w-[32rem] text-sm">
          <caption className="sr-only">Results per campaign, first emails only</caption>
          <thead className="text-left text-muted-foreground">
            <tr className="border-b">
              <th scope="col" className="px-4 py-2.5 font-medium">
                Campaign
              </th>
              <th scope="col" className="px-4 py-2.5 text-right font-medium">
                Drafted
              </th>
              <th scope="col" className="px-4 py-2.5 text-right font-medium">
                Sent
              </th>
              <th scope="col" className="px-4 py-2.5 text-right font-medium">
                Replied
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
  const { error } = useSummary();
  return (
    <Workspace title="Today" tools={<TodayLine />}>
      {error ? (
        <EmptyState title="Could not load today’s numbers">
          <ErrorNote error={error} />
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-10">
          <Waiting />
          <div className="grid items-start gap-10 lg:grid-cols-2">
            <Replies />
            <NewMatches />
          </div>
          <CampaignFunnel />
        </div>
      )}
    </Workspace>
  );
}
