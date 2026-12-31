'use client';

import { Search, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { type Confidence, type ContactSource, type ContactView, splitCompanyInboxes } from '@jobbuddy/shared';
import { ErrorNote, LoadError } from '@web/components/common/empty-state';
import { FoldSection } from '@web/components/common/fold';
import { Button } from '@web/components/ui/button';
import { Skeleton } from '@web/components/ui/skeleton';
import { AddJobContact } from '@web/features/jobs/add-job-contact';
import { useDiscoverContacts, useJobContacts, useLookupProgress } from '@web/features/jobs/api';
import { num } from '@web/lib/format';
import { tx } from '@web/i18n';

const FINDER_NAME = {
  hunter: 'Hunter',
  tomba: 'Tomba',
  snov: 'Snov.io',
  apollo: 'Apollo',
  getprospect: 'GetProspect',
  skrap: 'Skrap',
  leadmagic: 'LeadMagic',
  prospeo: 'Prospeo',
  ai: 'AI',
} as const;

export const contactSourceLabel = (source: ContactSource) =>
  source in FINDER_NAME ? FINDER_NAME[source as keyof typeof FINDER_NAME] : tx(`jobs.contacts.source.${source}`);

export const confidenceLabel = (confidence: Confidence) => tx(`jobs.contacts.confidence.${confidence}`);

/** Names the step and its outcome; a failed step also says why, e.g. "HTTP 429 from acme.com". */
const stepLine = (s: {
  step: ContactSource;
  status: 'found' | 'none' | 'skipped' | 'cached' | 'error';
  found: number;
  note?: string;
}) =>
  `${contactSourceLabel(s.step)} ${stepStatus(s.status)}${s.found ? ` (${s.found})` : ''}${s.status === 'error' && s.note ? `: ${s.note}` : ''}`;

const stepStatus = (status: 'found' | 'none' | 'skipped' | 'cached' | 'error') =>
  tx(`jobs.contacts.stepStatus.${status}`);

/** Shared mailboxes (hr@, careers@ … sales@, support@) the mail server confirmed or the company published. */
function CompanyInboxes({ inboxes }: { inboxes: ContactView[] }) {
  return (
    <div className="flex flex-col gap-1.5">
      <h4 className="text-sm font-medium">{tx('jobs.contacts.companyInboxes')}</h4>
      <ul className="divide-y rounded-lg border bg-card">
        {inboxes.map(c => (
          <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5">
            <p className="min-w-0 flex-1 truncate text-sm font-medium">{c.email}</p>
            <p className="text-sm text-muted-foreground">
              {c.verified ? tx('jobs.contacts.verifiedInbox') : tx('jobs.contacts.seenOnSite')}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The company's hiring contacts, best first, with a button to look for more. */
export function JobContacts({ jobId, company }: { jobId: string; company: string }) {
  const [adding, setAdding] = useState(false);
  const query = useJobContacts(jobId);
  const { data: contacts, isPending, error } = query;
  const discover = useDiscoverContacts();
  const { step: checking, watch } = useLookupProgress(jobId);
  const { others, inboxes } = splitCompanyInboxes(contacts ?? []);
  const steps = discover.data?.steps.filter(s => s.status !== 'skipped') ?? [];

  return (
    <FoldSection
      title={tx('jobs.contacts.title')}
      summary={discover.isPending ? tx('jobs.contacts.looking') : contacts ? num(contacts.length) : null}
    >
      {isPending ? (
        <Skeleton className="h-14 w-full" />
      ) : error ? (
        <LoadError query={query} />
      ) : contacts?.length ? (
        <>
          {others.length ? (
            <ul className="divide-y rounded-lg border bg-card">
              {others.map(c => (
                <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      {c.name ?? c.email}
                      {c.role ? <span className="font-normal text-muted-foreground"> · {c.role}</span> : null}
                    </p>
                    <p className="truncate text-sm text-muted-foreground">
                      {c.name ? `${c.email} · ` : ''}
                      {confidenceLabel(c.confidence)}
                      {c.verified ? `, ${tx('jobs.contacts.verified')}` : ''} · {contactSourceLabel(c.source)}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          ) : null}
          {inboxes.length ? <CompanyInboxes inboxes={inboxes} /> : null}
        </>
      ) : (
        <p className="text-sm text-muted-foreground">{tx('jobs.contacts.none')}</p>
      )}
      {discover.isPending && checking ? (
        <p className="text-sm text-primary" aria-live="polite">
          {tx('jobs.contacts.checking', { source: contactSourceLabel(checking) })}
        </p>
      ) : null}
      {steps.length ? (
        <p className="text-sm text-muted-foreground">
          {tx('jobs.contacts.lastSearch')} {steps.map(stepLine).join(' · ')}
        </p>
      ) : null}
      <ErrorNote error={discover.error} />
      {adding ? <AddJobContact company={company} onDone={() => setAdding(false)} /> : null}
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            watch();
            discover.mutate({ jobId });
          }}
          disabled={discover.isPending}
        >
          <Search />
          {discover.isPending
            ? tx('jobs.contacts.looking')
            : contacts?.length
              ? tx('jobs.contacts.lookAgain')
              : tx('jobs.contacts.find')}
        </Button>
        {adding ? null : (
          <Button variant="ghost" size="sm" onClick={() => setAdding(true)}>
            <UserPlus /> {tx('jobs.contacts.addManual')}
          </Button>
        )}
      </div>
    </FoldSection>
  );
}
