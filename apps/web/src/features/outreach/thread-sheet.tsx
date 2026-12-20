'use client';

import type { EmailEventType } from '@jobbuddy/shared';
import { ErrorNote } from '@web/components/common/empty-state';
import { StatusText } from '@web/components/common/status';
import { ThreadLine } from '@web/components/common/thread-line';
import { Button } from '@web/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@web/components/ui/sheet';
import { Skeleton } from '@web/components/ui/skeleton';
import { useCancelEmail, useEmail } from '@web/features/outreach/api';
import { SendNow } from '@web/features/outreach/send-now';
import { stepName, type Thread } from '@web/features/outreach/threads';
import { dayTime } from '@web/lib/format';
import { tx } from '@web/i18n';

const eventLabel = (type: EmailEventType) => tx(`outreach.event.${type}`);

function eventNote(detail: Record<string, unknown>): string {
  const parts = [detail.error, detail.reason, detail.subject].filter((v): v is string => typeof v === 'string');
  return parts.join(' · ');
}

function StepDetail({ id }: { id: string }) {
  const { data: email, isPending, error } = useEmail(id);
  if (isPending) return <Skeleton className="h-40" />;
  if (!email) return <ErrorNote error={error} />;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-medium">{stepName(email.step)}</p>
        <StatusText status={email.status} />
      </div>
      <div className="rounded-lg border bg-card p-4 text-sm">
        <p className="font-medium">{email.subject}</p>
        <p className="mt-3 leading-relaxed whitespace-pre-line">{email.body}</p>
      </div>
      {email.error ? <p className="text-sm text-destructive">{email.error}</p> : null}
      {email.status === 'queued' ? <SendNow id={email.id} scheduledAt={email.scheduledAt} /> : null}
      {email.events.length ? (
        <ol className="flex flex-col gap-1 text-sm">
          {email.events.map((ev, i) => (
            <li key={i} className="flex gap-3">
              <span className="tabular w-36 flex-none text-muted-foreground">{dayTime(ev.at)}</span>
              <span>
                {eventLabel(ev.type)}
                {eventNote(ev.detail) ? <span className="text-muted-foreground"> · {eventNote(ev.detail)}</span> : null}
              </span>
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}

export function ThreadSheet({
  thread,
  onOpenChange,
}: {
  thread: Thread | null;
  onOpenChange: (open: boolean) => void;
}) {
  const cancel = useCancelEmail();
  const waiting = thread?.steps.filter(s => s.status === 'queued') ?? [];

  return (
    <Sheet open={!!thread} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
        {thread ? (
          <>
            <SheetHeader>
              <SheetTitle>{thread.first.company}</SheetTitle>
              <SheetDescription>
                {tx('outreach.review.to', { who: thread.first.contact?.name ?? thread.first.to })}
                {thread.first.job ? ` · ${thread.first.job.title}` : ''} ·{' '}
                {thread.first.campaign ?? tx('direct.history.direct')}
              </SheetDescription>
            </SheetHeader>
            <div className="flex flex-col gap-6 px-4 pb-6">
              <ThreadLine steps={thread.steps} />
              {thread.steps.map(s => (
                <StepDetail key={s.id} id={s.id} />
              ))}
              {waiting.length ? (
                <div className="flex flex-col gap-2 border-t pt-4">
                  <p className="text-sm text-muted-foreground">
                    {waiting.length === thread.steps.length
                      ? tx('outreach.sheet.notSent')
                      : tx('outreach.sheet.stopWaiting')}
                  </p>
                  <Button
                    variant="destructive"
                    className="self-start"
                    disabled={cancel.isPending}
                    onClick={() => cancel.mutate(waiting[0]!.id)}
                  >
                    {cancel.isPending
                      ? tx('outreach.sheet.cancelling')
                      : waiting[0]!.step === 0
                        ? tx('outreach.sheet.cancelEmail')
                        : tx('outreach.sheet.stopFollowUps')}
                  </Button>
                  <ErrorNote error={cancel.error} />
                </div>
              ) : null}
            </div>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
