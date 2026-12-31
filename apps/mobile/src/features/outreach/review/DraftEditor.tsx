import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { toast } from '@mobile/lib/toast';
import type { EmailView } from '@jobbuddy/shared';
import { Button, ErrorNote, Footer, Text, TextField } from '@mobile/components/ui';
import { useEditEmail, useRewriteEmail } from '@mobile/features/outreach/api';
import { tx } from '@mobile/i18n';
import { spacing, TOUCH } from '@mobile/theme';

/** One draft: subject and message fields, undo (Save is in the footer once something changed), and (first emails only) an AI rewrite of the opener. */
export function DraftEditor({
  email,
  canRewrite,
  onDirty,
}: {
  email: EmailView;
  canRewrite: boolean;
  onDirty: (dirty: boolean) => void;
}) {
  const edit = useEditEmail();
  const rewrite = useRewriteEmail();
  const [subject, setSubject] = useState(email.subject);
  const [body, setBody] = useState(email.body);
  const dirty = subject !== email.subject || body !== email.body;
  const isFollowUp = email.step > 0;

  useEffect(() => {
    onDirty(dirty);
    return () => onDirty(false);
  }, [dirty, onDirty]);

  const save = () =>
    edit.mutate(
      {
        id: email.id,
        update: { ...(subject !== email.subject ? { subject } : {}), ...(body !== email.body ? { body } : {}) },
      },
      { onSuccess: () => toast.success(tx('emailEdit.saved')) },
    );

  return (
    <View style={styles.col}>
      <TextField
        label={tx('emailEdit.subject')}
        placeholder={tx('placeholders.subject')}
        value={subject}
        onChangeText={setSubject}
        editable={!isFollowUp}
        hint={isFollowUp ? tx('emailEdit.followUpSubject') : undefined}
      />
      <TextField
        label={tx('emailEdit.message')}
        placeholder={tx('placeholders.message')}
        value={body}
        onChangeText={setBody}
        multiline
        hint={tx('emailEdit.optOut')}
        style={styles.body}
      />
      <View style={styles.actions}>
        {dirty ? (
          <Button
            label={tx('emailEdit.undo')}
            variant="ghost"
            edge="left"
            onPress={() => {
              setSubject(email.subject);
              setBody(email.body);
            }}
          />
        ) : (
          <Text variant="small" color="textDim" accessibilityLiveRegion="polite">
            {edit.isSuccess ? tx('emailEdit.saved') : tx('emailEdit.noChanges')}
          </Text>
        )}
      </View>
      {canRewrite && !isFollowUp ? (
        <View style={styles.rewrite}>
          <Button
            label={rewrite.isPending ? tx('emailEdit.rewriting') : tx('emailEdit.rewrite')}
            variant="ghost"
            edge="left"
            busy={rewrite.isPending}
            disabled={dirty}
            accessibilityHint={dirty ? tx('emailEdit.rewriteBlocked') : undefined}
            onPress={() =>
              rewrite.mutate(email.id, {
                onSuccess: e => {
                  setSubject(e.subject);
                  setBody(e.body);
                  toast.success(tx('emailEdit.rewritten'));
                },
              })
            }
          />
          {dirty ? (
            <Text variant="caption" color="textDim">
              {tx('emailEdit.rewriteBlocked')}
            </Text>
          ) : null}
        </View>
      ) : null}
      <ErrorNote error={rewrite.error} />
      {dirty ? (
        <Footer>
          <View style={styles.saving}>
            <ErrorNote error={edit.error} />
            <View style={styles.saveRow}>
              <Text variant="caption" color="textDim" style={styles.hint}>
                {tx('emailEdit.saveFirst')}
              </Text>
              <Button
                label={edit.isPending ? tx('emailEdit.saving') : tx('emailEdit.save')}
                variant="outline"
                size="sm"
                onPress={save}
                busy={edit.isPending}
              />
            </View>
          </View>
        </Footer>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  col: { gap: spacing.md },
  body: { minHeight: 240 },
  actions: { minHeight: TOUCH, justifyContent: 'center' },
  saving: { flex: 1, gap: spacing.xs },
  saveRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  hint: { flex: 1 },
  rewrite: { alignItems: 'flex-start', gap: 2 },
});
