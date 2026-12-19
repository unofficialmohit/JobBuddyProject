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
    return j ? `${j.title} at ${j.company}` : 'A job';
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
          <DialogTitle>{result ? 'Drafts ready' : `Draft emails for ${plural(jobs.length, 'job')}`}</DialogTitle>
          <DialogDescription>
            {result
              ? 'Nothing has been sent. Read and approve them in Review.'
              : 'Each job gets a first email and its follow-ups, written from the campaign’s templates.'}
          </DialogDescription>
        </DialogHeader>

        {result ? (
          <div className="flex flex-col gap-3 text-sm">
            <p>
              {plural(result.created.length, 'draft')} written
              {result.aiFallbacks
                ? `; ${plural(result.aiFallbacks, 'opener')} used the template because the AI failed`
                : ''}
              .
            </p>
            {result.skipped.length ? (
              <div>
                <p className="font-medium">Skipped</p>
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
          <Field label="Campaign" htmlFor="draft-campaign">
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
            You need a campaign first. It picks the templates and whether the resume is attached.{' '}
            <Link href="/campaigns?new=1" className="font-medium underline">
              Create a campaign
            </Link>
          </p>
        )}

        <ErrorNote error={draft.error} />

        <DialogFooter>
          {result ? (
            <>
              <Button variant="outline" onClick={() => close(false)}>
                Close
              </Button>
              {result.created.length ? (
                <Button asChild>
                  <Link href="/review">Review drafts</Link>
                </Button>
              ) : null}
            </>
          ) : (
            <>
              <Button variant="ghost" onClick={() => close(false)}>
                Cancel
              </Button>
              <Button onClick={submit} disabled={!chosen || draft.isPending}>
                {draft.isPending ? 'Writing drafts…' : 'Write drafts'}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
