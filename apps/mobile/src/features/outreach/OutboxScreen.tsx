import { memo, useCallback, useMemo, useRef, useState } from 'react';
import { StyleSheet, View, type FlatList } from 'react-native';
import { useScrollToTop } from '@react-navigation/native';
import {
  OUTBOX_VIEWS,
  groupThreads,
  nextDue,
  nextSendingTime,
  outboxRows,
  repliedAt,
  threadStatus,
  type OutboxRow,
  type OutboxView,
  type SendingRules,
  type Thread,
} from '@jobbuddy/shared';
import {
  Button,
  EmptyState,
  ErrorNote,
  Header,
  List,
  ListSkeleton,
  Row,
  Screen,
  StatusText,
  Text,
  ThreadLine,
} from '@mobile/components/ui';
import { useSettings } from '@mobile/features/account/api';
import { useEmails } from '@mobile/features/outreach/api';
import { ViewChips } from '@mobile/features/outreach/review/ViewChips';
import { tx } from '@mobile/i18n';
import { dayTime, num, plural } from '@mobile/lib/format';
import type { TabScreen } from '@mobile/navigation/types';
import { spacing } from '@mobile/theme';
import { usePullRefresh } from '@mobile/hooks/usePullRefresh';
import { goToTab } from '@mobile/navigation/actions';

const VIEWS = Object.keys(OUTBOX_VIEWS) as OutboxView[];
const viewLabel = (view: OutboxView) => tx(`outboxScreen.view.${view}`);

/**
 * When the last answer came, or when the next email goes out: its due time moved into the sending window (the cap
 * and gaps can add more).
 */
function when(t: Thread, rules: SendingRules | undefined, now: number): string {
  const replied = repliedAt(t);
  if (replied) return tx('conversation.repliedAt', { when: dayTime(replied) });
  const due = nextDue(t);
  if (due?.scheduledAt) {
    const from = new Date(Math.max(new Date(due.scheduledAt).getTime(), now));
    const at = rules ? nextSendingTime(rules, from) : from;
    const base = due.step === 0 ? 'outboxScreen.sends' : 'outboxScreen.followUp';
    if (!at) return tx(`${base}Days`);
    return at.getTime() <= now ? tx(`${base}Now`) : tx(base, { when: dayTime(at.toISOString()) });
  }
  const lastSent = [...t.steps].reverse().find(s => s.sentAt);
  return lastSent ? tx('outboxScreen.sentAt', { when: dayTime(lastSent.sentAt) }) : '';
}

/** One job: what it is, whose it is, who was emailed about it and where that stands. */
const JobRow = memo(function JobRow({
  row,
  timing,
  onOpen,
}: {
  row: OutboxRow;
  timing: string;
  onOpen: (row: OutboxRow) => void;
}) {
  const { lead } = row;
  const title = row.job?.title ?? row.company;
  const others = row.threads.length - 1;
  const who = `${lead.first.contact?.name ?? lead.first.to}${others ? ` +${num(others)}` : ''}`;
  return (
    <Row onPress={() => onOpen(row)}>
      <View style={styles.head}>
        <Text variant="subheading" numberOfLines={2} style={styles.flex}>
          {title}
        </Text>
        <StatusText status={threadStatus(lead)} />
      </View>
      <Text variant="small" color="textDim" numberOfLines={1}>
        {row.job ? `${row.company} · ${who}` : who}
      </Text>
      <View style={styles.foot}>
        <ThreadLine steps={lead.steps} />
        <Text variant="caption" color="textDim" numberOfLines={1} style={styles.when}>
          {timing}
        </Text>
      </View>
    </Row>
  );
});

export function OutboxScreen({ navigation }: TabScreen<'Outbox'>) {
  const [view, setView] = useState<OutboxView>('all');
  const emails = useEmails({ status: OUTBOX_VIEWS.all });
  const pull = usePullRefresh(emails.refetch);
  const rules = useSettings().data?.sending;
  const [now] = useState(() => Date.now());
  const rows = useMemo(() => {
    const threads = groupThreads(emails.data?.pages.flatMap(p => p.emails) ?? []);
    return Object.fromEntries(VIEWS.map(v => [v, outboxRows(threads, v)])) as Record<OutboxView, OutboxRow[]>;
  }, [emails.data]);
  const { all } = rows;
  const shown = rows[view];
  const chips = VIEWS.map(v => ({ key: v, label: viewLabel(v), count: rows[v].length }));

  const onOpen = useCallback(
    (row: OutboxRow) => navigation.navigate('Conversation', row.job ? { jobId: row.job.id } : { emailId: row.id }),
    [navigation],
  );
  const listRef = useRef<FlatList<OutboxRow>>(null);
  useScrollToTop(listRef);

  const header = (
    <View style={styles.header}>
      <Text variant="small" color="textDim">
        {tx('outboxScreen.subtitle')}
      </Text>
      <ViewChips chips={chips} value={view} onChange={setView} />
      {emails.data ? (
        <Text variant="small" color="textDim">
          {plural(shown.length, 'job')}
          {view !== 'all'
            ? ` · ${tx('outboxScreen.ofTotal', { shown: num(shown.length), total: num(all.length) })}`
            : ''}
          {emails.hasNextPage ? ` · ${tx('outboxScreen.olderNotLoaded')}` : ''}
        </Text>
      ) : null}
    </View>
  );

  return (
    <Screen preset="fixed" padded={false} header={<Header title={tx('outboxScreen.title')} />}>
      <List
        ref={listRef}
        data={emails.isPending || emails.error ? [] : shown}
        keyExtractor={row => row.id}
        renderItem={({ item: row }) => (
          <View style={styles.item}>
            <JobRow row={row} timing={when(row.lead, rules, now)} onOpen={onOpen} />
          </View>
        )}
        ListHeaderComponent={header}
        ListEmptyComponent={
          <View style={styles.pad}>
            {emails.isPending ? (
              <ListSkeleton />
            ) : emails.error ? (
              <View style={styles.gap}>
                <ErrorNote error={emails.error} />
                <Button label={tx('common.retry')} variant="outline" onPress={() => void emails.refetch()} />
              </View>
            ) : !all.length ? (
              <EmptyState
                title={tx('outboxScreen.emptyTitle')}
                body={tx('outboxScreen.emptyBody')}
                action={<Button label={tx('outboxScreen.emptyAction')} onPress={() => goToTab(navigation, 'Review')} />}
              />
            ) : (
              <EmptyState
                title={tx('outboxScreen.noneInView')}
                body={tx('outboxScreen.noneInViewBody', { label: viewLabel(view) })}
              />
            )}
          </View>
        }
        ListFooterComponent={
          emails.hasNextPage ? (
            <View style={styles.pad}>
              <Button
                label={emails.isFetchingNextPage ? tx('outboxScreen.loading') : tx('outboxScreen.loadOlder')}
                variant="outline"
                busy={emails.isFetchingNextPage}
                onPress={() => void emails.fetchNextPage()}
              />
            </View>
          ) : undefined
        }
        refreshing={pull.isRefreshing}
        onRefresh={pull.onRefresh}
        contentContainerStyle={styles.list}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  list: { paddingBottom: spacing.xxl },
  header: { paddingHorizontal: spacing.md, gap: spacing.xs, paddingBottom: spacing.sm },
  pad: { paddingHorizontal: spacing.md },
  gap: { gap: spacing.sm },
  item: { paddingHorizontal: spacing.md, paddingBottom: spacing.xs },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  foot: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  when: { flexShrink: 1 },
});
