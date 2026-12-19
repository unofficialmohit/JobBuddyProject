'use client';

import { Bookmark, RefreshCw, Search } from 'lucide-react';
import type { Route } from 'next';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { cn } from 'cn';
import {
  MATCH_BUCKETS,
  WORK_MODES,
  type JobView,
  type MatchBucket,
  type MatchStatus,
  type WorkMode,
} from '@jobbuddy/shared';
import { EmptyState, ErrorNote } from '@web/components/common/empty-state';
import { NativeSelect } from '@web/components/common/native-select';
import { BUCKET_LABEL, FitScore } from '@web/components/common/status';
import { Workspace } from '@web/components/common/workspace';
import { Button } from '@web/components/ui/button';
import { Checkbox } from '@web/components/ui/checkbox';
import { Input } from '@web/components/ui/input';
import { Skeleton } from '@web/components/ui/skeleton';
import { useJobs, useLastRefresh, useRefreshJobs, type JobFilters } from '@web/features/jobs/api';
import { ImportJobDialog } from '@web/features/jobs/import-dialog';
import { JobDetailView } from '@web/features/jobs/job-detail';
import { DraftDialog } from '@web/features/outreach/draft-dialog';
import { WORK_MODE_LABEL, ago, num, plural } from '@web/lib/format';
import { useMedia } from '@web/lib/use-media';
import { useJobSelection } from '@web/store/selection';

const STATUS_VIEWS: Record<string, { label: string; status: MatchStatus[] }> = {
  open: { label: 'New and shortlisted', status: ['new', 'shortlisted'] },
  shortlisted: { label: 'Shortlisted', status: ['shortlisted'] },
  dismissed: { label: 'Dismissed', status: ['dismissed'] },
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
}: {
  job: JobView;
  selected: boolean;
  picked: boolean;
  onOpen: (e: React.MouseEvent) => void;
  onPick: () => void;
}) {
  const facts = [
    job.location,
    job.workMode ? WORK_MODE_LABEL[job.workMode] : null,
    job.postedAt ? ago(job.postedAt) : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <li
      className={cn(
        'group flex items-start gap-3 border-b px-3 py-3 last:border-0',
        selected ? 'bg-accent' : 'hover:bg-muted/60',
        job.match.status === 'dismissed' && 'opacity-70',
      )}
    >
      <Checkbox
        checked={picked}
        onCheckedChange={onPick}
        aria-label={`Pick ${job.title} at ${job.company} for drafting`}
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
          {job.match.status === 'shortlisted' ? (
            <Bookmark className="size-3.5 flex-none fill-current text-primary" aria-label="Shortlisted" />
          ) : null}
        </p>
        <p className="truncate text-sm text-muted-foreground">
          {job.company}
          {facts ? ` · ${facts}` : ''}
        </p>
      </Link>
      <FitScore score={job.match.score} bucket={job.match.bucket} className="pt-0.5" />
    </li>
  );
}

