'use client';

import { Search } from 'lucide-react';
import type { Confidence, ContactSource } from '@jobbuddy/shared';
import { ErrorNote } from '@web/components/common/empty-state';
import { Block } from '@web/components/common/workspace';
import { Button } from '@web/components/ui/button';
import { useDiscoverContacts, useJobContacts } from '@web/features/jobs/api';

export const SOURCE_LABEL: Record<ContactSource, string> = {
  job_post: 'Job posting',
  website: 'Company website',
  hunter: 'Hunter',
  tomba: 'Tomba',
  snov: 'Snov.io',
  apollo: 'Apollo',
  getprospect: 'GetProspect',
  pattern: 'Guessed',
  manual: 'Added by you',
  csv: 'Imported',
};

export const CONFIDENCE_LABEL: Record<Confidence, string> = {
  high: 'Hiring contact',
  medium: 'Likely inbox',
  low: 'Unverified guess',
};

const STEP_STATUS = {
  found: 'found',
  none: 'nothing',
  skipped: 'skipped',
  cached: 'checked recently',
  error: 'failed',
};

/** The company's hiring contacts, best first, with a button to look for more. */
export function JobContacts({ jobId, onDraftTo }: { jobId: string; onDraftTo: (contactId: string) => void }) {
  const { data: contacts, isPending } = useJobContacts(jobId);
  const discover = useDiscoverContacts();
  const steps = discover.data?.steps.filter(s => s.status !== 'skipped') ?? [];

  return (
    <Block
      title="Who to email"
      action={
        <Button variant="outline" size="sm" onClick={() => discover.mutate({ jobId })} disabled={discover.isPending}>
          <Search /> {discover.isPending ? 'Looking…' : contacts?.length ? 'Look again' : 'Find contacts'}
        </Button>
      }
    >
      {isPending ? null : contacts?.length ? (
        <ul className="divide-y rounded-lg border bg-card">
          {contacts.map(c => (
            <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">
                  {c.name ?? c.email}
                  {c.role ? <span className="font-normal text-muted-foreground"> · {c.role}</span> : null}
                </p>
                <p className="truncate text-sm text-muted-foreground">
                  {c.name ? `${c.email} · ` : ''}
                  {CONFIDENCE_LABEL[c.confidence]}
                  {c.verified ? ', verified' : ''} · {SOURCE_LABEL[c.source]}
                </p>
              </div>
              <Button variant="ghost" size="sm" onClick={() => onDraftTo(c.id)}>
                Draft to {c.name?.split(' ')[0] ?? 'this address'}
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">
          No contacts yet. Finding them checks the posting and the company website first, then any email finders you
          added keys for.
        </p>
      )}
      {steps.length ? (
        <p className="text-sm text-muted-foreground">
          Last search:{' '}
          {steps
            .map(s => `${SOURCE_LABEL[s.step]} ${STEP_STATUS[s.status]}${s.found ? ` (${s.found})` : ''}`)
            .join(' · ')}
        </p>
      ) : null}
      <ErrorNote error={discover.error} />
    </Block>
  );
}
