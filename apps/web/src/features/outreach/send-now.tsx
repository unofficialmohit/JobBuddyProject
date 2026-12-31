'use client';

import { toast } from 'sonner';
import { SetupHint } from '@web/features/outreach/setup-hint';
import { Button } from '@web/components/ui/button';
import { askFirst } from '@web/components/ui/confirm-modal';
import { useSendNow } from '@web/features/outreach/api';
import { dayTime } from '@web/lib/format';
import { tx } from '@web/i18n';

/**
 * For an approved email still waiting for its slot: send it now, with a note saying when it would go anyway.
 * A follow-up gets its time once the email before it is sent; until then there is only the note.
 */
export function SendNow({ id, scheduledAt }: { id: string; scheduledAt: string | null }) {
  const send = useSendNow();
  if (!scheduledAt) return <p className="text-sm text-muted-foreground">{tx('direct.sendNow.waits')}</p>;
  const ask = () =>
    askFirst({
      title: tx('ask.sendNow.title'),
      body: tx('ask.sendNow.body'),
      answers: [
        {
          label: tx('direct.sendNow.button'),
          onPress: () => send.mutate(id, { onSuccess: () => toast.success(tx('direct.sendNow.sent')) }),
        },
      ],
    });
  return (
    <div className="flex flex-col gap-1.5">
      <Button variant="outline" size="sm" className="self-start" disabled={send.isPending} onClick={ask}>
        {send.isPending ? tx('direct.sendNow.sending') : tx('direct.sendNow.button')}
      </Button>
      <p className="text-sm text-muted-foreground">{tx('direct.sendNow.note', { when: dayTime(scheduledAt) })}</p>
      <SetupHint error={send.error} />
    </div>
  );
}
