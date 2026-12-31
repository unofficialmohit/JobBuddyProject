import { useState } from 'react';
import { RefreshControl, StyleSheet, View } from 'react-native';
import { toast } from '@mobile/lib/toast';
import { suppressionInputSchema, type SuppressionReason } from '@jobbuddy/shared';
import {
  Button,
  EmptyState,
  ErrorNote,
  List,
  ListSkeleton,
  Row,
  RowGap,
  Screen,
  Text,
  TextField,
} from '@mobile/components/ui';
import { useSuppress, useSuppressions } from '@mobile/features/outreach/api';
import { BackBar } from '@mobile/features/settings/parts/BackBar';
import { tx } from '@mobile/i18n';
import { day } from '@mobile/lib/format';
import { zodErrors } from '@mobile/lib/form';
import type { AppScreen } from '@mobile/navigation/types';
import { spacing, useTheme } from '@mobile/theme';
import { usePullRefresh } from '@mobile/hooks/usePullRefresh';
import { ContactSheet } from '@mobile/features/contacts/ContactSheet';

/** Its own component, so typing the address redraws this sheet and not the list behind it. */
function AddSuppression({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const suppress = useSuppress();
  const [email, setEmail] = useState('');
  const [problem, setProblem] = useState<string | undefined>();

  const add = () => {
    if (!email.trim()) return;
    const checked = suppressionInputSchema.safeParse({ email });
    if (!checked.success) return setProblem(zodErrors(checked.error).email);
    setProblem(undefined);
    suppress.mutate(
      { email: email.trim() },
      {
        onSuccess: () => {
          toast.success(tx('suppressions.added', { email: email.trim() }));
          setEmail('');
          onClose();
        },
      },
    );
  };

  return (
    <ContactSheet visible={visible} title={tx('suppressions.addLabel')} onClose={onClose}>
      <View style={styles.gap}>
        <TextField
          label={tx('suppressions.addLabel')}
          value={email}
          onChangeText={setEmail}
          error={problem}
          placeholder={tx('suppressions.placeholder')}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="done"
          onSubmitEditing={add}
        />
        <Button label={tx('suppressions.add')} onPress={add} busy={suppress.isPending} disabled={!email.trim()} />
        <ErrorNote error={suppress.error} />
      </View>
    </ContactSheet>
  );
}

/** Addresses that never get an email, whatever campaign or draft asks for them. */
export function SuppressionsScreen({ navigation }: AppScreen<'Suppressions'>) {
  const { colors } = useTheme();
  const { data, isPending, error, refetch } = useSuppressions();
  const pull = usePullRefresh(refetch);
  const suppress = useSuppress();
  const [adding, setAdding] = useState(false);

  const header = (
    <View style={styles.add}>
      <Text variant="small" color="textDim">
        {tx('suppressions.subtitle')}
      </Text>
      <Button label={tx('suppressions.add')} onPress={() => setAdding(true)} />
      <ErrorNote error={suppress.error} />
    </View>
  );

  return (
    <Screen
      preset="fixed"
      edges={['top', 'bottom']}
      padded={false}
      header={<BackBar title={tx('suppressions.title')} onBack={navigation.goBack} />}
    >
      <List
        rows="fade"
        data={data ?? []}
        keyExtractor={s => s.email}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={pull.isRefreshing}
            onRefresh={pull.onRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
        ListHeaderComponent={header}
        ListEmptyComponent={
          isPending ? (
            <ListSkeleton />
          ) : error ? (
            <View style={styles.gap}>
              <ErrorNote error={error} />
              <Button variant="outline" label={tx('common.retry')} onPress={() => void refetch()} />
            </View>
          ) : (
            <EmptyState title={tx('suppressions.emptyTitle')} body={tx('suppressions.emptyBody')} />
          )
        }
        ItemSeparatorComponent={RowGap}
        renderItem={({ item }) => (
          <Row>
            <View style={styles.item}>
              <View style={styles.flex}>
                <Text variant="bodyMedium" numberOfLines={1}>
                  {item.email}
                </Text>
                <Text variant="caption" color="textDim" numberOfLines={1}>
                  {tx(`suppressions.reason.${item.reason satisfies SuppressionReason}`)} ·{' '}
                  {tx('suppressions.since', { date: day(item.createdAt) })}
                </Text>
              </View>
              <Button
                variant="ghost"
                label={tx('suppressions.allowAgain')}
                accessibilityHint={tx('suppressions.allowLabel', { email: item.email })}
                onPress={() => suppress.mutate({ email: item.email, remove: true })}
                disabled={suppress.isPending}
              />
            </View>
          </Row>
        )}
      />
      <AddSuppression visible={adding} onClose={() => setAdding(false)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.md, paddingBottom: spacing.xxl },
  add: { gap: spacing.sm, marginBottom: spacing.lg },
  item: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  flex: { flex: 1 },
  gap: { gap: spacing.sm },
});
