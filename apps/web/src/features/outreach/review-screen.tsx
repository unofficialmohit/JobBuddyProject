'use client';

import type { Route } from 'next';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { cn } from 'cn';
import { ApiError } from '@web/lib/api';
import { EmptyState, ErrorNote } from '@web/components/common/empty-state';
import { NativeSelect } from '@web/components/common/native-select';
import { Workspace } from '@web/components/common/workspace';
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@web/components/ui/tabs';
import { useSettings } from '@web/features/account/api';
import { useApprove, useCampaigns, useCancelEmail, useEmails } from '@web/features/outreach/api';
import { DraftEditor } from '@web/features/outreach/draft-editor';
import { groupThreads, stepName, type Thread } from '@web/features/outreach/threads';
import { day, plural } from '@web/lib/format';
import { tx } from '@web/i18n';

export function SetupHint({ error }: { error: unknown }) {
  if (error instanceof ApiError && error.code === 'SETUP_REQUIRED') {
    return (
      <p role="alert" className="text-sm text-destructive">
        {error.message}{' '}
        <Link className="font-medium underline" href="/settings?section=email">
          {tx('outreach.review.openEmailSettings')}
        </Link>
      </p>
    );
  }
  return <ErrorNote error={error} />;
}

function ThreadPanel({ thread, onDone, canRewrite }: { thread: Thread; onDone: () => void; canRewrite: boolean }) {
  const approve = useApprove();
  const cancel = useCancelEmail();
  const { first } = thread;
  const who = first.contact?.name ? `${first.contact.name} <${first.to}>` : first.to;

  return (
    <article className="flex flex-col gap-5" aria-labelledby="thread-title">
      <header className="flex flex-col gap-1">
        <h2 id="thread-title" className="text-xl font-semibold tracking-[-0.01em]">
          {first.company}
          {first.job ? <span className="font-normal text-muted-foreground"> · {first.job.title}</span> : null}
        </h2>
        <p className="text-sm text-muted-foreground">
          {tx('outreach.review.to', { who })}
          {first.contact?.role ? `, ${first.contact.role}` : ''} · {first.campaign}
        </p>
      </header>

      <Tabs defaultValue={first.id} className="gap-4">
        {thread.steps.length > 1 ? (
          <TabsList variant="line" className="justify-start border-b">
            {thread.steps.map(s => (
              <TabsTrigger key={s.id} value={s.id} className="flex-none">
                {stepName(s.step)}
              </TabsTrigger>
            ))}
          </TabsList>
        ) : null}
        {thread.steps.map(s => (
          <TabsContent key={s.id} value={s.id}>
            <DraftEditor key={`${s.id}:${s.subject}:${s.body}`} email={s} canRewrite={canRewrite} />
          </TabsContent>
        ))}
      </Tabs>

      <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-4">
        <Button
          variant="ghost"
          onClick={() => cancel.mutate(first.id, { onSuccess: onDone })}
          disabled={cancel.isPending || approve.isPending}
        >
          {tx('outreach.review.dontSend')}
        </Button>
        <Button
          onClick={() =>
            approve.mutate(
              { ids: [first.id] },
              {
                onSuccess: () => {
                  toast.success(
                    thread.steps.length > 1
                      ? tx('outreach.review.approvedWith', { count: plural(thread.steps.length - 1, 'followUp') })
                      : tx('outreach.review.approved'),
                  );
                  onDone();
                },
              },
            )
          }
          disabled={approve.isPending || cancel.isPending}
        >
          {approve.isPending ? tx('outreach.review.approving') : tx('outreach.review.approveSend')}
        </Button>
      </div>
      <SetupHint error={approve.error ?? cancel.error} />
    </article>
  );
}

