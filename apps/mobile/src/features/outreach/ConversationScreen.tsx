import { StyleSheet, View } from 'react-native';
import { Briefcase } from '@mobile/components/ui/icons';
import { Button, EmptyState, ErrorNote, ListSkeleton, Screen, Text } from '@mobile/components/ui';
import { ApiError } from '@mobile/api/client';
import { BackBar } from '@mobile/features/jobs/BackBar';
import { useConversation } from '@mobile/features/outreach/api';
import { ConversationThreads } from '@mobile/features/outreach/Conversation';
import { usePullRefresh } from '@mobile/hooks/usePullRefresh';
import { tx } from '@mobile/i18n';
import { leave, openOrBack } from '@mobile/navigation/actions';
import type { AppScreen } from '@mobile/navigation/types';
import { spacing } from '@mobile/theme';

/** Everything sent and received about one job. */
export function ConversationScreen({ route, navigation }: AppScreen<'Conversation'>) {
  const { data, error, refetch } = useConversation(route.params);
  const pull = usePullRefresh(refetch);
  const job = data?.job;
  const gone = error instanceof ApiError && error.status === 404;

  return (
    <Screen
      edges={['top', 'bottom']}
      refreshing={pull.isRefreshing}
      onRefresh={pull.onRefresh}
      header={
        <BackBar
          title={data?.company ?? ''}
          onBack={() => leave(navigation)}
          right={
            job ? (
              <Button
                icon={Briefcase}
                label={tx('conversation.openJob')}
                variant="ghost"
                size="sm"
                onPress={() => openOrBack(navigation, 'JobDetail', { id: job.id })}
              />
            ) : undefined
          }
        />
      }
    >
      {data ? (
        <View>
          {job ? (
            <Text variant="heading" accessibilityRole="header" style={styles.title}>
              {job.title}
            </Text>
          ) : null}
          {data.threads.length ? (
            <ConversationThreads conversation={data} />
          ) : (
            <EmptyState title={tx('jobTools.historyEmpty')} />
          )}
        </View>
      ) : gone ? (
        <EmptyState title={tx('thread.notFoundTitle')} body={tx('thread.notFoundBody')} />
      ) : error ? (
        <View style={styles.gap}>
          <ErrorNote error={error} />
          <Button label={tx('common.retry')} variant="outline" onPress={() => void refetch()} />
        </View>
      ) : (
        <ListSkeleton rows={4} />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  gap: { gap: spacing.sm },
  title: { paddingTop: spacing.xs, paddingBottom: spacing.sm },
});
