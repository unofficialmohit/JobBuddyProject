import { StyleSheet, View } from 'react-native';
import { Building2 } from '@mobile/components/ui/icons';
import { toast } from '@mobile/lib/toast';
import type { BlockedCompany } from '@jobbuddy/shared';
import {
  BackBar,
  Button,
  EmptyState,
  ErrorNote,
  List,
  ListNote,
  ListSkeleton,
  LoadError,
  Row,
  Screen,
  Text,
} from '@mobile/components/ui';
import { useBlockCompany, useBlockedCompanies } from '@mobile/features/jobs/api';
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
          <Text numberOfLines={2}>{name}</Text>
          <Text variant="caption" color="textDim">
            {tx('companies.since', { when: day(company.blockedAt) })}
          </Text>
        </View>
        <Button
          variant="ghost"
          size="sm"
          edge="right"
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
        ListFooterComponent={data?.length ? <ListNote>{tx('companies.intro')}</ListNote> : undefined}
        ListEmptyComponent={
          isPending ? (
            <ListSkeleton />
          ) : error ? (
            <LoadError error={error} onRetry={() => void refetch()} />
          ) : (
            <EmptyState icon={Building2} title={tx('companies.none')} body={tx('companies.noneHelp')} />
          )
        }
        renderItem={({ item }) => <CompanyRow company={item} />}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.md, paddingBottom: spacing.xxl },
  item: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  flex: { flex: 1 },
});
