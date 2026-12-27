import { memo, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, StyleSheet, View } from 'react-native';
import { Check, CircleCheck, CircleX, Clock, Globe, Pause, X } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner-native';
import type { SiteCheck, SiteScanStatus } from '@jobbuddy/shared';
import { qk } from '@mobile/api/keys';
import {
  Button,
  EmptyState,
  ErrorNote,
  IconButton,
  ListSkeleton,
  ProgressBar,
  Segmented,
  Text,
} from '@mobile/components/ui';
import { isScanning, useJobSources, useSiteChecks, useSiteScan, useStartSiteScan } from '@mobile/features/jobs/api';
import { tx } from '@mobile/i18n';
import { dayTime, num, plural } from '@mobile/lib/format';
import { radius, spacing, useTheme } from '@mobile/theme';

type Filter = 'all' | SiteCheck['status'];
const FILTERS: readonly Filter[] = ['all', 'ok', 'failed', 'waiting'];

/**
 * The background scan of every company website, on the jobs header: a spinner on the icon while it runs, a tick once
 * every site was read. Opens the list of sites with how each one went.
 */
export function SiteScanButton({ refreshing }: { refreshing: boolean }) {
  const { colors } = useTheme();
  const client = useQueryClient();
  const scan = useSiteScan(refreshing);
  const [open, setOpen] = useState(false);
  const vars = { done: num(scan?.done ?? 0), total: num(scan?.total ?? 0) };

  const close = () => {
    setOpen(false);
    // jobs found so far show up in the list behind the sheet
    if (isScanning(scan) && scan?.added) void client.invalidateQueries({ queryKey: qk.jobs() });
  };

  const badge =
    scan?.state === 'running' ? (
      <ActivityIndicator size={12} color={colors.primary} />
    ) : scan?.state === 'paused' ? (
      <Pause size={11} color={colors.stateQueued} fill={colors.stateQueued} />
    ) : scan?.state === 'done' ? (
      <View style={[styles.tick, { backgroundColor: colors.primary }]}>
        <Check size={10} strokeWidth={4} color={colors.onPrimary} />
      </View>
    ) : null;

  return (
    <>
      <IconButton
        icon={Globe}
        label={tx(
          isScanning(scan) ? 'siteScan.labelRunning' : scan?.state === 'done' ? 'siteScan.labelDone' : 'siteScan.title',
          vars,
        )}
        onPress={() => setOpen(true)}
        badge={badge}
      />
      <Modal
        visible={open}
        transparent
        animationType="slide"
        onRequestClose={close}
        statusBarTranslucent
        navigationBarTranslucent
      >
        <Pressable style={styles.backdrop} onPress={close} accessibilityLabel={tx('common.close')} />
        <SiteScanSheet scan={scan} onClose={close} />
      </Modal>
    </>
  );
}

/** One line on where the scan stands. */
function headline(scan: SiteScanStatus | undefined): string {
  const vars = { done: num(scan?.done ?? 0), total: num(scan?.total ?? 0), name: scan?.current };
  switch (scan?.state) {
    case 'running':
      return tx(scan.current ? 'siteScan.reading' : 'siteScan.starting', vars);
    case 'paused':
      return tx('siteScan.paused', vars);
    case 'done':
      return tx('siteScan.finished', vars);
    case 'never':
    case undefined:
      return tx('siteScan.never');
  }
}

