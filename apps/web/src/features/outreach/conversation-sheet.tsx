'use client';

import Link from 'next/link';
import { ErrorNote } from '@web/components/common/empty-state';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@web/components/ui/sheet';
import { Skeleton } from '@web/components/ui/skeleton';
import { useConversation, type ConversationSource } from '@web/features/outreach/api';
import { ConversationThreads } from '@web/features/outreach/conversation';
import { tx } from '@web/i18n';

/** The side panel of the outbox: everything sent and received about one job. */
export function ConversationSheet({ source, onClose }: { source: ConversationSource | null; onClose: () => void }) {
  const { data, isPending, error } = useConversation(source, { live: true });
  return (
    <Sheet open={!!source} onOpenChange={open => !open && onClose()}>
      <SheetContent className="overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-2xl">
        <SheetHeader className="pr-12">
          <SheetTitle className="text-lg leading-snug">
            {data ? (data.job?.title ?? data.company) : tx('direct.history.title')}
          </SheetTitle>
          <SheetDescription>
            {data?.job ? (
              <>
                {data.company} ·{' '}
                <Link href={`/jobs/${data.job.id}`} className="font-medium text-foreground underline">
                  {tx('conversation.openJob')}
                </Link>
              </>
            ) : null}
          </SheetDescription>
        </SheetHeader>
        <div className="px-4 pb-6">
          {data ? (
            <ConversationThreads key={data.job?.id ?? data.threads[0]?.id} conversation={data} openLatest />
          ) : isPending && source ? (
            <Skeleton className="h-64 w-full" />
          ) : null}
          <ErrorNote error={error} />
        </div>
      </SheetContent>
    </Sheet>
  );
}
