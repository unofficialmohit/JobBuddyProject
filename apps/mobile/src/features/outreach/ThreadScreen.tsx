import { useEffect, useMemo } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { toast } from 'sonner-native';
import type { EmailEventType } from '@jobbuddy/shared';
import {
  Button,
  EmptyState,
  ErrorNote,
  Header,
  ListSkeleton,
  Screen,
  Skeleton,
  StatusText,
  Text,
  ThreadLine,
} from '@mobile/components/ui';
import { useCancelEmail, useEmail, useEmails } from '@mobile/features/outreach/api';
import { BackBar } from '@mobile/features/outreach/review/BackBar';
import { SENT_STATUSES } from '@mobile/features/outreach/review/sent';
import { groupThreads, stepName } from '@mobile/features/outreach/threads';
import { SendNowBox } from '@mobile/features/jobs/JobEmails';
import { tx } from '@mobile/i18n';
import { dayTime } from '@mobile/lib/format';
import type { AppScreen } from '@mobile/navigation/types';
import { radius, spacing, useTheme } from '@mobile/theme';
import { usePullRefresh } from '@mobile/hooks/usePullRefresh';

function eventNote(detail: Record<string, unknown>): string {
  return [detail.error, detail.reason, detail.subject].filter((v): v is string => typeof v === 'string').join(' · ');
}

function StepDetail({ id }: { id: string }) {
  const { colors } = useTheme();
  const { data: email, isPending, error } = useEmail(id);
  if (isPending) return <Skeleton height={160} />;
  if (!email) return <ErrorNote error={error} />;
  return (
    <View style={styles.step}>
      <View style={styles.stepHead}>
        <Text variant="subheading">{stepName(email.step)}</Text>
        <StatusText status={email.status} />
      </View>
      <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.card }]}>
        <Text variant="bodyMedium" selectable>
          {email.subject}
        </Text>
        <Text selectable style={styles.gapTop}>
          {email.body}
        </Text>
      </View>
      {email.error ? (
        <Text variant="small" color="danger">
          {email.error}
        </Text>
      ) : null}
      {email.events.map((ev, i) => (
        <View key={i} style={styles.event}>
          <Text variant="caption" color="textDim" style={styles.eventTime}>
            {dayTime(ev.at)}
          </Text>
          <Text variant="small" style={styles.flex}>
            {tx(`thread.event.${ev.type satisfies EmailEventType}`)}
            {eventNote(ev.detail) ? <Text variant="small" color="textDim">{` · ${eventNote(ev.detail)}`}</Text> : null}
          </Text>
        </View>
      ))}
    </View>
  );
}

export function ThreadScreen({ route }: AppScreen<'Thread'>) {
  const { threadId } = route.params;
  const emails = useEmails({ status: SENT_STATUSES });
  const pull = usePullRefresh(emails.refetch);
  const cancel = useCancelEmail();
  const thread = useMemo(
    () => groupThreads(emails.data?.pages.flatMap(p => p.emails) ?? []).find(t => t.id === threadId),
    [emails.data, threadId],
  );
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = emails;
  useEffect(() => {
    if (!thread && hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [thread, hasNextPage, isFetchingNextPage, fetchNextPage]);

  const waiting = thread?.steps.filter(s => s.status === 'queued') ?? [];
  const target = waiting[0];
  const wholeThread = !!thread && waiting.length === thread.steps.length;
  const confirm = () => {
    if (!target) return;
    Alert.alert(tx(target.step === 0 ? 'thread.cancelTitle' : 'thread.stopTitle'), tx('thread.cancelBody'), [
      { text: tx('thread.keep'), style: 'cancel' },
      {
        text: tx(target.step === 0 ? 'thread.cancelEmail' : 'thread.stopFollowUps'),
        style: 'destructive',
        onPress: () => cancel.mutate(target.id, { onSuccess: () => toast.success(tx('thread.cancelled')) }),
      },
    ]);
  };

  return (
    <Screen
      edges={['top', 'bottom']}
      refreshing={pull.isRefreshing}
      onRefresh={pull.onRefresh}
      footer={
        target ? (
          <View style={styles.footer}>
            <Text variant="caption" color="textDim" style={styles.hint}>
              {wholeThread ? tx('thread.notSentYet') : tx('thread.followUpsWaiting')}
            </Text>
            {/* the next email is approved and has a time: it can go now instead */}
            {target.scheduledAt ? <SendNowBox email={target} /> : null}
            <Button
              label={
                cancel.isPending
                  ? tx('thread.cancelling')
                  : target.step === 0
                    ? tx('thread.cancelEmail')
                    : tx('thread.stopFollowUps')
              }
              variant="danger"
              busy={cancel.isPending}
              onPress={confirm}
            />
          </View>
        ) : undefined
      }
    >
      <BackBar />
      {emails.isPending ? (
        <ListSkeleton rows={4} />
      ) : emails.error ? (
        <View style={styles.step}>
          <ErrorNote error={emails.error} />
          <Button label={tx('common.retry')} variant="outline" onPress={() => void emails.refetch()} />
        </View>
      ) : !thread ? (
        hasNextPage ? (
          <ListSkeleton rows={4} />
        ) : (
          <EmptyState title={tx('thread.notFoundTitle')} body={tx('thread.notFoundBody')} />
        )
      ) : (
        <View style={styles.col}>
          <Header
            title={thread.first.company}
            subtitle={[
              tx('thread.toLine', { who: thread.first.contact?.name ?? thread.first.to }),
              thread.first.job?.title,
              thread.first.campaign ?? tx('jobTools.direct'),
            ]
              .filter(Boolean)
              .join(' · ')}
          />
          <ThreadLine steps={thread.steps} />
          {thread.steps.map(s => (
            <StepDetail key={s.id} id={s.id} />
          ))}
          <ErrorNote error={cancel.error} />
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  col: { gap: spacing.lg },
  step: { gap: spacing.sm },
  stepHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.lg, padding: spacing.md },
  gapTop: { marginTop: spacing.sm },
  event: { flexDirection: 'row', gap: spacing.sm },
  eventTime: { width: 110 },
  footer: { flex: 1, gap: spacing.xs, alignItems: 'stretch' },
  hint: { textAlign: 'center' },
});
