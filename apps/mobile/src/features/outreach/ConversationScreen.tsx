import { StyleSheet, View } from 'react-native';
import { History } from '@mobile/components/ui/icons';
import { BackBar, Button, EmptyState, ListSkeleton, LoadError, Screen, Text } from '@mobile/components/ui';
import { ApiError } from '@mobile/api/client';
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
          small
          title={data?.company ?? ''}
          onBack={() => leave(navigation)}
          right={
            job ? (
              <Button
                label={tx('conversation.openJob')}
                variant="ghost"
                size="sm"
                edge="right"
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
            <Text variant="barTitle" accessibilityRole="header" style={styles.title}>
              {job.title}
            </Text>
          ) : null}
          {data.threads.length ? (
            <ConversationThreads conversation={data} />
          ) : (
            <EmptyState icon={History} title={tx('jobTools.historyEmpty')} />
          )}
        </View>
      ) : gone ? (
        <EmptyState title={tx('thread.notFoundTitle')} body={tx('thread.notFoundBody')} />
      ) : error ? (
        <LoadError error={error} onRetry={() => void refetch()} />
      ) : (
        <ListSkeleton rows={4} />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { paddingTop: spacing.xs, paddingBottom: spacing.sm },
});
