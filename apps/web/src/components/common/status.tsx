import type { EmailStatus, MatchBucket } from '@jobbuddy/shared';
import { cn } from 'cn';

export const EMAIL_STATUS_LABEL: Record<EmailStatus, string> = {
  draft: 'Draft',
  queued: 'Queued',
  sending: 'Sending',
  sent: 'Sent',
  replied: 'Replied',
  bounced: 'Bounced',
  failed: 'Failed',
  cancelled: 'Cancelled',
};

/** Background and text colour classes per status; the colour carries the meaning, the label says it. */
export const EMAIL_STATUS_TONE: Record<EmailStatus, { dot: string; text: string }> = {
  draft: { dot: 'bg-state-draft', text: 'text-muted-foreground' },
  queued: { dot: 'bg-state-queued', text: 'text-foreground' },
  sending: { dot: 'bg-state-queued', text: 'text-foreground' },
  sent: { dot: 'bg-state-sent', text: 'text-foreground' },
  replied: { dot: 'bg-state-replied', text: 'text-state-replied font-medium' },
  bounced: { dot: 'bg-state-bounced', text: 'text-state-bounced font-medium' },
  failed: { dot: 'bg-state-bounced', text: 'text-state-bounced font-medium' },
  cancelled: { dot: 'bg-state-cancelled', text: 'text-muted-foreground' },
};

export function StatusText({ status, className }: { status: EmailStatus; className?: string }) {
  const tone = EMAIL_STATUS_TONE[status];
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-sm whitespace-nowrap', tone.text, className)}>
      <span aria-hidden className={cn('size-2 rounded-full', tone.dot)} />
      {EMAIL_STATUS_LABEL[status]}
    </span>
  );
}

export const BUCKET_LABEL: Record<MatchBucket, string> = {
  qualified: 'Qualified',
  review: 'Review',
  rejected: 'Rejected',
};

const BUCKET_TEXT: Record<MatchBucket, string> = {
  qualified: 'text-fit-qualified',
  review: 'text-fit-review',
  rejected: 'text-fit-rejected',
};

/** The 0–100 match score in its bucket's colour, with the bucket named for screen readers and on wide rows. */
export function FitScore({
  score,
  bucket,
  showLabel = false,
  className,
}: {
  score: number;
  bucket: MatchBucket;
  showLabel?: boolean;
  className?: string;
}) {
  return (
    <span className={cn('tabular inline-flex items-baseline gap-1.5 font-semibold', BUCKET_TEXT[bucket], className)}>
      {score}
      <span className={showLabel ? 'text-xs font-medium' : 'sr-only'}>{BUCKET_LABEL[bucket]}</span>
    </span>
  );
}
