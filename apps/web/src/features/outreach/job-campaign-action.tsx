'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Button } from '@web/components/ui/button';
import { AddToCampaignDialog } from '@web/features/outreach/add-to-campaign-dialog';
import { useJobCampaign } from '@web/features/outreach/api';
import { tx } from '@web/i18n';

/** The job page's campaign button: opens the add flow, or shows which campaign the job is already in. */
export function JobCampaignAction({ jobId, company }: { jobId: string; company: string }) {
  const [open, setOpen] = useState(false);
  const { data: campaign, isPending } = useJobCampaign(jobId);

  if (campaign) {
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Button disabled>{tx('outreach.addToCampaign.addedTo', { name: campaign.campaignName })}</Button>
        <Button variant="link" asChild className="px-0">
          <Link href={`/campaigns/${campaign.campaignId}`}>{tx('outreach.addToCampaign.viewCampaign')}</Link>
        </Button>
        <span className="text-sm text-muted-foreground">
          {tx('outreach.addToCampaign.recipient', { email: campaign.toEmail })}
        </span>
      </div>
    );
  }

  return (
    <>
      <Button onClick={() => setOpen(true)} disabled={isPending}>
        {tx('outreach.addToCampaign.button')}
      </Button>
      <AddToCampaignDialog jobId={jobId} company={company} open={open} onOpenChange={setOpen} />
    </>
  );
}
