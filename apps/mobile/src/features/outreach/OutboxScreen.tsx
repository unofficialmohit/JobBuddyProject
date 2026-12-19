import { useMemo, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { nextSendingTime, type EmailStatus, type SendingRules } from '@jobbuddy/shared';
import {
  Button,
  EmptyState,
  ErrorNote,
  Header,
  ListSkeleton,
  Row,
  Screen,
  StatusText,
  Text,
  ThreadLine,
} from '@mobile/components/ui';
import { useSettings } from '@mobile/features/account/api';
import { useEmails } from '@mobile/features/outreach/api';
import { count } from '@mobile/features/outreach/review/helpers';
import { SENT_STATUSES } from '@mobile/features/outreach/review/sent';
import { ViewChips } from '@mobile/features/outreach/review/ViewChips';
import { groupThreads, nextDue, threadStatus, type Thread } from '@mobile/features/outreach/threads';
import { tx } from '@mobile/i18n';
import { dayTime, num } from '@mobile/lib/format';
import type { TabScreen } from '@mobile/navigation/types';
import { spacing } from '@mobile/theme';
import { usePullRefresh } from '@mobile/hooks/usePullRefresh';
import { goToTab } from '@mobile/navigation/actions';

const VIEWS: { key: string; match: (s: EmailStatus) => boolean }[] = [
  { key: 'all', match: () => true },
  { key: 'waiting', match: s => s === 'queued' || s === 'sending' },
  { key: 'sent', match: s => s === 'sent' },
  { key: 'replied', match: s => s === 'replied' },
  { key: 'problems', match: s => s === 'bounced' || s === 'failed' },
  { key: 'cancelled', match: s => s === 'cancelled' },
];

/** When the next email goes out: its due time moved into the sending window (the cap and gaps can add more). */
function when(t: Thread, rules: SendingRules | undefined, now: number): string {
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

export function OutboxScreen({ navigation }: TabScreen<'Outbox'>) {
  const [viewKey, setViewKey] = useState('all');
  const emails = useEmails({ status: SENT_STATUSES });
  const pull = usePullRefresh(emails.refetch);
  const rules = useSettings().data?.sending;
  const [now] = useState(() => Date.now());
  const all = useMemo(() => groupThreads(emails.data?.pages.flatMap(p => p.emails) ?? []), [emails.data]);
  const view = VIEWS.find(v => v.key === viewKey) ?? VIEWS[0]!;
  const chips = VIEWS.map(v => ({
    key: v.key,
    label: tx(`outboxScreen.view.${v.key}`),
    count: all.filter(t => v.match(threadStatus(t))).length,
  }));
  const shown = all.filter(t => view.match(threadStatus(t)));
  const viewLabel = tx(`outboxScreen.view.${view.key}`);

  const header = (
    <View style={styles.header}>
      <Header title={tx('outboxScreen.title')} subtitle={tx('outboxScreen.subtitle')} />
      <ViewChips chips={chips} value={view.key} onChange={setViewKey} />
      {emails.data ? (
        <Text variant="small" color="textDim">
          {count(shown.length, 'outboxScreen.thread')}
          {view.key !== 'all'
            ? ` · ${tx('outboxScreen.ofTotal', { shown: num(shown.length), total: num(all.length) })}`
            : ''}
          {emails.hasNextPage ? ` · ${tx('outboxScreen.olderNotLoaded')}` : ''}
        </Text>
      ) : null}
    </View>
  );

  return (
    <Screen preset="fixed" padded={false}>
      <FlatList
        data={emails.isPending || emails.error ? [] : shown}
        keyExtractor={t => t.id}
        renderItem={({ item: t }) => (
          <View style={styles.item}>
            <Row
              onPress={() => navigation.navigate('Thread', { threadId: t.id })}
              accessibilityLabel={tx('outboxScreen.rowLabel', {
                name: t.first.contact?.name ?? t.first.to,
                company: t.first.company,
              })}
            >
              <View style={styles.head}>
                <Text variant="subheading" numberOfLines={1} style={styles.flex}>
                  {t.first.company}
                </Text>
                <StatusText status={threadStatus(t)} />
              </View>
              <Text variant="small" color="textDim" numberOfLines={1}>
                {t.first.contact?.name ?? t.first.to}
                {t.first.job ? ` · ${t.first.job.title}` : ''}
              </Text>
              <View style={styles.foot}>
                <ThreadLine steps={t.steps} />
                <Text variant="caption" color="textDim" numberOfLines={1} style={styles.when}>
                  {when(t, rules, now)}
                </Text>
              </View>
            </Row>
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
                body={tx('outboxScreen.noneInViewBody', { label: viewLabel })}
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
