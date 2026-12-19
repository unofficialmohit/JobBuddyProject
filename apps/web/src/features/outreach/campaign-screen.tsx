'use client';

import Link from 'next/link';
import { toast } from 'sonner';
import { ErrorNote } from '@web/components/common/empty-state';
import { Block, Workspace } from '@web/components/common/workspace';
import { Button } from '@web/components/ui/button';
import { Skeleton } from '@web/components/ui/skeleton';
import { useCampaigns, useSaveCampaign, useSummary } from '@web/features/outreach/api';
import { CampaignForm } from '@web/features/outreach/campaign-form';
import { Rate } from '@web/features/outreach/campaigns-screen';
import { num } from '@web/lib/format';

export function CampaignScreen({ id }: { id: string }) {
  const { data: campaigns, isPending } = useCampaigns();
  const { data: summary } = useSummary();
  const save = useSaveCampaign();
  const campaign = campaigns?.find(c => c.id === id);
  const f = summary?.campaigns.find(c => c.id === id);

  if (isPending) return <Skeleton className="m-8 h-96" />;
  if (!campaign) {
    return (
      <Workspace title="Campaign not found">
        <Link href="/campaigns" className="underline">
          All campaigns
        </Link>
      </Workspace>
    );
  }

  const paused = campaign.status === 'paused';
  const facts: [string, React.ReactNode][] = [
    ['To review', num(campaign.threads.draft ?? 0)],
    ['Queued', num(campaign.threads.queued ?? 0)],
    ['First emails sent', num(f?.sent ?? 0)],
    ['Replied', <Rate key="r" part={f?.replied ?? 0} whole={f?.sent ?? 0} />],
    ['Bounced', <Rate key="b" part={f?.bounced ?? 0} whole={f?.sent ?? 0} />],
  ];

  return (
    <Workspace
      title={campaign.name}
      description={paused ? 'Paused: nothing from this campaign is sent until you resume it.' : undefined}
      tools={
        <>
          <Button variant="outline" asChild>
            <Link href={`/review?campaign=${id}`}>Review drafts</Link>
          </Button>
          <Button
            variant={paused ? 'default' : 'outline'}
            disabled={save.isPending}
            onClick={() =>
              save.mutate(
                { id, input: { status: paused ? 'active' : 'paused' } },
                { onSuccess: () => toast.success(paused ? 'Campaign resumed' : 'Campaign paused') },
              )
            }
          >
            {paused ? 'Resume' : 'Pause'}
          </Button>
        </>
      }
    >
      <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Block title="Settings" className="max-w-2xl">
          <CampaignForm key={campaign.id} campaign={campaign} onSaved={() => toast.success('Campaign saved')} />
        </Block>
        <Block title="Results">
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