function ApproveAll({ campaignId, count }: { campaignId: string; count: number }) {
  const approve = useApprove();
  const [open, setOpen] = useState(false);
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger asChild>
        <Button variant="outline" disabled={!count}>
          {tx('outreach.review.approveAll')} {count ? count : ''}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {tx('outreach.review.approveAllTitle', { count: plural(count, 'draft') })}
          </AlertDialogTitle>
          <AlertDialogDescription>{tx('outreach.review.approveAllBody')}</AlertDialogDescription>
        </AlertDialogHeader>
        <SetupHint error={approve.error} />
        <AlertDialogFooter>
          <AlertDialogCancel>{tx('outreach.review.keepReviewing')}</AlertDialogCancel>
          <AlertDialogAction
            onClick={e => {
              e.preventDefault();
              approve.mutate(
                { campaignId },
                {
                  onSuccess: r => {
                    toast.success(tx('outreach.review.emailsApproved', { count: plural(r.approved, 'email') }));
                    setOpen(false);
                  },
                },
              );
            }}
            disabled={approve.isPending}
          >
            {approve.isPending ? tx('outreach.review.approving') : tx('outreach.review.approveAll')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function ReviewScreen() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const campaignId = params.get('campaign') ?? undefined;
  const { data: campaigns } = useCampaigns();
  const { data: settings } = useSettings();
  const drafts = useEmails({ status: ['draft'], ...(campaignId ? { campaignId } : {}) });
  const threads = useMemo(() => groupThreads(drafts.data?.pages.flatMap(p => p.emails) ?? []), [drafts.data]);
  const selectedId = params.get('thread');
  const index = Math.max(
    0,
    threads.findIndex(t => t.id === selectedId),
  );
  const current = threads[index];

  const go = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    router.replace(`${pathname}?${next.toString()}` as Route, { scroll: false });
  };
  // after approving or cancelling, the next draft in the queue
  const advance = () => go({ thread: threads[index + 1]?.id ?? threads[index - 1]?.id ?? null });

  return (
    <Workspace
      title={tx('outreach.review.title')}
      description={tx('outreach.review.description')}
      tools={
        <>
          <NativeSelect
            aria-label={tx('outreach.campaignLabel')}
            className="w-56"
            value={campaignId ?? ''}
            onChange={e => go({ campaign: e.target.value || null, thread: null })}
          >
            <option value="">{tx('outreach.allCampaigns')}</option>
            {campaigns?.map(c => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </NativeSelect>
          {campaignId ? <ApproveAll campaignId={campaignId} count={threads.length} /> : null}
        </>
      }
      scope={
        drafts.data ? <span>{tx('outreach.review.waiting', { count: plural(threads.length, 'draft') })}</span> : null
      }
    >
      {drafts.isPending ? (
        <Skeleton className="h-80 w-full" />
      ) : drafts.error ? (
        <ErrorNote error={drafts.error} />
      ) : !current ? (
        <EmptyState
          title={tx('outreach.review.none')}
          action={
            <Button asChild>
              <Link href="/jobs">{tx('outreach.review.pickJobs')}</Link>
            </Button>
          }
        >
          {tx('outreach.review.noneHelp')}
        </EmptyState>
      ) : (
        <div className="grid items-start gap-8 lg:grid-cols-[minmax(18rem,24rem)_minmax(0,1fr)]">
          <ul className="overflow-hidden rounded-lg border bg-card" aria-label={tx('outreach.review.drafts')}>
            {threads.map(t => (
              <li key={t.id} className="border-b last:border-0">
                <button
                  type="button"
                  onClick={() => go({ thread: t.id })}
                  aria-current={t.id === current.id ? 'true' : undefined}
                  className={cn(
                    'flex w-full flex-col items-start gap-0.5 px-4 py-3 text-left',
                    t.id === current.id ? 'bg-accent' : 'hover:bg-muted/60',
                  )}
                >
                  <span className="flex w-full items-baseline justify-between gap-3">
                    <span className="truncate font-medium">{t.first.company}</span>
                    <span className="tabular flex-none text-sm text-muted-foreground">{day(t.first.createdAt)}</span>
                  </span>
                  <span className="w-full truncate text-sm text-muted-foreground">
                    {t.first.contact?.name ?? t.first.to}
                    {t.first.job ? ` · ${t.first.job.title}` : ''}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <ThreadPanel key={current.id} thread={current} onDone={advance} canRewrite={!!settings?.ai.enabled} />
        </div>
      )}
    </Workspace>
  );
}
