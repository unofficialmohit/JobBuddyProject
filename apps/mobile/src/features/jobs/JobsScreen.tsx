import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { Bookmark, Plus, RefreshCw } from 'lucide-react-native';
import { toast } from 'sonner-native';
import { MATCH_BUCKETS, WORK_MODES, type JobView, type MatchStatus, type WorkMode } from '@jobbuddy/shared';
import {
  Button,
  EmptyState,
  ErrorNote,
  FitScore,
  Header,
  IconButton,
  ListSkeleton,
  Screen,
  Segmented,
  Select,
  Text,
  TextField,
  type Option,
} from '@mobile/components/ui';
import { useSettings } from '@mobile/features/account/api';
import {
  useJobs,
  useJobsRefreshing,
  useLastRefresh,
  useRefreshJobs,
  useRefreshProgress,
  type JobFilters,
} from '@mobile/features/jobs/api';
import { sourceName } from '@mobile/features/jobs/labels';
import { SiteScanButton } from '@mobile/features/jobs/SiteScan';
import { ApiError } from '@mobile/api/client';
import { useBackToExit } from '@mobile/hooks/useBackToExit';
import { tx } from '@mobile/i18n';
import { ago, num, plural, WORK_MODE_LABEL } from '@mobile/lib/format';
import type { TabScreen } from '@mobile/navigation/types';
import { radius, spacing, TOUCH, useTheme } from '@mobile/theme';

type View_ = 'open' | 'shortlisted' | 'dismissed';
type BucketKey = (typeof MATCH_BUCKETS)[number] | 'all';
type Sort = JobFilters['sort'];

const STATUS_VIEWS: Record<View_, MatchStatus[]> = {
  open: ['new', 'shortlisted'],
  shortlisted: ['shortlisted'],
  dismissed: ['dismissed'],
};
const VIEW_KEYS = Object.keys(STATUS_VIEWS) as View_[];
const BUCKET_OPTIONS: readonly BucketKey[] = [...MATCH_BUCKETS, 'all'];

function JobRow({ job, onOpen }: { job: JobView; onOpen: () => void }) {
  const { colors } = useTheme();
  const facts = [
    job.location,
    job.workMode ? WORK_MODE_LABEL[job.workMode] : null,
    job.postedAt ? ago(job.postedAt) : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const dismissed = job.match.status === 'dismissed';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={tx('jobList.openJob', { title: job.title, company: job.company })}
      onPress={onOpen}
      android_ripple={{ color: colors.muted }}
      style={[styles.row, { borderBottomColor: colors.border }, dismissed && styles.dim]}
    >
      <View style={styles.rowText}>
        <View style={styles.titleLine}>
          <Text variant="bodyMedium" numberOfLines={1} style={styles.shrink}>
            {job.title}
          </Text>
          {job.match.status === 'shortlisted' ? (
            <Bookmark
              size={16}
              color={colors.primary}
              fill={colors.primary}
              accessibilityLabel={tx('jobList.shortlisted')}
            />
          ) : null}
        </View>
        <Text variant="small" color="textDim" numberOfLines={1}>
          {job.company}
          {facts ? ` · ${facts}` : ''}
        </Text>
      </View>
      <FitScore score={job.match.score} bucket={job.match.bucket} />
    </Pressable>
  );
}

/** Wait this long after the last keystroke before searching, so each letter doesn't start a new search. */
const SEARCH_DEBOUNCE_MS = 2000;

