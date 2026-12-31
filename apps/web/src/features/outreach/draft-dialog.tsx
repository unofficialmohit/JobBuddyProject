'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { DraftResult } from '@jobbuddy/shared';
import { ErrorNote } from '@web/components/common/empty-state';
import { Field } from '@web/components/common/field';
import { NativeSelect } from '@web/components/common/native-select';
import { Button } from '@web/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@web/components/ui/dialog';
import { useCampaigns, useDraft } from '@web/features/outreach/api';
import { plural } from '@web/lib/format';
import { tx } from '@web/i18n';

type Job = { id: string; title: string; company: string };

/**
 * Draft one email thread per job in a chosen campaign. Nothing is sent: drafts wait in Review.
 * Shows what was drafted and, for each job that was skipped, why.
 */
export function DraftDialog({
  jobs,
  contactId,
  open,
  onOpenChange,
  onDrafted,
}: {
  jobs: Job[];
  /** draft to this contact instead of the best one found for the company (single job only) */
  contactId?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDrafted?: (result: DraftResult) => void;
}) {
  const { data: campaigns, isPending } = useCampaigns();
  const draft = useDraft();
  const active = campaigns?.filter(c => c.status === 'active') ?? [];
  const [campaignId, setCampaignId] = useState('');
  const chosen = campaignId || active[0]?.id || '';
  const result = draft.data;
  const titleOf = (id: string) => {
    const j = jobs.find(x => x.id === id);
    return j ? tx('outreach.draft.jobAt', { title: j.title, company: j.company }) : tx('outreach.draft.aJob');
  };

  const submit = () =>
    draft.mutate(
      {
        campaignId: chosen,
        request: { items: jobs.map(j => ({ jobId: j.id, ...(contactId && jobs.length === 1 ? { contactId } : {}) })) },
      },
      { onSuccess: r => onDrafted?.(r) },
    );

  const close = (next: boolean) => {
    if (!next) draft.reset();
    onOpenChange(next);
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {result ? tx('outreach.draft.ready') : tx('outreach.draft.title', { count: plural(jobs.length, 'job') })}
          </DialogTitle>
          <DialogDescription>{result ? tx('outreach.draft.nothingSent') : tx('outreach.draft.help')}</DialogDescription>
        </DialogHeader>

        {result ? (
          <div className="flex flex-col gap-3 text-sm">
            <p>
              {tx('outreach.draft.written', { count: plural(result.created.length, 'draft') })}
              {result.aiFallbacks
                ? `; ${tx('outreach.draft.fallbacks', { count: plural(result.aiFallbacks, 'opener') })}`
                : ''}
            </p>
            {result.warnings.length ? (
              <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2">
                <p className="font-medium">{tx('direct.warnings.title')}</p>
                <ul className="mt-1 flex flex-col gap-1">
                  {result.warnings.map((w, i) => (
                    <li key={i}>
                      <span className="font-medium">{titleOf(w.jobId)}</span>: {w.reason}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {result.skipped.length ? (
              <div>
                <p className="font-medium">{tx('outreach.draft.skipped')}</p>
                <ul className="mt-1 flex flex-col gap-1 text-muted-foreground">
                  {result.skipped.map(s => (
                    <li key={s.jobId}>
                      <span className="text-foreground">{titleOf(s.jobId)}</span>: {s.reason}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        ) : isPending ? null : active.length ? (
          <Field label={tx('outreach.campaignLabel')} htmlFor="draft-campaign">
            <NativeSelect id="draft-campaign" value={chosen} onChange={e => setCampaignId(e.target.value)}>
              {active.map(c => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </NativeSelect>
          </Field>
        ) : (
          <p className="text-sm">
            {tx('outreach.draft.needCampaign')}{' '}
            <Link href="/campaigns?new=1" className="font-medium underline">
              {tx('outreach.draft.createCampaign')}
            </Link>
          </p>
        )}

        <DialogFooter>
          <ErrorNote error={draft.error} />
          {result ? (
            <>
              <Button variant="outline" onClick={() => close(false)}>
                {tx('common.close')}
              </Button>
              {result.created.length ? (
                <Button asChild>
                  <Link href="/review">{tx('outreach.draft.reviewDrafts')}</Link>
                </Button>
              ) : null}
            </>
          ) : (
            <>
              <Button variant="ghost" onClick={() => close(false)}>
                {tx('common.cancel')}
              </Button>
              <Button onClick={submit} disabled={!chosen || draft.isPending}>
                {draft.isPending ? tx('outreach.draft.writingDrafts') : tx('outreach.draft.write')}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
