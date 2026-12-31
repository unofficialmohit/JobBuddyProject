'use client';

import Link from 'next/link';
import { toast } from 'sonner';
import type { EmailFinder, EmailFinderStatus } from '@jobbuddy/shared';
import { cn } from 'cn';
import { LoadError } from '@web/components/common/empty-state';
import { Skeleton } from '@web/components/ui/skeleton';
import { Switch } from '@web/components/ui/switch';
import { useEmailFinders, useSetDisabledFinders } from '@web/features/contacts/api';
import { contactSourceLabel } from '@web/features/jobs/job-contacts';
import { tx } from '@web/i18n';

const OWN = ['website', 'scraper', 'ai', 'pattern'];

/** "Hunter" for a service, a plain name for our own steps. */
const finderName = (f: EmailFinder) => (OWN.includes(f) ? tx(`finders.name.${f}`) : contactSourceLabel(f));

/** Turn email finders on or off, and see which ones are missing a key, an AI provider or the worker. */
export function EmailFinders() {
  const query = useEmailFinders();
  const { data, isPending } = query;
  const save = useSetDisabledFinders();

  if (isPending) return <Skeleton className="h-96" />;
  if (!data) return <LoadError query={query} />;

  const toggle = (finder: EmailFinderStatus['finder'], on: boolean) => {
    const disabled = data.filter(f => (f.finder === finder ? !on : !f.enabled)).map(f => f.finder);
    save.mutate({ disabled }, { onError: () => toast.error(tx('finders.saveFailed')) });
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="max-w-[65ch] text-sm text-muted-foreground">{tx('finders.intro')}</p>
      <ul className="divide-y rounded-lg border bg-card">
        {data.map(f => {
          const id = `finder-${f.finder}`;
          const name = finderName(f.finder);
          return (
            <li key={f.finder} className="flex items-start gap-3 px-4 py-3">
              <span
                aria-hidden
                className={cn(
                  'mt-2 size-2 shrink-0 rounded-full',
                  !f.enabled ? 'bg-state-cancelled' : f.ready ? 'bg-state-replied' : 'bg-state-draft',
                )}
              />
              <div className="min-w-0 flex-1">
                <label htmlFor={id} className="text-sm font-medium">
                  {name}
                </label>
                {OWN.includes(f.finder) ? (
                  <p className="text-sm text-muted-foreground">{tx(`finders.about.${f.finder}`)}</p>
                ) : null}
                <p className="text-sm break-words text-muted-foreground">
                  {f.needs === 'key' && !f.ready
                    ? tx('finders.needs.key')
                    : !f.enabled
                      ? tx('finders.off')
                      : f.ready
                        ? tx('finders.ready')
                        : tx(`finders.needs.${f.needs}`)}
                  {f.needs === 'key' && !f.ready ? (
                    <>
                      {' '}
                      <Link className="underline" href={'/settings?section=keys'}>
                        {tx('finders.addKey')}
                      </Link>
                    </>
                  ) : null}
                </p>
                {f.scrapy ? <p className="text-sm text-muted-foreground">{tx('finders.usesScrapy')}</p> : null}
              </div>
              <Switch
                id={id}
                checked={f.enabled && !(f.needs === 'key' && !f.ready)}
                onCheckedChange={on =>
                  on && f.needs === 'key' && !f.ready
                    ? toast.error(tx('finders.keyRequired', { name }))
                    : toggle(f.finder, on)
                }
                aria-label={tx('finders.toggle', {
                  name,
                  state: f.enabled && !(f.needs === 'key' && !f.ready) ? tx('finders.on') : tx('finders.offState'),
                })}
              />
            </li>
          );
        })}
      </ul>
    </div>
  );
}
