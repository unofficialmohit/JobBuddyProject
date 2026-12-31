import { StyleSheet, View } from 'react-native';
import { toast } from '@mobile/lib/toast';
import type { EmailFinder, EmailFinderStatus } from '@jobbuddy/shared';
import { BackBar, EmptyState, List, ListSkeleton, LoadError, Screen, Text, Toggle } from '@mobile/components/ui';
import { useEmailFinders, useSetDisabledFinders } from '@mobile/features/contacts/api';
import { usePullRefresh } from '@mobile/hooks/usePullRefresh';
import { tx } from '@mobile/i18n';
import { leave } from '@mobile/navigation/actions';
import type { AppScreen } from '@mobile/navigation/types';
import { spacing, type Colors, useTheme } from '@mobile/theme';

const OWN = ['website', 'scraper', 'ai', 'pattern'];
const finderName = (f: EmailFinder) =>
  OWN.includes(f) ? tx(`finders.name.${f}`) : tx(`jobDetail.contacts.source.${f}`);

type Health = 'ready' | 'idle' | 'off';
const DOT: Record<Health, keyof Colors> = { ready: 'stateReplied', idle: 'stateDraft', off: 'stateCancelled' };

/** What to tell the user about a finder: off, ready, or what it is missing. */
function status(f: EmailFinderStatus): { health: Health; text: string } {
  if (!f.ready && f.needs === 'key') return { health: 'off', text: tx('finders.needs.key') };
  if (!f.enabled) return { health: 'off', text: tx('finders.off') };
  if (!f.ready) return { health: 'idle', text: tx(`finders.needs.${f.needs ?? 'key'}`) };
  return { health: 'ready', text: tx('finders.ready') };
}

/** Turn email finders on or off, and see which ones are missing a key, an AI provider or the worker. */
export function EmailFindersScreen({ navigation }: AppScreen<'EmailFinders'>) {
  const { colors } = useTheme();
  const finders = useEmailFinders();
  const save = useSetDisabledFinders();
  const pull = usePullRefresh(finders.refetch);
  const data = finders.data ?? [];

  const toggle = (finder: EmailFinder, on: boolean) => {
    const disabled = data.filter(f => (f.finder === finder ? !on : !f.enabled)).map(f => f.finder);
    save.mutate({ disabled }, { onError: () => toast.error(tx('finders.saveFailed')) });
  };

  return (
    <Screen
      preset="fixed"
      padded={false}
      header={<BackBar title={tx('finders.title')} onBack={() => leave(navigation)} />}
    >
      <List
        data={data}
        keyExtractor={f => f.finder}
        refreshing={pull.isRefreshing}
        onRefresh={pull.onRefresh}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <View style={styles.head}>
            <Text variant="small" color="textDim">
              {tx('finders.intro')}
            </Text>
          </View>
        }
        ListEmptyComponent={
          finders.isPending ? (
            <ListSkeleton rows={8} />
          ) : finders.error ? (
            <LoadError error={finders.error} onRetry={() => void finders.refetch()} />
          ) : (
            <EmptyState title={tx('finders.empty')} />
          )
        }
        renderItem={({ item: f }) => {
          const { health, text } = status(f);
          const name = finderName(f.finder);
          // a finder that needs a missing API key stays off until the key is added
          const locked = !f.ready && f.needs === 'key';
          const on = f.enabled && !locked;
          return (
            <View style={[styles.row, { borderBottomColor: colors.border }]}>
              <View style={[styles.dot, { backgroundColor: colors[DOT[health]] }]} />
              <View style={styles.text}>
                <Text>{name}</Text>
                {OWN.includes(f.finder) ? (
                  <Text variant="caption" color="textDim">
                    {tx(`finders.about.${f.finder}`)}
                  </Text>
                ) : null}
                <Text variant="caption" color="textDim">
                  {text}
                </Text>
                {f.scrapy ? (
                  <Text variant="caption" color="textDim">
                    {tx('finders.usesScrapy')}
                  </Text>
                ) : null}
              </View>
              <Toggle
                value={on}
                onValueChange={next => {
                  if (locked && next) toast.error(tx('finders.keyRequired', { name }));
                  else toggle(f.finder, next);
                }}
                accessibilityLabel={tx('finders.toggle', {
                  name,
                  state: on ? tx('finders.on') : tx('finders.offState'),
                })}
                accessibilityState={{ checked: on }}
              />
            </View>
          );
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: spacing.md, paddingBottom: spacing.xxl },
  head: { gap: spacing.xs, paddingBottom: spacing.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginRight: -spacing.md,
    paddingRight: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  text: { flex: 1, gap: 2 },
});
