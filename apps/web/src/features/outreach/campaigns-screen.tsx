'use client';

import { Plus } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { EmptyState, ErrorNote } from '@web/components/common/empty-state';
import { Workspace } from '@web/components/common/workspace';
import { Button } from '@web/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@web/components/ui/dialog';
import { Skeleton } from '@web/components/ui/skeleton';
import { useCampaigns, useSummary } from '@web/features/outreach/api';
import { CampaignForm } from '@web/features/outreach/campaign-form';
import { num } from '@web/lib/format';
import { tx } from '@web/i18n';

/** "25%" with its denominator beside it; a dash when nothing has been sent. */
export function Rate({ part, whole }: { part: number; whole: number }) {
  if (!whole) return <span className="text-muted-foreground">–</span>;
  return (
    <span>
      {Math.round((part / whole) * 100)}%
      <span className="text-muted-foreground"> {tx('outreach.campaigns.ofWhole', { n: num(whole) })}</span>
    </span>
  );
}

export function CampaignsScreen() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const { data: campaigns, isPending, error } = useCampaigns();
  const { data: summary } = useSummary();
  const creating = params.get('new') === '1';
  const setCreating = (open: boolean) => router.replace(open ? `${pathname}?new=1` : pathname, { scroll: false });
  const funnel = new Map(summary?.campaigns.map(c => [c.id, c]));

  return (
    <Workspace
      title={tx('outreach.campaigns.title')}
      description={tx('outreach.campaigns.description')}
      tools={
        <Button onClick={() => setCreating(true)}>
          <Plus /> {tx('outreach.campaigns.new')}
        </Button>
      }
      scope={<span>{tx('outreach.campaigns.scope')}</span>}
    >
      {isPending ? (
        <Skeleton className="h-48" />
      ) : error ? (
        <ErrorNote error={error} />
      ) : !campaigns?.length ? (
        <EmptyState
          title={tx('outreach.campaigns.none')}
          action={<Button onClick={() => setCreating(true)}>{tx('outreach.campaigns.new')}</Button>}
        >
          {tx('outreach.campaigns.noneHelp')}
        </EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <table className="tabular w-full min-w-[44rem] text-sm">
            <caption className="sr-only">{tx('outreach.campaigns.caption')}</caption>
            <thead className="text-left text-muted-foreground">
              <tr className="border-b">
                <th scope="col" className="px-4 py-2.5 font-medium">
                  {tx('outreach.campaigns.colCampaign')}
                </th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">
                  {tx('outreach.campaigns.colReview')}
                </th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">
                  {tx('outreach.campaigns.colQueued')}
                </th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">
                  {tx('outreach.campaigns.colSent')}
                </th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">
                  {tx('outreach.campaigns.colReplied')}
                </th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">
                  {tx('outreach.campaigns.colBounced')}
                </th>
              </tr>
            </thead>
            <tbody>
              {campaigns.map(c => {
                const f = funnel.get(c.id);
                const sent = f?.sent ?? 0;
                return (
                  <tr key={c.id} className="border-b last:border-0 hover:bg-muted/50">
                    <th scope="row" className="px-4 py-3 text-left font-medium">
                      <Link href={`/campaigns/${c.id}`} className="hover:underline">
                        {c.name}
                      </Link>
                      {c.status === 'paused' ? (
                        <span className="ml-2 font-normal text-muted-foreground">
                          {tx('outreach.campaigns.paused')}
                        </span>
                      ) : null}
                    </th>
                    <td className="px-4 py-3 text-right">
                      {c.threads.draft ? (
                        <Link href={`/review?campaign=${c.id}`} className="font-medium text-primary hover:underline">
                          {num(c.threads.draft)}
                        </Link>
                      ) : (
                        <span className="text-muted-foreground">0</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">{num(c.threads.queued ?? 0)}</td>
                    <td className="px-4 py-3 text-right">{num(sent)}</td>
                    <td className="px-4 py-3 text-right">
                      <Rate part={f?.replied ?? 0} whole={sent} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Rate part={f?.bounced ?? 0} whole={sent} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{tx('outreach.campaigns.new')}</DialogTitle>
            <DialogDescription>{tx('outreach.campaigns.newHelp')}</DialogDescription>
          </DialogHeader>
          <CampaignForm
            onSaved={c => {
              toast.success(tx('outreach.campaigns.created', { name: c.name }));
              router.push(`/campaigns/${c.id}`);
            }}
          />
        </DialogContent>
      </Dialog>
    </Workspace>
  );
}
