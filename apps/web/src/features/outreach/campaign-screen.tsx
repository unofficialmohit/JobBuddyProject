'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { EMAIL_STATUSES } from '@jobbuddy/shared';
import { ErrorNote } from '@web/components/common/empty-state';
import { StatusText } from '@web/components/common/status';
import { Block, Workspace } from '@web/components/common/workspace';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@web/components/ui/alert-dialog';
import { Button } from '@web/components/ui/button';
import { Skeleton } from '@web/components/ui/skeleton';
import { useApprove, useCampaigns, useEmails, useSaveCampaign, useSummary } from '@web/features/outreach/api';
import { CampaignForm } from '@web/features/outreach/campaign-form';
import { Rate } from '@web/features/outreach/campaigns-screen';
import { SetupHint } from '@web/features/outreach/review-screen';
import { groupThreads, threadStatus } from '@web/features/outreach/threads';
import { num, plural } from '@web/lib/format';
import { tx } from '@web/i18n';

function SendCampaign({ campaignId, count }: { campaignId: string; count: number }) {
  const approve = useApprove();
  const [open, setOpen] = useState(false);
  return (
    <AlertDialog
      open={open}
      onOpenChange={next => {
        if (!next) approve.reset();
        setOpen(next);
      }}
    >
      <AlertDialogTrigger asChild>
        <Button disabled={!count}>{tx('outreach.sendCampaign.button')}</Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{tx('outreach.sendCampaign.title', { count: plural(count, 'draft') })}</AlertDialogTitle>
          <AlertDialogDescription>{tx('outreach.sendCampaign.body')}</AlertDialogDescription>
        </AlertDialogHeader>
        <SetupHint error={approve.error} />
        <AlertDialogFooter>
          <AlertDialogCancel>{tx('common.cancel')}</AlertDialogCancel>
          <AlertDialogAction
            disabled={approve.isPending}
            onClick={e => {
              e.preventDefault();
              approve.mutate(
                { campaignId },
                {
                  onSuccess: r => {
                    toast.success(tx('outreach.sendCampaign.toast', { count: plural(r.approved, 'email') }));
                    setOpen(false);
                  },
                },
              );
            }}
          >
            {approve.isPending ? tx('outreach.sendCampaign.sending') : tx('outreach.sendCampaign.button')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function CampaignJobs({ campaignId }: { campaignId: string }) {
  const emails = useEmails({ status: [...EMAIL_STATUSES], campaignId });
  const threads = useMemo(
    () => groupThreads(emails.data?.pages.flatMap(p => p.emails) ?? []).filter(t => t.first.status !== 'cancelled'),
    [emails.data],
  );
  return (
    <Block title={tx('outreach.sendCampaign.jobsTitle')}>
      {emails.isPending ? (
        <Skeleton className="h-24 w-full" />
      ) : threads.length ? (
        <ul className="divide-y rounded-lg border bg-card">
          {threads.map(t => (
            <li key={t.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">
                  {t.first.job ? (
                    <Link href={`/jobs/${t.first.job.id}`} className="hover:underline">
                      {t.first.job.title}
                    </Link>
                  ) : (
                    t.first.company
                  )}
                  <span className="font-normal text-muted-foreground"> · {t.first.company}</span>
                </p>
                <p className="truncate text-sm text-muted-foreground">{t.first.to}</p>
              </div>
              <StatusText status={threadStatus(t)} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">{tx('outreach.sendCampaign.jobsNone')}</p>
      )}
      <ErrorNote error={emails.error} />
    </Block>
  );
}

export function CampaignScreen({ id }: { id: string }) {
  const { data: campaigns, isPending } = useCampaigns();
  const { data: summary } = useSummary();
  const save = useSaveCampaign();
  const campaign = campaigns?.find(c => c.id === id);
  const f = summary?.campaigns.find(c => c.id === id);

  if (isPending) return <Skeleton className="m-8 h-96" />;
  if (!campaign) {
    return (
      <Workspace title={tx('outreach.campaign.notFound')}>
        <Link href="/campaigns" className="underline">
          {tx('outreach.campaign.all')}
        </Link>
      </Workspace>
    );
  }

  const paused = campaign.status === 'paused';
  const facts: [string, React.ReactNode][] = [
    [tx('outreach.campaigns.colReview'), num(campaign.threads.draft ?? 0)],
    [tx('outreach.campaigns.colQueued'), num(campaign.threads.queued ?? 0)],
    [tx('outreach.campaign.firstSent'), num(f?.sent ?? 0)],
    [tx('outreach.campaigns.colReplied'), <Rate key="r" part={f?.replied ?? 0} whole={f?.sent ?? 0} />],
    [tx('outreach.campaigns.colBounced'), <Rate key="b" part={f?.bounced ?? 0} whole={f?.sent ?? 0} />],
  ];

  return (
    <Workspace
      title={campaign.name}
      description={
        [
          paused ? tx('outreach.campaign.pausedNote') : null,
          campaign.attachResume && campaign.resumeName ? tx('resumes.onCampaign', { name: campaign.resumeName }) : null,
        ]
          .filter(Boolean)
          .join(' · ') || undefined
      }
      tools={
        <>
          <SendCampaign campaignId={id} count={campaign.threads.draft ?? 0} />
          <Button variant="outline" asChild>
            <Link href={`/review?campaign=${id}`}>{tx('outreach.draft.reviewDrafts')}</Link>
          </Button>
          <Button
            variant={paused ? 'default' : 'outline'}
            disabled={save.isPending}
            onClick={() =>
              save.mutate(
                { id, input: { status: paused ? 'active' : 'paused' } },
                {
                  onSuccess: () =>
                    toast.success(paused ? tx('outreach.campaign.resumed') : tx('outreach.campaign.pausedToast')),
                },
              )
            }
          >
            {paused ? tx('outreach.campaign.resume') : tx('outreach.campaign.pause')}
          </Button>
        </>
      }
    >
      <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-10">
          <CampaignJobs campaignId={id} />
          <Block title={tx('outreach.campaign.settings')} className="max-w-2xl">
            <CampaignForm
              key={campaign.id}
              campaign={campaign}
              onSaved={() => toast.success(tx('outreach.campaign.saved'))}
            />
          </Block>
        </div>
        <Block title={tx('outreach.campaign.results')}>
          <dl className="tabular divide-y rounded-lg border bg-card text-sm">
            {facts.map(([label, value]) => (
              <div key={label} className="flex items-baseline justify-between gap-4 px-4 py-2.5">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="font-medium">{value}</dd>
              </div>
            ))}
          </dl>
          <ErrorNote error={save.error} />
        </Block>
      </div>
    </Workspace>
  );
}