function SiteScanSheet({ scan, onClose }: { scan: SiteScanStatus | undefined; onClose: () => void }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const checks = useSiteChecks();
  const usesScrapy = useJobSources().data?.some(s => s.source === 'careers' && s.scrapy);
  const start = useStartSiteScan();
  const [filter, setFilter] = useState<Filter>('all');
  const current = scan?.current ?? null;

  // the site being read, then the ones just read (newest first), then those still waiting, in their order
  const list = useMemo(() => {
    const shown = (checks.data ?? []).filter(s => filter === 'all' || s.status === filter);
    const rank = (s: SiteCheck) => (s.status !== 'waiting' ? 1 : s.name === current ? 0 : 2);
    return shown
      .map((site, i) => ({ site, i, rank: rank(site) }))
      .sort(
        (a, b) =>
          a.rank - b.rank ||
          (a.rank === 1 ? (b.site.checkedAt ?? '').localeCompare(a.site.checkedAt ?? '') : 0) ||
          a.i - b.i,
      )
      .map(x => x.site);
  }, [checks.data, filter, current]);

  const labels = useMemo(
    () => Object.fromEntries(FILTERS.map(f => [f, tx(`siteScan.filter.${f}`)])) as Record<Filter, string>,
    [],
  );
  const running = scan?.state === 'running';
  const action = scan?.state === 'done' ? 'again' : scan?.state === 'paused' ? 'resume' : 'now';

  return (
    <View style={[styles.sheet, { backgroundColor: colors.card, paddingBottom: insets.bottom }]}>
      <View style={styles.head}>
        <View style={styles.titleRow}>
          <Text variant="heading" accessibilityRole="header" style={styles.flex}>
            {tx('siteScan.title')}
          </Text>
          <IconButton icon={X} label={tx('common.close')} onPress={onClose} />
        </View>
        <Text variant="small">{headline(scan)}</Text>
        {isScanning(scan) && scan?.total ? <ProgressBar value={scan.done / scan.total} label={headline(scan)} /> : null}
        {scan?.done ? (
          <Text variant="small" color="textDim">
            {tx('siteScan.counts', {
              ok: num(scan.done - scan.failed),
              failed: num(scan.failed),
              added: plural(scan.added, 'newJob'),
            })}
          </Text>
        ) : null}
        {scan?.finishedAt ? (
          <Text variant="small" color="textDim">
            {tx('siteScan.last', { when: dayTime(scan.finishedAt) })}
          </Text>
        ) : null}
        {usesScrapy ? (
          <Text variant="small" color="textDim">
            {tx('finders.usesScrapy')}
          </Text>
        ) : null}
        <Segmented options={FILTERS} labels={labels} value={filter} onChange={setFilter} />
      </View>
      <FlatList
        data={list}
        keyExtractor={s => s.id}
        renderItem={({ item }) => <SiteRow site={item} reading={running && item.name === current} />}
        // rows arrive at the top while the scan runs: someone reading further down stays where they are
        maintainVisibleContentPosition={{ minIndexForVisible: 0, autoscrollToTopThreshold: 40 }}
        contentContainerStyle={styles.list}
        style={styles.flex}
        ListEmptyComponent={
          checks.isPending ? (
            <ListSkeleton rows={8} />
          ) : checks.error ? (
            <ErrorNote error={checks.error} />
          ) : (
            <EmptyState title={tx('siteScan.empty')} />
          )
        }
      />
      {scan && !running ? (
        <View style={[styles.foot, { borderTopColor: colors.border }]}>
          <Button
            label={tx(`siteScan.${action}`)}
            variant="outline"
            busy={start.isPending}
            onPress={() => start.mutate(undefined, { onError: e => toast.error(e.message) })}
            block
          />
        </View>
      ) : null}
    </View>
  );
}

const SiteRow = memo(function SiteRow({ site, reading }: { site: SiteCheck; reading: boolean }) {
  const { colors } = useTheme();
  const when = dayTime(site.checkedAt);
  const note =
    site.status === 'failed'
      ? site.error
      : site.status === 'ok'
        ? site.jobs
          ? tx('siteScan.found', { count: site.jobs })
          : tx('siteScan.noJobs')
        : reading
          ? tx('siteScan.readingNow')
          : when
            ? tx('siteScan.waitingSince', { when })
            : tx('siteScan.waiting');
  return (
    <View style={[styles.row, { borderBottomColor: colors.border }]} accessible>
      {reading && site.status === 'waiting' ? (
        <ActivityIndicator size={20} color={colors.primary} />
      ) : site.status === 'ok' ? (
        <CircleCheck size={20} color={colors.stateReplied} />
      ) : site.status === 'failed' ? (
        <CircleX size={20} color={colors.stateBounced} />
      ) : (
        <Clock size={20} color={colors.textDim} />
      )}
      <View style={styles.flex}>
        <Text variant="bodyMedium" numberOfLines={1}>
          {site.name}
        </Text>
        <Text variant="small" color={site.status === 'failed' ? 'stateBounced' : 'textDim'} numberOfLines={2}>
          {note}
        </Text>
      </View>
      {site.status !== 'waiting' ? (
        <Text variant="caption" color="textDim">
          {when}
        </Text>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  tick: { width: 14, height: 14, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  backdrop: { flex: 1, backgroundColor: '#00000066' },
  sheet: { height: '88%', borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  head: { paddingHorizontal: spacing.md, paddingTop: spacing.xs, paddingBottom: spacing.xs, gap: spacing.xs },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  list: { paddingHorizontal: spacing.md, paddingBottom: spacing.md },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  foot: { padding: spacing.md, borderTopWidth: StyleSheet.hairlineWidth },
});
