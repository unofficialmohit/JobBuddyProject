import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { toast } from '@mobile/lib/toast';
import type { MailMessage } from '@jobbuddy/shared';
import { Button, FormFooter, Select, TextField } from '@mobile/components/ui';
import { useReply } from '@mobile/features/outreach/api';
import { SetupHint } from '@mobile/features/outreach/review/SetupHint';
import { useJobResumeList } from '@mobile/features/resumes/api';
import { tx } from '@mobile/i18n';
import { spacing, useTheme } from '@mobile/theme';

const NO_RESUME = 'none';

/** Answers being written, by the mail they answer: folding the mail or leaving the page must not lose them. */
const drafts = new Map<string, { body: string; resume: string }>();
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
  const { colors } = useTheme();
  const reply = useReply(message.emailId);
  const { options } = useJobResumeList(jobId);
  const [draft, setDraft] = useState(() => drafts.get(message.id) ?? { body: '', resume: NO_RESUME });
  const update = (patch: Partial<typeof draft>) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    if (next.body.trim()) drafts.set(message.id, next);
    else drafts.delete(message.id);
  };

  // told by the promise: the form may be folded away before the mail is out
  const submit = () =>
    reply
      .mutateAsync({
        body: draft.body,
        messageId: message.id,
        resumeId: draft.resume === NO_RESUME ? null : draft.resume,
      })
      .then(
        sent => {
          drafts.delete(message.id);
          toast.success(tx('conversation.sent', { to: sent.address }));
          onClose();
        },
        () => undefined, // shown above the button
      );

  return (
    <View style={[styles.form, { borderTopColor: colors.border }]}>
      <TextField
        label={tx('conversation.replyTo', { who: message.name ?? message.address })}
        hint={tx('conversation.replyHint')}
        value={draft.body}
        onChangeText={body => update({ body })}
        multiline
        autoFocus={!draft.body} // not for a saved answer: the keyboard would open with the page
        maxLength={10_000}
        style={styles.message}
      />
      <Select
        label={tx('conversation.attach')}
        value={draft.resume}
        onChange={resume => update({ resume })}
        options={[{ value: NO_RESUME, label: tx('jobTools.noAttachment') }, ...options]}
      />
      <FormFooter
        label={reply.isPending ? tx('jobTools.sending') : tx('conversation.send')}
        onSubmit={() => void submit()}
        busy={reply.isPending}
        disabled={!draft.body.trim()}
        note={reply.error ? <SetupHint error={reply.error} /> : null}
      >
        <Button label={tx('common.close')} variant="ghost" onPress={onClose} disabled={reply.isPending} />
      </FormFooter>
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.md, marginTop: spacing.xs },
  message: { minHeight: 120 },
});
