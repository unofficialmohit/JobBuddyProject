import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { toast } from '@mobile/lib/toast';
import type { MailMessage } from '@jobbuddy/shared';
import { Button, Select, TextField } from '@mobile/components/ui';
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

  const submit = () =>
    reply.mutate(
      { body: draft.body, messageId: message.id, resumeId: draft.resume === NO_RESUME ? null : draft.resume },
      {
        onSuccess: sent => {
          drafts.delete(message.id);
          toast.success(tx('conversation.sent', { to: sent.address }));
          onClose();
        },
      },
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
      <SetupHint error={reply.error} />
      <View style={styles.actions}>
        <Button
          label={reply.isPending ? tx('jobTools.sending') : tx('conversation.send')}
          onPress={submit}
          busy={reply.isPending}
          disabled={!draft.body.trim()}
        />
        <Button label={tx('common.close')} variant="ghost" onPress={onClose} disabled={reply.isPending} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.md, marginTop: spacing.xs },
  message: { minHeight: 120 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
});
