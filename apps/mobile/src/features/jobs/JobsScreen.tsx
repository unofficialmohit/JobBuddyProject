import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View, type FlatList } from 'react-native';
import { useScrollToTop } from '@react-navigation/native';
import { Bookmark, BookmarkMinus, Briefcase, EyeOff, Plus, RefreshCw, Undo2 } from '@mobile/components/ui/icons';
import Animated, { ZoomIn } from 'react-native-reanimated';
import { toast } from '@mobile/lib/toast';
import {
  MATCH_BUCKETS,
  WORK_MODES,
  type JobView,
  type MatchAction,
  type MatchStatus,
  type WorkMode,
} from '@jobbuddy/shared';
import {
  Button,
  EmptyState,
  FitScore,
  GlassGroup,
  Header,
  IconButton,
  List,
  ListSkeleton,
  LoadError,
  type Option,
  Screen,
  SearchField,
  Segmented,
  Select,
  type SwipeAction,
  SwipeRow,
  Text,
  Touchable,
} from '@mobile/components/ui';
import { useSettings } from '@mobile/features/account/api';
import {
  useJobAction,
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
import { spacing, TOUCH, useTheme } from '@mobile/theme';
import { curve, duration, SCROLL_DELAY } from '@mobile/theme/motion';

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

/** The mark on a job that was just shortlisted grows in; ones that were already are simply there. */
const marked = ZoomIn.duration(duration.small)
  .easing(curve.out)
  .withInitialValues({ transform: [{ scale: 0.5 }] });

const JobRow = memo(function JobRow({
  job,
  view,
  onOpen,
  onAct,
}: {
  job: JobView;
  view: View_;
  onOpen: (id: string) => void;
  onAct: (job: JobView, action: MatchAction) => void;
}) {
  const { colors } = useTheme();
  const { status } = job.match;
  const [before] = useState(status);
  const facts = [
    job.location,
    job.workMode ? WORK_MODE_LABEL[job.workMode] : null,
    job.postedAt ? ago(job.postedAt) : null,
  ]
    .filter(Boolean)
    .join(' · ');

  const right: SwipeAction =
    status === 'new'
      ? {
          label: tx('jobDetail.shortlist'),
          icon: Bookmark,
          tone: { back: 'fill', text: 'onFill' },
          leaves: false,
          run: () => onAct(job, 'shortlist'),
        }
      : {
          label: tx(status === 'shortlisted' ? 'jobDetail.removeShortlist' : 'jobDetail.restore'),
          icon: status === 'shortlisted' ? BookmarkMinus : Undo2,
          tone: { back: 'fill', text: 'onFill' },
          leaves: view !== 'open',
          run: () => onAct(job, 'undo'),
        };
  const left: SwipeAction | undefined =
    status === 'dismissed'
      ? undefined
      : {
          label: tx('jobDetail.dismiss'),
          icon: EyeOff,
          tone: { back: 'textDim', text: 'background' },
          leaves: true,
          run: () => onAct(job, 'dismiss'),
        };

  return (
    <SwipeRow right={right} left={left}>
      <Touchable
        accessibilityRole="button"
        accessibilityLabel={tx('jobList.openJob', { title: job.title, company: job.company })}
        // the swipes, for people who cannot swipe
        accessibilityActions={[
          { name: 'right', label: right.label },
          ...(left ? [{ name: 'left', label: left.label }] : []),
        ]}
        onAccessibilityAction={e => (e.nativeEvent.actionName === 'left' ? left : right)?.run()}
        onPress={() => onOpen(job.id)}
        sink={1}
        unstable_pressDelay={SCROLL_DELAY}
        pressedColor={colors.muted}
        style={[styles.row, { backgroundColor: colors.background }]}
      >
        <View style={[styles.rowLine, { borderBottomColor: colors.border }]}>
          <View style={styles.rowText}>
            <View style={styles.titleLine}>
              <Text variant="bodyMedium" numberOfLines={1} style={styles.title}>
                {job.title}
              </Text>
              {status === 'shortlisted' ? (
                <Animated.View entering={before === 'shortlisted' ? undefined : marked}>
                  <Bookmark
                    size={16}
                    color={colors.primary}
                    fill={colors.primary}
                    accessibilityLabel={tx('jobList.shortlisted')}
                  />
                </Animated.View>
              ) : null}
            </View>
            <Text variant="small" color="textDim" numberOfLines={1}>
              {job.company}
              {facts ? ` · ${facts}` : ''}
            </Text>
          </View>
          <FitScore score={job.match.score} bucket={job.match.bucket} />
        </View>
      </Touchable>
    </SwipeRow>
  );
});

/** Wait this long after the last keystroke before searching, so each letter doesn't start a new search. */
const SEARCH_DEBOUNCE_MS = 2000;

export function JobsScreen({ navigation }: TabScreen<'Jobs'>) {
  useBackToExit();
  const [bucket, setBucket] = useState<BucketKey>('qualified');
  const [view, setView] = useState<View_>('open');
  const [mode, setMode] = useState<WorkMode | ''>('');
  const [sort, setSort] = useState<Sort>('score');
  const [q, setQ] = useState('');
  const [cleared, setCleared] = useState(0);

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

  const loaded = useMemo(() => jobs.data?.pages.flatMap(p => p.jobs) ?? [], [jobs.data]);
  // a job that was just dismissed (or restored) here no longer belongs in this view
  const list = useMemo(() => loaded.filter(j => STATUS_VIEWS[view].includes(j.match.status)), [loaded, view]);
  const total = Math.max(0, (jobs.data?.pages[0]?.total ?? 0) - (loaded.length - list.length));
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

  const { mutateAsync: act } = useJobAction();
  const onAct = useCallback(
    (job: JobView, action: MatchAction) => {
      const from = job.match.status;
      const failed = (e: Error) => void toast.error(e.message);
      act({ id: job.id, action }).catch(failed);
      const now = { shortlist: 'jobList.shortlisted', dismiss: 'jobList.view.dismissed', undo: null } as const;
      const said = now[action];
      const shown = toast(job.title, {
        description: said ? tx(said) : undefined,
        action: {
          label: tx('common.undo'),
          onClick: () => {
            toast.dismiss(shown);
            // the server remembers one step back; after a restore the old status is set again instead
            const back = action === 'undo' ? (from === 'dismissed' ? 'dismiss' : 'shortlist') : 'undo';
            act({ id: job.id, action: back, to: from }).catch(failed);
          },
        },
      });
    },
    [act],
  );
  const onOpen = useCallback((id: string) => navigation.navigate('JobDetail', { id }), [navigation]);
  const listRef = useRef<FlatList<JobView>>(null);
  useScrollToTop(listRef);

  const clearFilters = () => {
    setCleared(n => n + 1);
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
      <SearchField
        label={tx('jobList.search')}
        placeholder={tx('jobList.searchPlaceholder')}
        delay={SEARCH_DEBOUNCE_MS}
        clearable
        cleared={cleared}
        onSearch={setQ}
      />
      <Segmented options={BUCKET_OPTIONS} labels={bucketLabels} value={bucket} onChange={setBucket} />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        style={styles.choices}
      >
        <GlassGroup style={styles.choicesRow}>
          <Select compact label={tx('jobList.status')} value={view} options={viewOptions} onChange={setView} />
          <Select
            compact
            label={tx('jobList.workMode')}
            value={mode || 'any'}
            options={modeOptions}
            onChange={v => setMode(v === 'any' ? '' : v)}
          />
          <Select compact label={tx('jobList.sort')} value={sort} options={sortOptions} onChange={setSort} />
        </GlassGroup>
      </ScrollView>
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

  // every loaded job was moved elsewhere, and more are on their way
  const empty =
    jobs.isPending || jobs.hasNextPage ? (
      <ListSkeleton rows={6} />
    ) : jobs.error ? (
      <LoadError error={jobs.error} onRetry={() => void jobs.refetch()} />
    ) : total === 0 && pristine ? (
      <EmptyState
        icon={Briefcase}
        title={tx('jobList.emptyTitle')}
        body={tx('jobList.emptyBody')}
        action={
          <GlassGroup style={styles.actions}>
            <Button label={tx('jobList.refreshNow')} onPress={runRefresh} busy={refreshing} size="sm" />
            <Button label={tx('jobList.seeReview')} variant="outline" onPress={() => setBucket('review')} size="sm" />
          </GlassGroup>
        }
      />
    ) : (
      <EmptyState
        title={tx('jobList.noMatchTitle')}
        action={<Button label={tx('jobList.clearFilters')} variant="outline" onPress={clearFilters} size="sm" />}
      />
    );

  return (
    <Screen
      preset="fixed"
      padded={false}
      header={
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
      }
    >
      <List
        ref={listRef}
        rows="close"
        data={list}
        keyExtractor={j => j.id}
        renderItem={({ item }) => <JobRow job={item} view={view} onOpen={onOpen} onAct={onAct} />}
        ListHeaderComponent={header}
        ListEmptyComponent={<View style={styles.pad}>{empty}</View>}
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
  pad: { paddingHorizontal: spacing.md },
  filters: { gap: spacing.sm, paddingHorizontal: spacing.md, paddingBottom: spacing.sm },
  // the strip cuts off what sticks out of it: a little room for a button that swells under the finger
  choices: { marginHorizontal: -spacing.md, marginVertical: -spacing.xxs },
  choicesRow: {
    flexDirection: 'row',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xxs,
  },
  scope: { gap: 2 },
  // edge to edge; the text lines up with the rest of the page and so does the line under it
  row: { paddingLeft: spacing.md },
  rowLine: {
    minHeight: TOUCH + 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    paddingRight: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
  titleLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { flexShrink: 1 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  more: { paddingTop: spacing.md, paddingHorizontal: spacing.md },
});
