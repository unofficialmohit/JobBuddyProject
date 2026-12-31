'use client';

import { Bookmark, BookmarkMinus, EyeOff, RefreshCw, Search, Undo2, type LucideIcon } from 'lucide-react';
import type { Route } from 'next';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { cn } from 'cn';
import {
  MATCH_BUCKETS,
  WORK_MODES,
  type JobView,
  type MatchAction,
  type MatchBucket,
  type MatchStatus,
  type WorkMode,
} from '@jobbuddy/shared';
import { EmptyState, LoadError } from '@web/components/common/empty-state';
import { NativeSelect } from '@web/components/common/native-select';
import { Segmented } from '@web/components/common/segmented';
import { FitScore, bucketLabel } from '@web/components/common/status';
import { Workspace } from '@web/components/common/workspace';
import { Button } from '@web/components/ui/button';
import { Checkbox } from '@web/components/ui/checkbox';
import { Input } from '@web/components/ui/input';
import { Skeleton } from '@web/components/ui/skeleton';
import { useSettings } from '@web/features/account/api';
import { useJobs, useLastRefresh, useRefreshJobs, useRefreshProgress, type JobFilters } from '@web/features/jobs/api';
import { sourceName } from '@web/features/jobs/labels';
import { ApiError } from '@web/lib/api';
import { ImportJobDialog } from '@web/features/jobs/import-dialog';
import { JobDetailView } from '@web/features/jobs/job-detail';
import { SiteScanButton } from '@web/features/jobs/site-scan';
import { useMarkJob } from '@web/features/jobs/use-mark-job';
import { DraftDialog } from '@web/features/outreach/draft-dialog';
import { ago, num, plural, workModeLabel } from '@web/lib/format';
import { useMedia } from '@web/lib/use-media';
import { useJobSelection } from '@web/store/selection';
import { tx } from '@web/i18n';

const STATUS_VIEWS: Record<string, { labelKey: string; status: MatchStatus[] }> = {
  open: { labelKey: 'jobs.views.open', status: ['new', 'shortlisted'] },
  shortlisted: { labelKey: 'jobs.views.shortlisted', status: ['shortlisted'] },
  dismissed: { labelKey: 'jobs.views.dismissed', status: ['dismissed'] },
};

/** Filters live in the URL, so a reload or a shared link shows the same list. */
function useFilters() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const bucketParam = params.get('bucket') ?? 'qualified';
  const view = params.get('view') ?? 'open';
  const mode = params.get('mode') as WorkMode | null;
  const filters: JobFilters = {
    bucket: MATCH_BUCKETS.includes(bucketParam as MatchBucket) ? [bucketParam as MatchBucket] : [],
    status: STATUS_VIEWS[view]?.status ?? STATUS_VIEWS.open!.status,
    mode: mode && WORK_MODES.includes(mode) ? [mode] : [],
    q: params.get('q') ?? '',
    sort: params.get('sort') === 'recent' ? 'recent' : 'score',
  };
  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v == null || v === '') next.delete(k);
      else next.set(k, v);
    }
    router.replace(`${pathname}?${next.toString()}` as Route, { scroll: false });
  };
  return { filters, bucketParam, view, mode, selected: params.get('job'), set };
}

