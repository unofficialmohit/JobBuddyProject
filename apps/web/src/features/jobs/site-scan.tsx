'use client';

import { useQueryClient } from '@tanstack/react-query';
import { Check, CircleCheck, CircleX, Clock, Globe, LoaderCircle, Pause } from 'lucide-react';
import { memo, useMemo, useState } from 'react';
import { toast } from 'sonner';
import type { SiteCheck, SiteScanStatus } from '@jobbuddy/shared';
import { EmptyState, LoadError } from '@web/components/common/empty-state';
import { Segmented } from '@web/components/common/segmented';
import { Button } from '@web/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@web/components/ui/dialog';
import { Skeleton } from '@web/components/ui/skeleton';
import { isScanning, useJobSources, useSiteChecks, useSiteScan, useStartSiteScan } from '@web/features/jobs/api';
import { errorMessage } from '@web/lib/api';
import { dayTime, num, plural } from '@web/lib/format';
import { qk } from '@web/lib/query-keys';
import { tx } from '@web/i18n';

type Filter = 'all' | SiteCheck['status'];
const FILTERS: readonly Filter[] = ['all', 'ok', 'failed', 'waiting'];

/**
 * The background scan of every company website, among the tools of the jobs page: a spinner on the icon while it runs, a
 * tick once every site was read. Opens the list of sites with how each one went.
 */
export function SiteScanButton({ refreshing }: { refreshing: boolean }) {
  const client = useQueryClient();
  const scan = useSiteScan(refreshing);
  const [open, setOpen] = useState(false);
  const label = tx(
    isScanning(scan) ? 'siteScan.labelRunning' : scan?.state === 'done' ? 'siteScan.labelDone' : 'siteScan.title',
    { done: num(scan?.done ?? 0), total: num(scan?.total ?? 0) },
  );
  return (
    <Dialog
      open={open}
      onOpenChange={next => {
        setOpen(next);
        // jobs found so far show up in the list behind the dialog
        if (!next && isScanning(scan) && scan?.added) void client.invalidateQueries({ queryKey: qk.jobs() });
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size="icon" className="relative" aria-label={label} title={label}>
          <Globe />
          <ScanBadge state={scan?.state} />
        </Button>
      </DialogTrigger>
      <DialogContent className="flex h-[min(44rem,calc(100dvh-2rem))] flex-col gap-0 overflow-hidden p-0 sm:max-w-xl">
        <Sites scan={scan} />
      </DialogContent>
    </Dialog>
  );
}

function ScanBadge({ state }: { state: SiteScanStatus['state'] | undefined }) {
  if (!state || state === 'never') return null;
  return (
    <span className="absolute -top-1 -right-1 grid size-4 place-items-center rounded-full bg-background">
      {state === 'running' ? (
        <LoaderCircle className="size-3.5 animate-spin text-primary" />
      ) : state === 'paused' ? (
        <Pause className="size-3 fill-current text-state-queued" />
      ) : (
        <span className="grid size-3.5 place-items-center rounded-full bg-fill text-fill-foreground">
          <Check className="size-2.5" strokeWidth={4} />
        </span>
      )}
    </span>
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

/** Over a thousand sites are sorted again after each one that was read, so this has to be quick: letter by letter. */
const newest = (a: SiteCheck, b: SiteCheck) => {
  const [x, y] = [a.checkedAt ?? '', b.checkedAt ?? ''];
  return x === y ? 0 : x < y ? 1 : -1;
};

function Sites({ scan }: { scan: SiteScanStatus | undefined }) {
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
      .sort((a, b) => a.rank - b.rank || (a.rank === 1 ? newest(a.site, b.site) : 0) || a.i - b.i)
      .map(x => x.site);
  }, [checks.data, filter, current]);

  const running = scan?.state === 'running';
  const action = scan?.state === 'done' ? 'again' : scan?.state === 'paused' ? 'resume' : 'now';

  return (
    <>
      <div className="flex flex-col gap-3 border-b p-5">
        <DialogHeader>
          <DialogTitle>{tx('siteScan.title')}</DialogTitle>
          <DialogDescription className="text-foreground">{headline(scan)}</DialogDescription>
        </DialogHeader>
        {isScanning(scan) && scan?.total ? (
          <progress
            value={scan.done}
            max={scan.total}
            aria-label={tx('siteScan.title')}
            className="h-1.5 w-full overflow-hidden rounded-full [&::-moz-progress-bar]:bg-fill [&::-webkit-progress-bar]:bg-muted [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-fill [&::-webkit-progress-value]:transition-[width]"
          />
        ) : null}
        {scan?.done || scan?.finishedAt || usesScrapy ? (
          <div className="flex flex-col gap-0.5 text-muted-foreground">
            {scan?.done ? (
              <p className="tabular">
                {tx('siteScan.counts', {
                  ok: num(scan.done - scan.failed),
                  failed: num(scan.failed),
                  added: plural(scan.added, 'newJob'),
                })}
              </p>
            ) : null}
            {scan?.finishedAt ? <p>{tx('siteScan.last', { when: dayTime(scan.finishedAt) })}</p> : null}
            {usesScrapy ? <p>{tx('finders.usesScrapy')}</p> : null}
          </div>
        ) : null}
        <Segmented
          label={tx('siteScan.title')}
          value={filter}
          onChange={setFilter}
          options={FILTERS.map(value => ({ value, label: tx(`siteScan.filter.${value}`) }))}
        />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5">
        {checks.isPending ? (
          <div className="flex flex-col gap-2 py-4" aria-busy>
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-11 w-full" />
            ))}
          </div>
        ) : checks.error ? (
          <LoadError query={checks} className="py-4" />
        ) : list.length ? (
          <ul className="divide-y">
            {list.map(site => (
              <SiteRow key={site.id} site={site} reading={running && site.name === current} />
            ))}
          </ul>
        ) : (
          <EmptyState className="my-4" title={tx('siteScan.empty')} />
        )}
      </div>
      {scan && !running ? (
        <div className="border-t p-4">
          <Button
            variant="outline"
            size="lg"
            className="w-full"
            disabled={start.isPending}
            onClick={() => start.mutate(undefined, { onError: e => toast.error(errorMessage(e)) })}
          >
            {tx(`siteScan.${action}`)}
          </Button>
        </div>
      ) : null}
    </>
  );
}

const SiteRow = memo(function SiteRow({ site, reading }: { site: SiteCheck; reading: boolean }) {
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
    // the browser skips the rows that are out of sight
    <li className="flex items-center gap-3 py-2.5 [contain-intrinsic-size:auto_3.75rem] [content-visibility:auto]">
      {reading && site.status === 'waiting' ? (
        <LoaderCircle className="size-5 flex-none animate-spin text-primary" aria-hidden />
      ) : site.status === 'ok' ? (
        <CircleCheck className="size-5 flex-none text-state-replied" aria-hidden />
      ) : site.status === 'failed' ? (
        <CircleX className="size-5 flex-none text-state-bounced" aria-hidden />
      ) : (
        <Clock className="size-5 flex-none text-muted-foreground" aria-hidden />
      )}
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{site.name}</p>
        <p className={site.status === 'failed' ? 'line-clamp-2 text-state-bounced' : 'text-muted-foreground'}>{note}</p>
      </div>
      {site.status !== 'waiting' ? (
        <span className="tabular flex-none text-xs text-muted-foreground">{when}</span>
      ) : null}
    </li>
  );
});
