import { StyleSheet, Switch, View } from 'react-native';
import { toast } from '@mobile/lib/toast';
import type { JobSourceStatus } from '@jobbuddy/shared';
import { EmptyState, ErrorNote, List, ListSkeleton, Screen, Text } from '@mobile/components/ui';
import { useJobSources, useSetDisabledSources } from '@mobile/features/jobs/api';
import { sourceName } from '@mobile/features/jobs/labels';
import { BackBar } from '@mobile/features/settings/parts/BackBar';
import { usePullRefresh } from '@mobile/hooks/usePullRefresh';
import { tx } from '@mobile/i18n';
import { ago, plural } from '@mobile/lib/format';
import type { AppScreen } from '@mobile/navigation/types';
import { spacing, type Colors, useTheme } from '@mobile/theme';
import { leave } from '@mobile/navigation/actions';

type Health = 'failed' | 'ok' | 'idle' | 'off';

/** What to tell the user about a source, worst first: a failure to fix, then why it cannot run, then its last run. */
function sourceHealth(s: JobSourceStatus): { health: Health; text: string } {
  if (!s.ready && s.needs === 'key') return { health: 'off', text: tx('jobSources.needs.key') };
  if (!s.enabled) return { health: 'off', text: tx('jobSources.off') };
  if (!s.ready) return { health: 'idle', text: tx(`jobSources.needs.${s.needs ?? 'key'}`) };
  if (!s.last) return { health: 'idle', text: tx('jobSources.notRun') };
  if (s.last.error)
    return { health: 'failed', text: tx('jobSources.failed', { when: ago(s.last.at), error: s.last.error }) };
  return {
    health: 'ok',
    text: tx('jobSources.ok', { jobs: plural(s.last.fetched, 'job'), when: ago(s.last.at) }),
  };
}

const DOT: Record<Health, keyof Colors> = {
  failed: 'stateBounced',
  ok: 'stateReplied',
  idle: 'stateDraft',
  off: 'stateCancelled',
};

/** Turn job sources on or off, and see which ones are failing so they can be fixed. */
export function JobSourcesScreen({ navigation }: AppScreen<'JobSources'>) {
  const { colors } = useTheme();
  const sources = useJobSources();
  const save = useSetDisabledSources();
  const pull = usePullRefresh(sources.refetch);
  const data = sources.data ?? [];
  const failing = data.filter(s => sourceHealth(s).health === 'failed').length;

  const toggle = (source: JobSourceStatus['source'], on: boolean) => {
    const disabled = data.filter(s => (s.source === source ? !on : !s.enabled)).map(s => s.source);
    save.mutate({ disabled }, { onError: () => toast.error(tx('jobSources.saveFailed')) });
  };

  return (
    <Screen
      preset="fixed"
      padded={false}
      header={<BackBar title={tx('jobSources.title')} onBack={() => leave(navigation)} />}
    >
      <List
        data={data}
        keyExtractor={s => s.source}
        refreshing={pull.isRefreshing}
        onRefresh={pull.onRefresh}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <View style={styles.head}>
            <Text variant="small" color="textDim">
              {tx('jobSources.intro')}
            </Text>
            {failing ? (
              <Text variant="smallMedium" color="stateBounced">
                {tx('jobSources.failing', { sources: plural(failing, 'source') })}
              </Text>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          sources.isPending ? (
            <ListSkeleton rows={8} />
          ) : sources.error ? (
            <ErrorNote error={sources.error} />
          ) : (
            <EmptyState title={tx('jobSources.empty')} />
          )
        }
        renderItem={({ item: s }) => {
          const { health, text } = sourceHealth(s);
          const name = sourceName(s.source);
          // a source that needs a missing API key stays off until the key is added
          const locked = !s.ready && s.needs === 'key';
          const on = s.enabled && !locked;
          return (
            <View style={[styles.row, { borderBottomColor: colors.border }]}>
              <View style={[styles.dot, { backgroundColor: colors[DOT[health]] }]} />
              <View style={styles.text}>
                <Text variant="bodyMedium">{name}</Text>
                <Text variant="small" color={health === 'failed' ? 'stateBounced' : 'textDim'} selectable>
                  {text}
                </Text>
                {on && s.remoteOnly ? (
                  <Text variant="small" color="textDim">
                    {tx('jobSources.remoteOnly')}
                  </Text>
                ) : null}
                {s.scrapy ? (
                  <Text variant="small" color="textDim">
                    {tx('finders.usesScrapy')}
                  </Text>
                ) : null}
              </View>
              <Switch
                value={on}
                onValueChange={next => {
                  if (locked && next) toast.error(tx('finders.keyRequired', { name }));
                  else toggle(s.source, next);
                }}
                trackColor={{ true: colors.primary, false: colors.muted }}
                thumbColor={colors.card}
                accessibilityLabel={tx('jobSources.toggle', { name })}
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
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  text: { flex: 1, gap: 2 },
});
