import type { EmailStatus } from '@jobbuddy/shared';
import { cn } from 'cn';
import { EMAIL_STATUS_LABEL, EMAIL_STATUS_TONE } from '@web/components/common/status';
import { Tooltip, TooltipContent, TooltipTrigger } from '@web/components/ui/tooltip';
import { dayTime } from '@web/lib/format';

export type ThreadStep = { step: number; status: EmailStatus; sentAt: string | null; scheduledAt: string | null };

const stepName = (step: number) => (step === 0 ? 'First email' : `Follow-up ${step}`);

function when(s: ThreadStep): string {
  if (s.sentAt) return `sent ${dayTime(s.sentAt)}`;
  if (s.scheduledAt && (s.status === 'queued' || s.status === 'sending')) return `due ${dayTime(s.scheduledAt)}`;
  return '';
}

/**
 * One email thread drawn as a line of stops: the first email, then each follow-up.
 * A filled stop has gone out (or ended); a ring is still to come. The line stops where the thread stopped.
 */
export function ThreadLine({ steps, className }: { steps: ThreadStep[]; className?: string }) {
  const ordered = [...steps].sort((a, b) => a.step - b.step);
  const summary = ordered
    .map(s => `${stepName(s.step)}: ${EMAIL_STATUS_LABEL[s.status].toLowerCase()} ${when(s)}`.trim())
    .join('; ');

  return (
    <ol className={cn('flex items-center', className)} aria-label={summary}>
      {ordered.map((s, i) => {
        const pending = s.status === 'draft' || s.status === 'queued' || s.status === 'sending';
        const ended = s.status === 'cancelled';
        const next = ordered[i + 1];
        const lineDone = next && !(next.status === 'draft' || next.status === 'queued' || next.status === 'cancelled');
        return (
          <li key={s.step} className="flex items-center" aria-hidden>
            <Tooltip>
              <TooltipTrigger asChild>
                <span
                  className={cn(
                    'block size-3 rounded-full border-2',
                    pending || ended ? 'bg-background' : EMAIL_STATUS_TONE[s.status].dot,
                    pending
                      ? 'border-state-queued'
                      : ended
                        ? 'border-state-cancelled border-dashed'
                        : 'border-transparent',
                  )}
                />
              </TooltipTrigger>
              <TooltipContent>
                {stepName(s.step)} · {EMAIL_STATUS_LABEL[s.status]}
                {when(s) ? ` · ${when(s)}` : ''}
              </TooltipContent>
            </Tooltip>
            {next ? <span className={cn('h-0.5 w-5', lineDone ? 'bg-state-sent/60' : 'bg-border')} /> : null}
          </li>
        );
      })}
    </ol>
  );
}
