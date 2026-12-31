import { useState } from 'react';
import { RefreshControl, StyleSheet, View } from 'react-native';
import { Ban, Plus } from '@mobile/components/ui/icons';
import { toast } from '@mobile/lib/toast';
import { suppressionInputSchema, type SuppressionReason } from '@jobbuddy/shared';
import {
  BackBar,
  Button,
  EmptyState,
  ErrorNote,
  FormFooter,
  IconButton,
  List,
  ListNote,
  ListSkeleton,
  LoadError,
  Row,
  Screen,
  Text,
  TextField,
} from '@mobile/components/ui';
import { useSuppress, useSuppressions } from '@mobile/features/outreach/api';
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
          label={tx('auth.email')}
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
        <FormFooter
          label={tx('suppressions.add')}
          onSubmit={add}
          busy={suppress.isPending}
          disabled={!email.trim()}
          error={suppress.error}
        />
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

  return (
    <Screen
      preset="fixed"
      edges={['top', 'bottom']}
      padded={false}
      header={
        <BackBar
          title={tx('suppressions.title')}
          onBack={navigation.goBack}
          right={<IconButton icon={Plus} label={tx('suppressions.addLabel')} onPress={() => setAdding(true)} />}
        />
      }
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
        ListHeaderComponent={<ErrorNote error={suppress.error} />}
        ListFooterComponent={data?.length ? <ListNote>{tx('suppressions.subtitle')}</ListNote> : undefined}
        ListEmptyComponent={
          isPending ? (
            <ListSkeleton />
          ) : error ? (
            <LoadError error={error} onRetry={() => void refetch()} />
          ) : (
            <EmptyState icon={Ban} title={tx('suppressions.emptyTitle')} body={tx('suppressions.emptyBody')} />
          )
        }
        renderItem={({ item }) => (
          <Row>
            <View style={styles.item}>
              <View style={styles.flex}>
                <Text numberOfLines={1}>{item.email}</Text>
                <Text variant="caption" color="textDim" numberOfLines={1}>
                  {tx(`suppressions.reason.${item.reason satisfies SuppressionReason}`)} ·{' '}
                  {tx('suppressions.since', { date: day(item.createdAt) })}
                </Text>
              </View>
              <Button
                variant="ghost"
                size="sm"
                edge="right"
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
  item: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  flex: { flex: 1 },
  gap: { gap: spacing.sm },
});
