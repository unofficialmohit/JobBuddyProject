'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import type { MailMessage } from '@jobbuddy/shared';
import { Field } from '@web/components/common/field';
import { NativeSelect } from '@web/components/common/native-select';
import { Button } from '@web/components/ui/button';
import { Textarea } from '@web/components/ui/textarea';
import { useReply } from '@web/features/outreach/api';
import { SetupHint } from '@web/features/outreach/setup-hint';
import { useJobResumeList } from '@web/features/resumes/api';
import { tx } from '@web/i18n';

/** Answers being written, by the mail they answer: folding the mail or closing the panel must not lose them. */
const drafts = new Map<string, { body: string; resumeId: string }>();
export const hasDraft = (messageId: string) => drafts.has(messageId);

/** Writes an answer to one received mail; it goes out at once, in the same thread. */
export function ReplyForm({
  message,
  jobId,
  onClose,
}: {
  message: MailMessage;
  jobId: string | null;
  onClose: () => void;
}) {
  const reply = useReply(message.emailId);
  const { options } = useJobResumeList(jobId);
  const [draft, setDraft] = useState(() => drafts.get(message.id) ?? { body: '', resumeId: '' });
  const update = (patch: Partial<typeof draft>) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    if (next.body.trim()) drafts.set(message.id, next);
    else drafts.delete(message.id);
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    reply.mutate(
      { body: draft.body, messageId: message.id, resumeId: draft.resumeId || null },
      {
        onSuccess: sent => {
          drafts.delete(message.id);
          toast.success(tx('conversation.sent', { to: sent.address }));
          onClose();
        },
      },
    );
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 border-t pt-4">
      <Field
        label={tx('conversation.replyTo', { who: message.name ?? message.address })}
        htmlFor={`reply-${message.id}`}
        hint={tx('conversation.replyHint')}
      >
        <Textarea
          id={`reply-${message.id}`}
          autoFocus={!draft.body} // not for a saved answer: the page would jump to it
          rows={6}
          maxLength={10_000}
          value={draft.body}
          onChange={e => update({ body: e.target.value })}
        />
      </Field>
      <Field label={tx('conversation.attach')} htmlFor={`reply-resume-${message.id}`}>
        <NativeSelect
          id={`reply-resume-${message.id}`}
          className="max-w-xs"
          value={draft.resumeId}
          onChange={e => update({ resumeId: e.target.value })}
        >
          <option value="">{tx('direct.compose.noAttachment')}</option>
          {options.map(o => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <SetupHint error={reply.error} />
      <div className="flex gap-2">
        <Button type="submit" disabled={reply.isPending || !draft.body.trim()}>
          {reply.isPending ? tx('direct.compose.sending') : tx('conversation.send')}
        </Button>
        <Button type="button" variant="ghost" onClick={onClose} disabled={reply.isPending}>
          {tx('common.close')}
        </Button>
      </div>
    </form>
  );
}
