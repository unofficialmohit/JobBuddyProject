'use client';

import { Ban } from 'lucide-react';
import { toast } from 'sonner';
import type { JobDetail } from '@jobbuddy/shared';
import { Button } from '@web/components/ui/button';
import { ErrorNote } from '@web/components/common/empty-state';
import { askFirst } from '@web/components/ui/confirm-modal';
import { useBlockCompany } from '@web/features/jobs/api';
import { errorMessage } from '@web/lib/api';
import { plural } from '@web/lib/format';
import { tx } from '@web/i18n';

type Company = Pick<JobDetail, 'company' | 'companyId' | 'companyWaiting'>;

/** Shown on a job of a blocked company, with the way back. */
export function BlockedNote({ job }: { job: Company }) {
  const unblock = useBlockCompany();
  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border bg-muted px-4 py-3 text-sm"
    >
      <p className="min-w-0 flex-1">{tx('companies.blockedNote', { company: job.company })}</p>
      <Button
        variant="outline"
        size="sm"
        disabled={unblock.isPending}
        onClick={() =>
          unblock.mutate(
            { id: job.companyId, block: false },
            { onSuccess: () => toast.success(tx('companies.unblocked', { company: job.company })) },
          )
        }
      >
        {tx('companies.unblock')}
      </Button>
      <ErrorNote error={unblock.error} className="basis-full" />
    </div>
  );
}

/** Leaves a company's jobs out of the lists from now on; asks first, also about emails still waiting to be sent. */
export function BlockCompany({ job }: { job: Company }) {
  const block = useBlockCompany();
  const { company, companyWaiting: waiting } = job;
  const run = (cancelEmails: boolean) => () =>
    block.mutate(
      { id: job.companyId, block: true, cancelEmails },
      {
        onSuccess: ({ cancelled }) =>
          toast.success(
            cancelled
              ? tx('companies.blockedCancelled', { company, count: plural(cancelled, 'email') })
              : tx('companies.blockedToast', { company }),
          ),
        onError: e => toast.error(errorMessage(e)),
      },
    );
  const ask = () => {
    const only = { label: tx('companies.block'), onPress: run(false) };
    askFirst({
      title: tx('companies.blockTitle', { company }),
      body: tx('companies.blockBody'),
      answers: waiting
        ? [{ label: tx('companies.blockCancel', { count: plural(waiting, 'email') }), onPress: run(true) }, only]
        : [only],
    });
  };
  return (
    <Button variant="ghost" disabled={block.isPending} onClick={ask}>
      <Ban /> {tx('companies.block')}
    </Button>
  );
}
