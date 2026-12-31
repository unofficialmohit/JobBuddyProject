import { memo, useCallback, useMemo, useRef, useState } from 'react';
import { StyleSheet, View, type FlatList } from 'react-native';
import { useScrollToTop } from '@react-navigation/native';
import { Inbox } from '@mobile/components/ui/icons';
import { toast } from '@mobile/lib/toast';
import { groupThreads, type EmailView, type Thread } from '@jobbuddy/shared';
import { errorMessage } from '@mobile/api/client';
import {
  askFirst,
  Button,
  EmptyState,
  Header,
  List,
  ListNote,
  ListSkeleton,
  LoadError,
  Row,
  Screen,
  Select,
  Text,
} from '@mobile/components/ui';
import { useApprove, useCampaigns, useEmails } from '@mobile/features/outreach/api';
import { count } from '@mobile/features/outreach/review/helpers';
import { SetupHint } from '@mobile/features/outreach/review/SetupHint';
import { tx } from '@mobile/i18n';
import { day } from '@mobile/lib/format';
import type { TabScreen } from '@mobile/navigation/types';
import { spacing } from '@mobile/theme';
import { usePullRefresh } from '@mobile/hooks/usePullRefresh';
import { goToTab } from '@mobile/navigation/actions';

/** Memoised, and given the email itself: threads are grouped anew after each load, an email that did not change stays. */
const DraftRow = memo(function DraftRow({
  first,
  followUps,
  onOpen,
}: {
  first: EmailView;
  followUps: number;
  onOpen: (id: string) => void;
}) {
  const approve = useApprove();
  const submit = () =>
    approve.mutate(
      { ids: [first.id] },
      {
        onSuccess: () => toast.success(followUps > 0 ? count(followUps, 'review.approvedWith') : tx('review.approved')),
        onError: e => toast.error(errorMessage(e)),
      },
    );
  return (
    <View style={styles.pad}>
      <Row onPress={() => onOpen(first.id)} accessibilityLabel={tx('review.rowLabel', { company: first.company })}>
        <View style={styles.rowHead}>
          <Text variant="bodyMedium" numberOfLines={1} style={styles.flex}>
            {first.company}
          </Text>
          <Text variant="caption" color="textDim">
            {day(first.createdAt)}
          </Text>
        </View>
        <Text variant="small" color="textDim" numberOfLines={1}>
          {first.contact?.name ?? first.to}
          {first.job ? ` · ${first.job.title}` : ''}
        </Text>
        <Text variant="small" numberOfLines={1} style={styles.subject}>
          {first.subject}
        </Text>
        <View style={styles.rowFoot}>
          <Text variant="caption" color="textDim" style={styles.flex}>
            {followUps > 0 ? count(followUps, 'review.withFollowUps') : ''}
          </Text>
          <Button
            label={approve.isPending ? tx('review.approving') : tx('review.approve')}
            size="sm"
            variant="outline"
            busy={approve.isPending}
            onPress={submit}
          />
        </View>
      </Row>
    </View>
  );
});

export function ReviewScreen({ navigation }: TabScreen<'Review'>) {
  const [campaignId, setCampaignId] = useState('');
  const { data: campaigns } = useCampaigns();
  const drafts = useEmails({ status: ['draft'], ...(campaignId ? { campaignId } : {}) });
  const pull = usePullRefresh(drafts.refetch);
  const approveAll = useApprove();
  const threads = useMemo(() => groupThreads(drafts.data?.pages.flatMap(p => p.emails) ?? []), [drafts.data]);

  const onOpen = useCallback((id: string) => navigation.navigate('EmailEdit', { id }), [navigation]);
  const listRef = useRef<FlatList<Thread>>(null);
  useScrollToTop(listRef);

  const options = [
    { value: '', label: tx('review.allCampaigns') },
    ...(campaigns ?? []).map(c => ({ value: c.id, label: c.name })),
  ];

  const confirmAll = () =>
    askFirst({
      title: count(threads.length, 'review.approveAllTitle'),
      body: tx('review.approveAllBody'),
      keep: tx('review.keepReviewing'),
      answers: [
        {
          label: tx('review.approveAllConfirm'),
          onPress: () =>
            approveAll.mutate(
              { campaignId },
              {
                onSuccess: r => toast.success(count(r.approved, 'review.emailsApproved')),
                onError: e => toast.error(errorMessage(e)),
              },
            ),
        },
      ],
    });

  const header = (
    <View style={styles.header}>
      <View style={styles.shrink}>
        <Select compact label={tx('review.campaign')} value={campaignId} options={options} onChange={setCampaignId} />
      </View>
      {drafts.data ? (
        <Text variant="caption" color="textDim">
          {count(threads.length, 'review.waiting')}
        </Text>
      ) : null}
    </View>
  );

  return (
    <Screen
      preset="fixed"
      padded={false}
      header={<Header title={tx('review.title')} />}
      footer={
        campaignId && threads.length ? (
          <Button
            label={tx('review.approveAll', { n: threads.length })}
            variant="outline"
            block
            busy={approveAll.isPending}
            onPress={confirmAll}
          />
        ) : undefined
      }
    >
      <List
        ref={listRef}
        rows="fade" // an approved draft makes room for the next one
        data={drafts.isPending || drafts.error ? [] : threads}
        keyExtractor={t => t.id}
        renderItem={({ item }) => <DraftRow first={item.first} followUps={item.steps.length - 1} onOpen={onOpen} />}
        ListHeaderComponent={header}
        ListEmptyComponent={
          drafts.isPending ? (
            <View style={styles.pad}>
              <ListSkeleton />
            </View>
          ) : drafts.error ? (
            <View style={styles.pad}>
              <LoadError error={drafts.error} onRetry={() => void drafts.refetch()} />
            </View>
          ) : (
            <View style={styles.pad}>
              <EmptyState
                icon={Inbox}
                title={tx('review.emptyTitle')}
                body={tx('review.emptyBody')}
                action={<Button label={tx('review.emptyAction')} onPress={() => goToTab(navigation, 'Jobs')} />}
              />
            </View>
          )
        }
        ListFooterComponent={
          <View style={[styles.pad, styles.gap]}>
            <SetupHint error={approveAll.error} />
            {threads.length ? <ListNote>{tx('review.subtitle')}</ListNote> : null}
            {drafts.isFetchingNextPage ? (
              <Text variant="small" color="textDim">
                {tx('review.loadMore')}
              </Text>
            ) : null}
          </View>
        }
        onEndReached={() => {
          if (drafts.hasNextPage && !drafts.isFetchingNextPage) void drafts.fetchNextPage();
        }}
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
  shrink: { flexShrink: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.xs,
  },
  pad: { paddingHorizontal: spacing.md },
  gap: { gap: spacing.sm },
  rowHead: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
  rowFoot: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.xs },
  subject: { marginTop: 2 },
});
