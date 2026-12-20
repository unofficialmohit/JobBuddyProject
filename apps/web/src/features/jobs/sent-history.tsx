'use client';

import { useState } from 'react';
import type { EmailView } from '@jobbuddy/shared';
import { ErrorNote } from '@web/components/common/empty-state';
import { StatusText } from '@web/components/common/status';
import { Block } from '@web/components/common/workspace';
import { Skeleton } from '@web/components/ui/skeleton';
import { useJobEmails } from '@web/features/outreach/api';
import { SendNow } from '@web/features/outreach/send-now';
import { stepName } from '@web/features/outreach/threads';
import { dayTime } from '@web/lib/format';
import { tx } from '@web/i18n';

function whenLine(e: EmailView): string {
  if (e.sentAt) return tx('direct.history.sent', { when: dayTime(e.sentAt) });
  if (e.status === 'queued' && e.scheduledAt) return tx('direct.history.scheduled', { when: dayTime(e.scheduledAt) });
  return tx('direct.history.created', { when: dayTime(e.createdAt) });
}

function Row({ email }: { email: EmailView }) {
  const [open, setOpen] = useState(false);
  const who = email.contact?.name
    ? `${email.contact.name}${email.contact.role ? `, ${email.contact.role}` : ''}`
    : (email.contact?.role ?? '');
  return (
    <li className="flex flex-col gap-2 px-4 py-3 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="min-w-0 font-medium break-all">
          {email.to}
          {who ? <span className="font-normal text-muted-foreground"> · {who}</span> : null}
        </p>
        <StatusText status={email.status} />
      </div>
      <p className="text-muted-foreground">
        {email.campaign ?? tx('direct.history.direct')}
        {email.step > 0 ? ` · ${stepName(email.step)}` : ''} · {whenLine(email)}
        {email.attachmentName ? ` · ${tx('direct.history.attachment', { name: email.attachmentName })}` : ''}
      </p>
      <p>{email.subject}</p>
      {email.error ? <p className="text-destructive">{email.error}</p> : null}
      {open ? <p className="rounded-lg border bg-card p-3 leading-relaxed whitespace-pre-line">{email.body}</p> : null}
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(v => !v)}
        className="self-start text-sm font-medium underline"
      >
        {open ? tx('direct.history.hide') : tx('direct.history.show')}
      </button>
      {email.status === 'queued' ? <SendNow id={email.id} scheduledAt={email.scheduledAt} /> : null}
    </li>
  );
}

/** Every email sent (or waiting to be) about one job: campaign and direct, with follow-ups. */
export function SentHistory({ jobId }: { jobId: string }) {
  const { data: emails, isPending, error } = useJobEmails(jobId);
  return (
    <Block title={tx('direct.history.title')}>
      {isPending ? (
        <Skeleton className="h-16 w-full" />
      ) : emails?.length ? (
        <ul className="divide-y rounded-lg border bg-card">
          {emails.map(e => (
            <Row key={e.id} email={e} />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">{tx('direct.history.empty')}</p>
      )}
      <ErrorNote error={error} />
    </Block>
  );
}
