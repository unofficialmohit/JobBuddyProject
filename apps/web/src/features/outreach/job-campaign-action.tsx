'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Button } from '@web/components/ui/button';
import { AddToCampaignDialog } from '@web/features/outreach/add-to-campaign-dialog';
import { useJobCampaigns } from '@web/features/outreach/api';
import { tx } from '@web/i18n';

/** The job page's campaign button: the campaigns the job is already in, and a way to add it to another. */
export function JobCampaignAction({ jobId, company }: { jobId: string; company: string }) {
  const [open, setOpen] = useState(false);
  const { data: campaigns, isPending } = useJobCampaigns(jobId);
  const joined = campaigns ?? [];

  return (
    <>
      <Button onClick={() => setOpen(true)} disabled={isPending}>
        {joined.length ? tx('direct.campaigns.addAnother') : tx('outreach.addToCampaign.button')}
      </Button>
      {joined.length ? (
        <ul className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
          {joined.map(c => (
            <li key={c.emailId}>
              <Link href={`/campaigns/${c.campaignId}`} className="font-medium text-foreground underline">
                {c.campaignName}
              </Link>{' '}
              · {c.toEmail}
            </li>
          ))}
        </ul>
      ) : null}
      <AddToCampaignDialog jobId={jobId} company={company} open={open} onOpenChange={setOpen} />
    </>
  );
}