export function JobsScreen({ navigation }: TabScreen<'Jobs'>) {
  useBackToExit();
  const [bucket, setBucket] = useState<BucketKey>('qualified');
  const [view, setView] = useState<View_>('open');
  const [mode, setMode] = useState<WorkMode | ''>('');
  const [sort, setSort] = useState<Sort>('score');
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');

  // typing searches 2 s after the last keystroke; the keyboard search key searches at once
  useEffect(() => {
    const t = setTimeout(() => setQ(search.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [search]);

  const filters: JobFilters = useMemo(
    () => ({
      bucket: bucket === 'all' ? [] : [bucket],
      status: STATUS_VIEWS[view],
      mode: mode ? [mode] : [],
      q,
      sort,
    }),
    [bucket, view, mode, q, sort],
  );
  const jobs = useJobs(filters);
  const { data: settings } = useSettings();
  const last = useLastRefresh();
  const refresh = useRefreshJobs();
  const { progress, watch } = useRefreshProgress();
  const progressRef = useRef(progress);
  useEffect(() => {
    progressRef.current = progress;
  });
  // a refresh started here, or one already running on the server (app start, schedule, another screen)
  const refreshing = useJobsRefreshing() || !!progress;

  const list = useMemo(() => jobs.data?.pages.flatMap(p => p.jobs) ?? [], [jobs.data]);
  const total = jobs.data?.pages[0]?.total ?? 0;
  const pristine = bucket === 'qualified' && view === 'open' && !mode && !q;

  const runRefresh = useCallback(() => {
    watch();
    refresh.mutate(undefined, {
      onSuccess: r => toast.success(tx('jobList.fetched', { added: plural(r.added, 'newJob'), scored: num(r.scored) })),
      // one is already running (app start, schedule): the live line follows it, no error needed
      onError: err => {
        if (!(err instanceof ApiError && err.code === 'BUSY')) toast.error(err.message);
        // busy but not running here: another device (same account) is refreshing, or one was just cut short
        else if (!progressRef.current) toast(tx('jobList.busyElsewhere'));
      },
    });
  }, [refresh, watch]);

  const clearFilters = () => {
    setSearch('');
    setQ('');
    setBucket('qualified');
    setView('open');
    setMode('');
    setSort('score');
  };

  const bucketLabels = useMemo(
    () => ({
      qualified: tx('bucket.qualified'),
      review: tx('bucket.review'),
      rejected: tx('bucket.rejected'),
      all: tx('jobList.all'),
    }),
    [],
  );
  const viewOptions: Option<View_>[] = VIEW_KEYS.map(v => ({ value: v, label: tx(`jobList.view.${v}`) }));
  const modeOptions: Option<WorkMode | 'any'>[] = [
    { value: 'any', label: tx('jobList.anyMode') },
    ...WORK_MODES.map(m => ({ value: m, label: WORK_MODE_LABEL[m] })),
  ];
  const sortOptions: Option<Sort>[] = [
    { value: 'score', label: tx('jobList.sortScore') },
    { value: 'recent', label: tx('jobList.sortRecent') },
  ];

  const failed = last.data?.stats.filter(s => s.error).length ?? 0;
  const header = (
    <View style={styles.filters}>
      <TextField
        label={tx('jobList.search')}
        value={search}
        onChangeText={t => {
          setSearch(t);
          if (!t) setQ('');
        }}
        placeholder={tx('jobList.searchPlaceholder')}
        clearable
        returnKeyType="search"
        autoCapitalize="none"
        autoCorrect={false}
        onSubmitEditing={() => setQ(search.trim())}
      />
      <Segmented options={BUCKET_OPTIONS} labels={bucketLabels} value={bucket} onChange={setBucket} />
      <Select label={tx('jobList.status')} value={view} options={viewOptions} onChange={setView} />
      <View style={styles.pair}>
        <View style={styles.shrink}>
          <Select
            label={tx('jobList.workMode')}
            value={mode || 'any'}
            options={modeOptions}
            onChange={v => setMode(v === 'any' ? '' : v)}
          />
        </View>
        <View style={styles.shrink}>
          <Select label={tx('jobList.sort')} value={sort} options={sortOptions} onChange={setSort} />
        </View>
      </View>
      <View style={styles.scope}>
        <Text variant="caption" color="textDim">
          {jobs.isPending
            ? tx('common.loading')
            : tx('jobList.showing', { shown: num(list.length), total: plural(total, 'job') })}
        </Text>
        {last.data ? (
          <View style={styles.updatedRow}>
            <Text variant="caption" color="textDim" style={styles.updatedText}>
              {tx('jobList.updated', {
                when: ago(last.data.finishedAt),
                added: plural(last.data.added, 'newJob'),
              })}
            </Text>
            {failed ? (
              <Text
                variant="caption"
                color="stateBounced"
                accessibilityRole="link"
                onPress={() => navigation.navigate('JobSources')}
                style={styles.link}
              >
                {tx('jobList.failedSources', { failed: plural(failed, 'source') })}
              </Text>
            ) : null}
          </View>
        ) : null}
        {settings?.jobs.hideEmailed ? (
          <Text
            variant="caption"
            color="textDim"
            accessibilityRole="link"
            onPress={() => navigation.navigate('SettingsForm', { form: 'profile' })}
            style={styles.setting}
          >
            {tx('emailedJobs.hidden')}
          </Text>
        ) : null}
        {progress ? (
          <Text variant="caption" color="primary" accessibilityLiveRegion="polite" numberOfLines={2}>
            {!progress.total
              ? tx('jobList.preparing')
              : progress.running.length
                ? tx('jobList.reading', {
                    sources: progress.running.slice(0, 3).map(sourceName).join(', '),
                    more: progress.running.length > 3 ? ` +${progress.running.length - 3}` : '',
                    done: num(progress.done),
                    total: num(progress.total),
                  })
                : tx('jobList.scoring')}
          </Text>
        ) : null}
      </View>
    </View>
  );

  const empty = jobs.isPending ? (
    <ListSkeleton rows={6} />
  ) : jobs.error ? (
    <ErrorNote error={jobs.error} />
  ) : total === 0 && pristine ? (
    <EmptyState
      title={tx('jobList.emptyTitle')}
      body={tx('jobList.emptyBody')}
      action={
        <View style={styles.actions}>
          <Button label={tx('jobList.refreshNow')} onPress={runRefresh} busy={refreshing} size="sm" />
          <Button label={tx('jobList.seeReview')} variant="outline" onPress={() => setBucket('review')} size="sm" />
        </View>
      }
    />
  ) : (
    <EmptyState
      title={tx('jobList.noMatchTitle')}
      action={<Button label={tx('jobList.clearFilters')} variant="outline" onPress={clearFilters} size="sm" />}
    />
  );

  return (
    <Screen preset="fixed">
      <Header
        title={tx('jobList.title')}
        right={
          <>
            <SiteScanButton refreshing={refreshing} />
            <IconButton icon={Plus} label={tx('jobList.add')} onPress={() => navigation.navigate('ImportJob')} />
            <IconButton
              icon={RefreshCw}
              label={refreshing ? tx('jobList.fetching') : tx('jobList.fetch')}
              onPress={runRefresh}
              busy={refreshing}
            />
          </>
        }
      />
      <FlatList
        data={list}
        keyExtractor={j => j.id}
        renderItem={({ item }) => (
          <JobRow job={item} onOpen={() => navigation.navigate('JobDetail', { id: item.id })} />
        )}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        ListFooterComponent={
          jobs.hasNextPage ? (
            <View style={styles.more}>
              <Button
                label={
                  jobs.isFetchingNextPage
                    ? tx('jobList.loadingMore')
                    : tx('jobList.loadMore', { left: num(total - list.length) })
                }
                variant="outline"
                onPress={() => void jobs.fetchNextPage()}
                busy={jobs.isFetchingNextPage}
                block
              />
            </View>
          ) : undefined
        }
        onEndReached={() => {
          if (jobs.hasNextPage && !jobs.isFetchingNextPage) void jobs.fetchNextPage();
        }}
        onEndReachedThreshold={0.6}
        keyboardShouldPersistTaps="handled"

        contentContainerStyle={styles.content}
        style={{ borderRadius: radius.lg }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  updatedRow: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
  updatedText: { flexShrink: 1 },
  link: { textDecorationLine: 'underline', marginLeft: 'auto' },
  setting: { textDecorationLine: 'underline', alignSelf: 'flex-start' },
  content: { paddingBottom: spacing.xxl },
  filters: { gap: spacing.sm, paddingBottom: spacing.sm },
  pair: { flexDirection: 'row', gap: spacing.sm },
  shrink: { flex: 1, minWidth: 0 },
  scope: { gap: 2 },
  row: {
    minHeight: TOUCH + 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
  titleLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dim: { opacity: 0.7 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  more: { paddingTop: spacing.md },
});