function JobRow({
  job,
  selected,
  picked,
  onOpen,
  onPick,
  onMark,
}: {
  job: JobView;
  selected: boolean;
  picked: boolean;
  onOpen: (e: React.MouseEvent) => void;
  onPick: () => void;
  onMark: (job: JobView, action: MatchAction) => void;
}) {
  const { status } = job.match;
  const facts = [
    job.location,
    job.workMode ? workModeLabel(job.workMode) : null,
    job.postedAt ? ago(job.postedAt) : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const quick = (action: MatchAction, label: string, Icon: LucideIcon) => (
    <Button variant="ghost" size="icon-sm" aria-label={label} title={label} onClick={() => onMark(job, action)}>
      <Icon />
    </Button>
  );
  return (
    <li
      className={cn(
        'group/row relative flex items-start gap-3 border-b px-3 py-3 last:border-0',
        selected ? 'bg-accent/60' : 'hover:bg-muted/60',
      )}
    >
      <Checkbox
        checked={picked}
        onCheckedChange={onPick}
        aria-label={tx('jobs.list.pick', { title: job.title, company: job.company })}
        className="mt-1"
      />
      <Link
        href={`/jobs/${job.id}`}
        onClick={onOpen}
        aria-current={selected ? 'true' : undefined}
        className="min-w-0 flex-1 outline-none focus-visible:underline"
      >
        <p className="flex items-center gap-1.5 font-medium">
          <span className="truncate">{job.title}</span>
          {status === 'shortlisted' ? (
            <Bookmark
              className="size-3.5 flex-none fill-current text-primary"
              aria-label={tx('jobs.list.shortlisted')}
            />
          ) : null}
        </p>
        <p className="truncate text-sm text-muted-foreground">
          {job.company}
          {facts ? ` · ${facts}` : ''}
        </p>
      </Link>
      <FitScore score={job.match.score} bucket={job.match.bucket} className="pt-0.5" />
      {/* for a mouse or the keyboard; a finger finds them on the job's page */}
      <div className="pointer-events-none absolute top-1/2 right-11 glass-menu flex -translate-y-1/2 rounded-lg p-0.5 opacity-0 transition-opacity group-has-focus-visible/row:pointer-events-auto group-has-focus-visible/row:opacity-100 pointer-fine:group-hover/row:pointer-events-auto pointer-fine:group-hover/row:opacity-100">
        {status === 'new'
          ? quick('shortlist', tx('jobs.detail.shortlist'), Bookmark)
          : status === 'shortlisted'
            ? quick('undo', tx('jobs.detail.unshortlist'), BookmarkMinus)
            : quick('undo', tx('jobs.detail.restore'), Undo2)}
        {status === 'dismissed' ? null : quick('dismiss', tx('jobs.detail.dismiss'), EyeOff)}
      </div>
    </li>
  );
}

/** Wait this long after the last keystroke before searching, so each letter doesn't start a new search. */
const SEARCH_DEBOUNCE_MS = 2000;

export function JobsScreen() {
  const { filters, bucketParam, view, mode, selected, set } = useFilters();
  const jobs = useJobs(filters);
  const last = useLastRefresh();
  const { data: settings } = useSettings();
  const refresh = useRefreshJobs();
  const { progress, watch } = useRefreshProgress();
  const progressRef = useRef(progress);
  useEffect(() => {
    progressRef.current = progress;
  });
  const refreshing = refresh.isPending || !!progress;
  const picked = useJobSelection(s => s.jobs);
  const toggle = useJobSelection(s => s.toggle);
  const clear = useJobSelection(s => s.clear);
  const [search, setSearch] = useState(filters.q);
  const [draftOpen, setDraftOpen] = useState(false);

  const mark = useMarkJob();
  const loaded = useMemo(() => jobs.data?.pages.flatMap(p => p.jobs) ?? [], [jobs.data]);
  // a job that was just dismissed (or restored) here no longer belongs in this view
  const list = useMemo(() => {
    const statuses = (STATUS_VIEWS[view] ?? STATUS_VIEWS.open!).status;
    return loaded.filter(j => statuses.includes(j.match.status));
  }, [loaded, view]);
  const total = Math.max(0, (jobs.data?.pages[0]?.total ?? 0) - (loaded.length - list.length));
  const pickedList = Object.values(picked);

  // typing searches 2 s after the last keystroke; Enter searches at once
  useEffect(() => {
    if (search === filters.q) return;
    const t = setTimeout(() => set({ q: search, job: null }), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `set` changes with every URL change
  }, [search]);

  // every loaded job was moved elsewhere, and there are more
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = jobs;
  const drained = !list.length && hasNextPage && !isFetchingNextPage && !jobs.error;
  useEffect(() => {
    if (drained) void fetchNextPage();
  }, [drained, fetchNextPage]);

  // wide screens show the first job beside the list
  const wide = useMedia('(min-width: 1024px)');
  const shown = selected ?? (wide ? (list[0]?.id ?? null) : null);

  const open = (id: string) => (e: React.MouseEvent) => {
    if (e.metaKey || e.ctrlKey || !wide) return;
    e.preventDefault();
    set({ job: id });
  };

  const runRefresh = () => {
    watch();
    refresh.mutate(undefined, {
      onSuccess: r =>
        toast.success(tx('jobs.list.refreshed', { added: plural(r.added, 'newJob'), scored: num(r.scored) })),
      // one is already running (scheduled): the live line follows it, no error needed
      onError: err => {
        if (!(err instanceof ApiError && err.code === 'BUSY')) toast.error(err.message);
        // busy but not running here: another device (same account) is refreshing, or one was just cut short
        else if (!progressRef.current) toast(tx('jobs.list.busyElsewhere'));
      },
    });
  };

  return (
    <Workspace
      title={tx('jobs.list.title')}
      tools={
        <>
          <form
            role="search"
            onSubmit={e => {
              e.preventDefault();
              set({ q: search, job: null });
            }}
            className="relative max-sm:w-full"
          >
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              aria-label={tx('jobs.list.search')}
              placeholder={tx('jobs.list.searchHint')}
              className="h-9 w-full pl-8 sm:w-64"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </form>
          <SiteScanButton refreshing={refreshing} />
          <ImportJobDialog />
          <Button onClick={runRefresh} disabled={refreshing}>
            <RefreshCw className={cn(refresh.isPending && 'animate-spin')} />
            {refresh.isPending ? tx('jobs.list.fetching') : tx('jobs.list.refresh')}
          </Button>
        </>
      }
      scope={
        <>
          <span>
            {jobs.isPending
              ? tx('jobs.list.loading')
              : tx('jobs.list.showing', { shown: num(list.length), total: plural(total, 'job') })}
          </span>
          {last.data ? (
            <span>
              {tx('jobs.list.updated', { when: ago(last.data.finishedAt), added: plural(last.data.added, 'newJob') })}
              {last.data.stats.some(s => s.error) ? (
                <>
                  ,{' '}
                  <Link className="underline" href={'/settings?section=sources'}>
                    {tx('jobs.list.sourcesFailed', {
                      count: plural(last.data.stats.filter(s => s.error).length, 'source'),
                    })}
                  </Link>
                </>
              ) : null}
            </span>
          ) : null}
          {settings?.jobs.hideEmailed ? (
            <Link className="underline" href={'/settings?section=profile'}>
              {tx('emailedJobs.hidden')}
            </Link>
          ) : null}
          {progress ? (
            <span className="text-primary" aria-live="polite">
              {!progress.total
                ? tx('jobs.list.preparing')
                : progress.running.length
                  ? tx('jobs.list.reading', {
                      sources: progress.running.slice(0, 3).map(sourceName).join(', '),
                      more: progress.running.length > 3 ? ` +${progress.running.length - 3}` : '',
                      done: num(progress.done),
                      total: num(progress.total),
                    })
                  : tx('jobs.list.scoring')}
            </span>
          ) : null}
        </>
      }
    >
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        <Segmented
          label={tx('jobs.list.match')}
          className="max-sm:w-full"
          value={bucketParam as MatchBucket | 'all'}
          onChange={b => set({ bucket: b === 'qualified' ? null : b, job: null })}
          options={[...MATCH_BUCKETS, 'all' as const].map(b => ({
            value: b,
            label: b === 'all' ? tx('jobs.list.all') : bucketLabel(b),
          }))}
        />
        <NativeSelect
          aria-label={tx('jobs.list.status')}
          className="w-48"
          value={view}
          onChange={e => set({ view: e.target.value === 'open' ? null : e.target.value, job: null })}
        >
          {Object.entries(STATUS_VIEWS).map(([k, v]) => (
            <option key={k} value={k}>
              {tx(v.labelKey)}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          aria-label={tx('jobs.list.workMode')}
          className="w-36"
          value={mode ?? ''}
          onChange={e => set({ mode: e.target.value || null, job: null })}
        >
          <option value="">{tx('jobs.list.anyMode')}</option>
          {WORK_MODES.map(m => (
            <option key={m} value={m}>
              {workModeLabel(m)}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          aria-label={tx('jobs.list.sort')}
          className="w-36"
          value={filters.sort}
          onChange={e => set({ sort: e.target.value === 'recent' ? 'recent' : null })}
        >
          <option value="score">{tx('jobs.list.bestMatch')}</option>
          <option value="recent">{tx('jobs.list.newest')}</option>
        </NativeSelect>
      </div>

      {jobs.isPending || (!list.length && jobs.isFetchingNextPage) ? (
        <div className="flex flex-col gap-2" aria-busy>
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-14 w-full" />
          ))}
        </div>
      ) : jobs.error ? (
        <LoadError query={jobs} />
      ) : !list.length ? (
        total === 0 && !filters.q && bucketParam === 'qualified' && view === 'open' && !mode ? (
          <EmptyState
            title={tx('jobs.list.noQualified')}
            action={
              <div className="flex gap-2">
                <Button onClick={runRefresh} disabled={refreshing}>
                  {tx('jobs.list.refreshNow')}
                </Button>
                <Button variant="outline" onClick={() => set({ bucket: 'review' })}>
                  {tx('jobs.list.seeReview')}
                </Button>
              </div>
            }
          >
            {tx('jobs.list.refreshNote')}
          </EmptyState>
        ) : (
          <EmptyState
            title={tx('jobs.list.noMatch')}
            action={
              <Button
                variant="outline"
                onClick={() => {
                  setSearch('');
                  set({ bucket: null, view: null, mode: null, q: null, sort: null, job: null });
                }}
              >
                {tx('jobs.list.clearFilters')}
              </Button>
            }
          />
        )
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-8 lg:grid-cols-[minmax(20rem,28rem)_minmax(0,1fr)]">
          <div>
            <ul className="overflow-hidden rounded-lg border bg-card" aria-label={tx('jobs.list.jobsLabel')}>
              {list.map(job => (
                <JobRow
                  key={job.id}
                  job={job}
                  selected={job.id === shown}
                  picked={!!picked[job.id]}
                  onOpen={open(job.id)}
                  onMark={mark}
                  onPick={() => toggle({ id: job.id, title: job.title, company: job.company })}
                />
              ))}
            </ul>
            {jobs.hasNextPage ? (
              <Button
                variant="outline"
                className="mt-3 w-full"
                onClick={() => void jobs.fetchNextPage()}
                disabled={jobs.isFetchingNextPage}
              >
                {jobs.isFetchingNextPage
                  ? tx('jobs.list.loading')
                  : tx('jobs.list.showMore', { n: num(total - list.length) })}
              </Button>
            ) : null}
          </div>
          {shown ? (
            <div className="sticky top-6 hidden max-h-[calc(100dvh-3rem)] overflow-y-auto pr-1 lg:block">
              <JobDetailView key={shown} id={shown} />
            </div>
          ) : null}
        </div>
      )}

      {pickedList.length ? (
        <div className="sticky bottom-[calc(var(--page-bottom)+1rem)] z-20 mt-4 flex flex-wrap items-center gap-3 rounded-lg glass-menu px-4 py-3">
          <p className="flex-1 text-sm">
            <span className="font-medium">{tx('jobs.list.picked', { count: plural(pickedList.length, 'job') })}</span>
            <span className="text-muted-foreground"> · {tx('jobs.list.draftsWait')}</span>
          </p>
          <Button variant="ghost" size="sm" onClick={clear}>
            {tx('jobs.list.clear')}
          </Button>
          <Button size="sm" onClick={() => setDraftOpen(true)}>
            {tx('jobs.list.draftEmails')}
          </Button>
        </div>
      ) : null}

      <DraftDialog
        open={draftOpen}
        onOpenChange={setDraftOpen}
        jobs={pickedList}
        onDrafted={r => {
          if (r.created.length) clear();
        }}
      />
    </Workspace>
  );
}
