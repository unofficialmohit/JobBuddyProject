import { RefreshControl, StyleSheet, View } from 'react-native';
import { Plus } from '@mobile/components/ui/icons';
import { Button, EmptyState, ErrorNote, List, ListSkeleton, Row, RowGap, Screen, Text } from '@mobile/components/ui';
import { rate } from '@mobile/features/campaigns/rate';
import { useCampaigns, useSummary } from '@mobile/features/outreach/api';
import { BackBar } from '@mobile/features/settings/parts/BackBar';
import { tx } from '@mobile/i18n';
import { num } from '@mobile/lib/format';
import type { AppScreen } from '@mobile/navigation/types';
import { spacing, useTheme } from '@mobile/theme';
import { usePullRefresh } from '@mobile/hooks/usePullRefresh';

export function CampaignsScreen({ navigation }: AppScreen<'Campaigns'>) {
  const { colors } = useTheme();
  const { data: campaigns, isPending, error, refetch } = useCampaigns();
  const pull = usePullRefresh(refetch);
  const { data: summary } = useSummary();
  const funnel = new Map(summary?.campaigns.map(c => [c.id, c]));
  const create = () => navigation.navigate('Campaign', {});

  return (
    <Screen
      preset="fixed"
      edges={['top', 'bottom']}
      padded={false}
      header={<BackBar title={tx('campaigns.title')} onBack={navigation.goBack} />}
    >
      <List
        data={campaigns ?? []}
        keyExtractor={c => c.id}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={pull.isRefreshing}
            onRefresh={pull.onRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
        ListHeaderComponent={
          <View style={styles.head}>
            <Text variant="small" color="textDim">
              {tx('campaigns.subtitle')}
            </Text>
            <Button icon={Plus} label={tx('campaigns.newCampaign')} onPress={create} block />
            <Text variant="caption" color="textDim">
              {tx('campaigns.scope')}
            </Text>
          </View>
        }
        ListEmptyComponent={
          isPending ? (
            <ListSkeleton />
          ) : error ? (
            <View style={styles.head}>
              <ErrorNote error={error} />
              <Button variant="outline" label={tx('common.retry')} onPress={() => void refetch()} />
            </View>
          ) : (
            <EmptyState
              title={tx('campaigns.emptyTitle')}
              body={tx('campaigns.emptyBody')}
              action={<Button label={tx('campaigns.newCampaign')} onPress={create} />}
            />
          )
        }
        ItemSeparatorComponent={RowGap}
        renderItem={({ item: c }) => {
          const f = funnel.get(c.id);
          const sent = f?.sent ?? 0;
          return (
            <Row
              onPress={() => navigation.navigate('Campaign', { id: c.id })}
              accessibilityLabel={tx('campaigns.open', { name: c.name })}
            >
              <View style={styles.cell}>
                <View style={styles.title}>
                  <Text variant="bodyMedium" numberOfLines={1} style={styles.flex}>
                    {c.name}
                  </Text>
                  {c.status === 'paused' ? (
                    <Text variant="caption" color="textDim">
                      {tx('campaigns.paused')}
                    </Text>
                  ) : null}
                </View>
                <Text variant="small" color="textDim" numberOfLines={1}>
                  {tx('campaigns.summary', {
                    review: num(c.threads.draft ?? 0),
                    queued: num(c.threads.queued ?? 0),
                    sent: num(sent),
                  })}
                </Text>
                <Text variant="caption" color="textDim" numberOfLines={1}>
                  {tx('campaigns.replied')} {rate(f?.replied ?? 0, sent)} · {tx('campaigns.bounced')}{' '}
                  {rate(f?.bounced ?? 0, sent)}
                </Text>
              </View>
            </Row>
          );
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.md, paddingBottom: spacing.xxl },
  head: { gap: spacing.sm, marginBottom: spacing.md },
  cell: { gap: 2 },
  title: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  flex: { flex: 1 },
});