export function JobsScreen() {
  const { filters, bucketParam, view, mode, selected, set } = useFilters();
  const jobs = useJobs(filters);
  const last = useLastRefresh();
  const refresh = useRefreshJobs();
  const picked = useJobSelection(s => s.jobs);
  const toggle = useJobSelection(s => s.toggle);
  const clear = useJobSelection(s => s.clear);
  const [search, setSearch] = useState(filters.q);
  const [draftOpen, setDraftOpen] = useState(false);

  const list = useMemo(() => jobs.data?.pages.flatMap(p => p.jobs) ?? [], [jobs.data]);
  const total = jobs.data?.pages[0]?.total ?? 0;
  const pickedList = Object.values(picked);

  // typing searches after a short pause; Enter searches at once
  useEffect(() => {
    if (search === filters.q) return;
    const t = setTimeout(() => set({ q: search, job: null }), 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `set` changes with every URL change
  }, [search]);

  // wide screens show the first job beside the list
  const wide = useMedia('(min-width: 1024px)');
  const shown = selected ?? (wide ? (list[0]?.id ?? null) : null);

  const open = (id: string) => (e: React.MouseEvent) => {
    if (e.metaKey || e.ctrlKey || !wide) return;
    e.preventDefault();
    set({ job: id });
  };

  const runRefresh = () =>
    refresh.mutate(undefined, {
      onSuccess: r => toast.success(`${plural(r.added, 'new job')}, ${num(r.scored)} scored`),
      onError: err => toast.error(err.message),
    });

  return (
    <Workspace
      title="Jobs"
      tools={
        <>
          <form
            role="search"
            onSubmit={e => {
              e.preventDefault();
              set({ q: search, job: null });
            }}
            className="relative"
          >
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              aria-label="Search jobs"
              placeholder="Title, company or skill"
              className="h-9 w-64 pl-8"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </form>
          <ImportJobDialog />
          <Button onClick={runRefresh} disabled={refresh.isPending}>
            <RefreshCw className={cn(refresh.isPending && 'animate-spin')} />
            {refresh.isPending ? 'Fetching jobs…' : 'Refresh'}
          </Button>
        </>
      }
      scope={
        <>
          <span>{jobs.isPending ? 'Loading…' : `Showing ${num(list.length)} of ${plural(total, 'job')}`}</span>
          {last.data ? (
            <span>
              Updated {ago(last.data.finishedAt)}: {plural(last.data.added, 'new job')}
              {last.data.stats.some(s => s.error)
                ? `, ${plural(last.data.stats.filter(s => s.error).length, 'source')} failed`
                : ''}
            </span>
          ) : null}
        </>
      }
    >
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        <div role="group" aria-label="Match" className="flex rounded-lg border bg-card p-0.5">
          {[...MATCH_BUCKETS, 'all' as const].map(b => (
            <button
              key={b}
              type="button"
              aria-pressed={bucketParam === b}
              onClick={() => set({ bucket: b === 'qualified' ? null : b, job: null })}
              className="rounded-md px-3 py-1 text-sm text-muted-foreground aria-pressed:bg-primary aria-pressed:text-primary-foreground"
            >
              {b === 'all' ? 'All' : BUCKET_LABEL[b]}
            </button>
          ))}
        </div>
        <NativeSelect
          aria-label="Status"
          className="w-48"
          value={view}
          onChange={e => set({ view: e.target.value === 'open' ? null : e.target.value, job: null })}
        >
          {Object.entries(STATUS_VIEWS).map(([k, v]) => (
            <option key={k} value={k}>
              {v.label}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          aria-label="Work mode"
          className="w-36"
          value={mode ?? ''}
          onChange={e => set({ mode: e.target.value || null, job: null })}
        >
          <option value="">Any work mode</option>
          {WORK_MODES.map(m => (
            <option key={m} value={m}>
              {WORK_MODE_LABEL[m]}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          aria-label="Sort"
          className="w-36"
          value={filters.sort}
          onChange={e => set({ sort: e.target.value === 'recent' ? 'recent' : null })}
        >
          <option value="score">Best match</option>
          <option value="recent">Newest</option>
        </NativeSelect>
      </div>

      {jobs.isPending ? (
        <div className="flex flex-col gap-2" aria-busy>
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-14 w-full" />
          ))}
        </div>
      ) : jobs.error ? (
        <ErrorNote error={jobs.error} />
      ) : !list.length ? (
        total === 0 && !filters.q && bucketParam === 'qualified' && view === 'open' && !mode ? (
          <EmptyState
            title="No qualified jobs yet"
            action={
              <div className="flex gap-2">
                <Button onClick={runRefresh} disabled={refresh.isPending}>
                  Refresh now
                </Button>
                <Button variant="outline" onClick={() => set({ bucket: 'review' })}>
                  See jobs to review
                </Button>
              </div>
            }
          >
            Jobs refresh every 6 hours from company job boards, remote boards and any job APIs you added keys for.
          </EmptyState>
        ) : (
          <EmptyState
            title="Nothing matches these filters"
            action={
              <Button
                variant="outline"
                onClick={() => {
                  setSearch('');
                  set({ bucket: null, view: null, mode: null, q: null, sort: null, job: null });
                }}
              >
                Clear filters
              </Button>
            }
          />
        )
      ) : (
        <div className="grid items-start gap-8 lg:grid-cols-[minmax(20rem,28rem)_minmax(0,1fr)]">
          <div>
            <ul className="overflow-hidden rounded-lg border bg-card" aria-label="Jobs">
              {list.map(job => (
                <JobRow
                  key={job.id}
                  job={job}
                  selected={job.id === shown}
                  picked={!!picked[job.id]}
                  onOpen={open(job.id)}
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
                {jobs.isFetchingNextPage ? 'Loading…' : `Show more (${num(total - list.length)} left)`}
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
        <div className="sticky bottom-4 z-20 mt-4 flex flex-wrap items-center gap-3 rounded-lg border bg-popover px-4 py-3 shadow-[0_8px_24px_-12px_rgb(0_0_0/0.35)]">
          <p className="flex-1 text-sm">
            <span className="font-medium">{plural(pickedList.length, 'job')} picked</span>
            <span className="text-muted-foreground"> · drafts wait in Review for your approval</span>
          </p>
          <Button variant="ghost" size="sm" onClick={clear}>
            Clear
          </Button>
          <Button size="sm" onClick={() => setDraftOpen(true)}>
            Draft emails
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
