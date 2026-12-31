'use client';

import { toast } from 'sonner';
import { EmptyState, ErrorNote, LoadError } from '@web/components/common/empty-state';
import { Button } from '@web/components/ui/button';
import { Skeleton } from '@web/components/ui/skeleton';
import { useBlockCompany, useBlockedCompanies } from '@web/features/jobs/api';
import { day } from '@web/lib/format';
import { tx } from '@web/i18n';

/** Companies whose jobs are left out of the lists. A company is blocked from one of its jobs. */
export function BlockedCompanies() {
  const query = useBlockedCompanies();
  const { data, isPending } = query;
  const unblock = useBlockCompany();
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">{tx('companies.intro')}</p>
      {isPending ? (
        <Skeleton className="h-24" />
      ) : data?.length ? (
        <ul className="divide-y rounded-lg border bg-card">
          {data.map(c => (
            <li key={c.id} className="flex items-center gap-4 px-4 py-3 text-sm">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{c.name}</p>
                <p className="text-muted-foreground">{tx('companies.since', { when: day(c.blockedAt) })}</p>
              </div>
              <Button
                variant="outline"
                size="sm"
                aria-label={tx('companies.unblockLabel', { company: c.name })}
                disabled={unblock.isPending && unblock.variables.id === c.id}
                onClick={() =>
                  unblock.mutate(
                    { id: c.id, block: false },
                    { onSuccess: () => toast.success(tx('companies.unblocked', { company: c.name })) },
                  )
                }
              >
                {tx('companies.unblock')}
              </Button>
            </li>
          ))}
        </ul>
      ) : data ? (
        <EmptyState title={tx('companies.none')}>{tx('companies.noneHelp')}</EmptyState>
      ) : (
        <LoadError query={query} />
      )}
      <ErrorNote error={unblock.error} />
    </div>
  );
}
