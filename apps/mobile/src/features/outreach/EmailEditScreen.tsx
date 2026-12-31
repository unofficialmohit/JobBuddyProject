import { useCallback, useMemo, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { toast } from '@mobile/lib/toast';
import { groupThreads } from '@jobbuddy/shared';
import { Button, EmptyState, ErrorNote, ListSkeleton, Screen, Segmented, Text } from '@mobile/components/ui';
import { useSettings } from '@mobile/features/account/api';
import { useApprove, useCancelEmail, useEmail, useEmails } from '@mobile/features/outreach/api';
import { BackBar } from '@mobile/features/jobs/BackBar';
import { DraftEditor } from '@mobile/features/outreach/review/DraftEditor';
import { count } from '@mobile/features/outreach/review/helpers';
import { SetupHint } from '@mobile/features/outreach/review/SetupHint';
import { stepName } from '@mobile/features/outreach/threads';
import { tx } from '@mobile/i18n';
import type { AppScreen } from '@mobile/navigation/types';
import { spacing } from '@mobile/theme';
import { leave } from '@mobile/navigation/actions';

export function EmailEditScreen({ navigation, route }: AppScreen<'EmailEdit'>) {
  const { id } = route.params;
  const detail = useEmail(id);
  const drafts = useEmails({ status: ['draft'] });
  const settings = useSettings();
  const approve = useApprove();
  const cancel = useCancelEmail();
  const [stepId, setStepId] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const onDirty = useCallback((d: boolean) => setDirty(d), []);

  const email = detail.data;
  const thread = useMemo(
    () => groupThreads(drafts.data?.pages.flatMap(p => p.emails) ?? []).find(t => t.id === email?.threadId),
    [drafts.data, email?.threadId],
  );
  const steps = thread?.steps ?? [];
  const current = steps.find(s => s.id === (stepId ?? id)) ?? steps[0];
  const first = thread?.first ?? email;
  const busy = approve.isPending || cancel.isPending;

  const done = () => leave(navigation);
  const send = () => {
    if (!first) return;
    approve.mutate(
      { ids: [first.id] },
      {
        onSuccess: () => {
          toast.success(steps.length > 1 ? count(steps.length - 1, 'review.approvedWith') : tx('review.approved'));
          done();
        },
      },
    );
  };
  const drop = () =>
    Alert.alert(tx('review.dontSendTitle'), tx('review.dontSendBody'), [
      { text: tx('review.keepReviewing'), style: 'cancel' },
      {
        text: tx('review.dontSend'),
        style: 'destructive',
        onPress: () => first && cancel.mutate(first.id, { onSuccess: done }),
      },
    ]);

  const isDraft = email?.status === 'draft';
  const who = first?.contact?.name ? `${first.contact.name} <${first.to}>` : (first?.to ?? '');

  return (
    <Screen
      preset="form"
      edges={['top', 'bottom']}
      header={<BackBar title={email?.company ?? ''} onBack={() => leave(navigation)} />}
      footer={
        isDraft && first ? (
          <View style={styles.footer}>
            {dirty ? (
              <Text variant="caption" color="textDim" style={styles.hint}>
                {tx('emailEdit.saveFirst')}
              </Text>
            ) : null}
            <View style={styles.footRow}>
              <Button label={tx('review.dontSend')} variant="ghost" disabled={busy} onPress={drop} />
              <Button
                label={approve.isPending ? tx('review.approving') : tx('review.approveAndSend')}
                busy={approve.isPending}
                disabled={dirty || busy}
                onPress={send}
              />
            </View>
          </View>
        ) : undefined
      }
    >
      {detail.isPending ? (
        <ListSkeleton rows={4} />
      ) : !email ? (
        <EmptyState
          title={tx('emailEdit.loadError')}
          body={detail.error instanceof Error ? detail.error.message : undefined}
          action={<Button label={tx('common.retry')} variant="outline" onPress={() => void detail.refetch()} />}
        />
      ) : !isDraft ? (
        <EmptyState
          title={tx('emailEdit.notDraftTitle')}
          body={tx('emailEdit.notDraftBody')}
          action={
            <Button
              label={tx('emailEdit.openThread')}
              variant="outline"
              onPress={() => navigation.replace('Conversation', { emailId: email.threadId })}
            />
          }
        />
      ) : (
        <View style={styles.col}>
          <Text variant="small" color="textDim">
            {[
              first?.contact?.role
                ? tx('emailEdit.toRole', { who, role: first.contact.role })
                : tx('emailEdit.to', { who }),
              email.job ? email.job.title : null,
              email.campaign,
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
          {steps.length > 1 ? (
            <Segmented
              options={steps.map(s => s.id)}
              labels={Object.fromEntries(steps.map(s => [s.id, stepName(s.step)]))}
              value={current?.id ?? id}
              onChange={setStepId}
            />
          ) : null}
          <DraftEditor
            key={`${(current ?? email).id}:${(current ?? email).subject}:${(current ?? email).body}`}
            email={current ?? email}
            canRewrite={!!settings.data?.ai.enabled}
            onDirty={onDirty}
          />
          <SetupHint error={approve.error ?? cancel.error} />
          <ErrorNote error={drafts.error} />
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  col: { gap: spacing.md },
  footer: { flex: 1, gap: spacing.xxs, alignItems: 'flex-end' },
  footRow: { flexDirection: 'row', gap: spacing.xs },
  hint: { textAlign: 'right' },
});
