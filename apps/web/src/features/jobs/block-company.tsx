'use client';

import { Ban } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import type { JobDetail } from '@jobbuddy/shared';
import { ErrorNote } from '@web/components/common/empty-state';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@web/components/ui/alert-dialog';
import { Button } from '@web/components/ui/button';
import { Checkbox } from '@web/components/ui/checkbox';
import { useBlockCompany } from '@web/features/jobs/api';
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
  const [open, setOpen] = useState(false);
  const [cancelEmails, setCancelEmails] = useState(false);
  const { company, companyWaiting: waiting } = job;

  const submit = () =>
    block.mutate(
      { id: job.companyId, block: true, cancelEmails: cancelEmails && waiting > 0 },
      {
        onSuccess: ({ cancelled }) => {
          toast.success(
            cancelled
              ? tx('companies.blockedCancelled', { company, count: plural(cancelled, 'email') })
              : tx('companies.blockedToast', { company }),
          );
          setOpen(false);
        },
      },
    );

  return (
    <>
      <Button variant="ghost" onClick={() => setOpen(true)}>
        <Ban /> {tx('companies.block')}
      </Button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{tx('companies.blockTitle', { company })}</AlertDialogTitle>
            <AlertDialogDescription>{tx('companies.blockBody')}</AlertDialogDescription>
          </AlertDialogHeader>
          {waiting ? (
            <label className="flex items-start gap-2 text-sm">
              <Checkbox
                className="mt-0.5"
                checked={cancelEmails}
                onCheckedChange={on => setCancelEmails(on === true)}
              />
              {tx('companies.cancelWaiting', { count: plural(waiting, 'email') })}
            </label>
          ) : null}
          <ErrorNote error={block.error} />
          <AlertDialogFooter>
            <AlertDialogCancel>{tx('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              disabled={block.isPending}
              onClick={e => {
                e.preventDefault();
                submit();
              }}
            >
              {tx('companies.block')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
