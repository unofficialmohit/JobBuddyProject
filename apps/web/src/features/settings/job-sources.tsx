'use client';

import Link from 'next/link';
import { toast } from 'sonner';
import type { JobSourceStatus } from '@jobbuddy/shared';
import { cn } from 'cn';
import { LoadError } from '@web/components/common/empty-state';
import { Skeleton } from '@web/components/ui/skeleton';
import { Switch } from '@web/components/ui/switch';
import { useJobSources, useSetDisabledSources } from '@web/features/jobs/api';
import { sourceName } from '@web/features/jobs/labels';
import { ago, plural } from '@web/lib/format';
import { tx } from '@web/i18n';

type Health = 'failed' | 'ok' | 'idle' | 'off';

/** What to tell the user about a source, worst first: a failure to fix, then why it cannot run, then its last run. */
function sourceHealth(s: JobSourceStatus): { health: Health; text: string } {
  if (!s.ready && s.needs === 'key') return { health: 'off', text: tx('settings.sources.needsKey') };
  if (!s.enabled) return { health: 'off', text: tx('settings.sources.off') };
  if (!s.ready) {
    if (s.needs === 'key') return { health: 'idle', text: tx('settings.sources.needsKey') };
    if (s.needs === 'country') return { health: 'idle', text: tx('settings.sources.needsCountry') };
    if (s.needs === 'scraper') return { health: 'idle', text: tx('settings.sources.needsScraper') };
    return { health: 'idle', text: tx('settings.sources.needsBoards') };
  }
  if (!s.last) return { health: 'idle', text: tx('settings.sources.notRun') };
  if (s.last.error)
    return { health: 'failed', text: tx('settings.sources.failed', { when: ago(s.last.at), error: s.last.error }) };
  return {
    health: 'ok',
    text: tx('settings.sources.fetched', { count: plural(s.last.fetched, 'job'), when: ago(s.last.at) }),
  };
}

const DOT: Record<Health, string> = {
  failed: 'bg-state-bounced',
  ok: 'bg-state-replied',
  idle: 'bg-state-draft',
  off: 'bg-state-cancelled',
};

/** Turn job sources on or off, and see which ones are failing so they can be fixed. */
export function JobSources() {
  const query = useJobSources();
  const { data, isPending } = query;
  const save = useSetDisabledSources();

  if (isPending) return <Skeleton className="h-96" />;
  if (!data) return <LoadError query={query} />;

  const failing = data.filter(s => sourceHealth(s).health === 'failed').length;
  const toggle = (source: JobSourceStatus['source'], on: boolean) => {
    const disabled = data.filter(s => (s.source === source ? !on : !s.enabled)).map(s => s.source);
    save.mutate({ disabled }, { onError: () => toast.error(tx('settings.saveFailed')) });
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="max-w-[65ch] text-sm text-muted-foreground">
        {tx('settings.sources.intro')}{' '}
        {failing ? (
          <span className="font-medium text-state-bounced">
            {tx('settings.sources.failing', { count: plural(failing, 'source') })}
          </span>
        ) : null}
      </p>
      <ul className="divide-y rounded-lg border bg-card">
        {data.map(s => {
          const { health, text } = sourceHealth(s);
          const id = `source-${s.source}`;
          return (
            <li key={s.source} className="flex items-start gap-3 px-4 py-3">
              <span aria-hidden className={cn('mt-2 size-2 shrink-0 rounded-full', DOT[health])} />
              <div className="min-w-0 flex-1">
                <label htmlFor={id} className="text-sm font-medium">
                  {sourceName(s.source)}
                </label>
                <p
                  className={cn(
                    'text-sm break-words',
                    health === 'failed' ? 'text-state-bounced' : 'text-muted-foreground',
                  )}
                >
                  {text}
                  {s.needs === 'key' && !s.ready ? (
                    <>
                      {' '}
                      <Link className="underline" href={'/settings?section=keys'}>
                        {tx('settings.sources.addKey')}
                      </Link>
                    </>
                  ) : null}
                </p>
                {s.enabled && s.remoteOnly ? (
                  <p className="text-sm text-muted-foreground">{tx('settings.sources.remoteOnly')}</p>
                ) : null}
                {s.scrapy ? <p className="text-sm text-muted-foreground">{tx('finders.usesScrapy')}</p> : null}
              </div>
              <Switch
                id={id}
                checked={s.enabled && !(s.needs === 'key' && !s.ready)}
                onCheckedChange={on =>
                  on && s.needs === 'key' && !s.ready
                    ? toast.error(tx('finders.keyRequired', { name: sourceName(s.source) }))
                    : toggle(s.source, on)
                }
                aria-label={tx('settings.sources.toggle', {
                  name: sourceName(s.source),
                  state: s.enabled && !(s.needs === 'key' && !s.ready) ? tx('settings.on') : tx('settings.off'),
                })}
              />
            </li>
          );
        })}
      </ul>
    </div>
  );
}
