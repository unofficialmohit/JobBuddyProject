import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Sparkles } from '@mobile/components/ui/icons';
import { toast } from '@mobile/lib/toast';
import type { EmailView } from '@jobbuddy/shared';
import { Button, ErrorNote, Text, TextField } from '@mobile/components/ui';
import { useEditEmail, useRewriteEmail } from '@mobile/features/outreach/api';
import { tx } from '@mobile/i18n';
import { spacing } from '@mobile/theme';

/** One draft: edit the subject and message, save, or have the opener written again. */
export function DraftEditor({ email, canRewrite }: { email: EmailView; canRewrite: boolean }) {
  const edit = useEditEmail();
  const rewrite = useRewriteEmail();
  const [subject, setSubject] = useState(email.subject);
  const [body, setBody] = useState(email.body);
  const [saved, setSaved] = useState({ subject: email.subject, body: email.body });
  const dirty = subject !== saved.subject || body !== saved.body;
  const isFollowUp = email.step > 0;

  const save = () =>
    edit.mutate(
      {
        id: email.id,
        update: { ...(subject !== saved.subject ? { subject } : {}), ...(body !== saved.body ? { body } : {}) },
      },
      {
        onSuccess: e => {
          setSaved({ subject: e.subject, body: e.body });
          toast.success(tx('draft.saved'));
        },
      },
    );

  return (
    <View style={styles.wrap}>
      <TextField
        label={tx('draft.subject')}
        placeholder={tx('placeholders.subject')}
        value={subject}
        onChangeText={setSubject}
        editable={!isFollowUp}
        hint={isFollowUp ? tx('draft.followUpSubject') : undefined}
      />
      <TextField
        label={tx('draft.message')}
        placeholder={tx('placeholders.message')}
        value={body}
        onChangeText={setBody}
        multiline
        hint={tx('draft.optOut')}
      />
      <View style={styles.buttons}>
        <Button
          label={edit.isPending ? tx('draft.saving') : tx('draft.save')}
          variant="outline"
          size="sm"
          onPress={save}
          disabled={!dirty}
          busy={edit.isPending}
        />
        {dirty ? (
          <Button
            label={tx('draft.undo')}
            variant="ghost"
            size="sm"
            onPress={() => {
              setSubject(saved.subject);
              setBody(saved.body);
            }}
          />
        ) : (
          <Text variant="small" color="textDim" accessibilityRole="text">
            {edit.isSuccess ? tx('draft.saved') : tx('draft.unsaved')}
          </Text>
        )}
      </View>
      {canRewrite && !isFollowUp ? (
        <View style={styles.rewrite}>
          <Button
            label={rewrite.isPending ? tx('draft.rewriting') : tx('draft.rewrite')}
            icon={Sparkles}
            variant="ghost"
            size="sm"
            disabled={dirty}
            busy={rewrite.isPending}
            accessibilityHint={dirty ? tx('draft.rewriteBlocked') : undefined}
            onPress={() =>
              rewrite.mutate(email.id, {
                onSuccess: e => {
                  setSubject(e.subject);
                  setBody(e.body);
                  setSaved({ subject: e.subject, body: e.body });
                },
              })
            }
          />
        </View>
      ) : null}
      <ErrorNote error={edit.error ?? rewrite.error} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  buttons: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, flexWrap: 'wrap' },
  rewrite: { alignItems: 'flex-start' },
});
