import { StyleSheet, View } from 'react-native';
import { toast } from '@mobile/lib/toast';
import type { BlockedCompany } from '@jobbuddy/shared';
import { Button, EmptyState, ErrorNote, List, ListSkeleton, Row, RowGap, Screen, Text } from '@mobile/components/ui';
import { useBlockCompany, useBlockedCompanies } from '@mobile/features/jobs/api';
import { BackBar } from '@mobile/features/settings/parts/BackBar';
import { usePullRefresh } from '@mobile/hooks/usePullRefresh';
import { tx } from '@mobile/i18n';
import { day } from '@mobile/lib/format';
import type { AppScreen } from '@mobile/navigation/types';
import { spacing } from '@mobile/theme';

function CompanyRow({ company }: { company: BlockedCompany }) {
  const unblock = useBlockCompany();
  const { id, name } = company;
  return (
    <Row>
      <View style={styles.item}>
        <View style={styles.flex}>
          <Text variant="bodyMedium" numberOfLines={2}>
            {name}
          </Text>
          <Text variant="caption" color="textDim">
            {tx('companies.since', { when: day(company.blockedAt) })}
          </Text>
        </View>
        <Button
          variant="outline"
          size="sm"
          label={tx('companies.unblock')}
          accessibilityHint={tx('companies.unblockLabel', { company: name })}
          busy={unblock.isPending}
          onPress={() =>
            unblock.mutate(
              { id, block: false },
              { onSuccess: () => toast.success(tx('companies.unblocked', { company: name })) },
            )
          }
        />
      </View>
      <ErrorNote error={unblock.error} />
    </Row>
  );
}

/** Companies whose jobs are left out of the lists. A company is blocked from one of its jobs. */
export function BlockedCompaniesScreen({ navigation }: AppScreen<'BlockedCompanies'>) {
  const { data, isPending, error, refetch } = useBlockedCompanies();
  const pull = usePullRefresh(refetch);
  return (
    <Screen
      preset="fixed"
      edges={['top', 'bottom']}
      padded={false}
      header={<BackBar title={tx('companies.title')} onBack={navigation.goBack} />}
    >
      <List
        rows="fade"
        data={data ?? []}
        keyExtractor={c => c.id}
        contentContainerStyle={styles.content}
        refreshing={pull.isRefreshing}
        onRefresh={pull.onRefresh}
        ListHeaderComponent={
          <Text variant="small" color="textDim" style={styles.intro}>
            {tx('companies.intro')}
          </Text>
        }
        ListEmptyComponent={
          isPending ? (
            <ListSkeleton />
          ) : error ? (
            <View style={styles.gap}>
              <ErrorNote error={error} />
              <Button variant="outline" label={tx('common.retry')} onPress={() => void refetch()} />
            </View>
          ) : (
            <EmptyState title={tx('companies.none')} body={tx('companies.noneHelp')} />
          )
        }
        ItemSeparatorComponent={RowGap}
        renderItem={({ item }) => <CompanyRow company={item} />}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.md, paddingBottom: spacing.xxl },
  intro: { marginBottom: spacing.md },
  item: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  flex: { flex: 1 },
  gap: { gap: spacing.sm },
});
