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

/** "25%" with its denominator beside it; a dash when nothing has been sent. */
export function Rate({ part, whole }: { part: number; whole: number }) {
  if (!whole) return <span className="text-muted-foreground">–</span>;
  return (
    <span>
      {Math.round((part / whole) * 100)}%<span className="text-muted-foreground"> of {num(whole)}</span>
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
      title="Campaigns"
      description="A campaign picks the templates, the follow-ups and whether your resume is attached."
      tools={
        <Button onClick={() => setCreating(true)}>
          <Plus /> New campaign
        </Button>
      }
      scope={<span>Counts are first emails; follow-ups are part of their thread.</span>}
    >
      {isPending ? (
        <Skeleton className="h-48" />
      ) : error ? (
        <ErrorNote error={error} />
      ) : !campaigns?.length ? (
        <EmptyState title="No campaigns yet" action={<Button onClick={() => setCreating(true)}>New campaign</Button>}>
          Start with one campaign for the roles you want most. You can draft emails into it from the Jobs page.
        </EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <table className="tabular w-full min-w-[44rem] text-sm">
            <caption className="sr-only">Campaigns and their results</caption>
            <thead className="text-left text-muted-foreground">
              <tr className="border-b">
                <th scope="col" className="px-4 py-2.5 font-medium">
                  Campaign
                </th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">
                  To review
                </th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">
                  Queued
                </th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">
                  Sent
                </th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">
                  Replied
                </th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">
                  Bounced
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
                        <span className="ml-2 font-normal text-muted-foreground">paused</span>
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
            <DialogTitle>New campaign</DialogTitle>
            <DialogDescription>
              You can change all of this later. Drafts already written keep their text.
            </DialogDescription>
          </DialogHeader>
          <CampaignForm
            onSaved={c => {
              toast.success(`Created ${c.name}`);
              router.push(`/campaigns/${c.id}`);
            }}
          />
        </DialogContent>
      </Dialog>
    </Workspace>
  );
}
