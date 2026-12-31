'use client';

import type { Route } from 'next';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { cn } from 'cn';
import { NavIcon, type NavIconName } from '@web/features/shell/nav-icon';
import { tx } from '@web/i18n';

const TABS = ['jobs', 'review', 'outbox', 'today', 'settings'] as const satisfies NavIconName[];
const hrefOf = (tab: (typeof TABS)[number]) => (tab === 'today' ? '/dashboard' : `/${tab}`) as Route;

/**
 * The phone app's tabs, on small screens: a bar of glass that floats over the page, with a highlight that slides to the
 * chosen one. `--page-bottom` (globals.css) tells the page how much of it the bar covers.
 */
export function TabBar() {
  const pathname = usePathname();
  // the tab lights up with the tap, before its page is there
  const [tapped, setTapped] = useState<{ index: number; from: string } | null>(null);
  const here = TABS.findIndex(t => pathname === hrefOf(t) || pathname.startsWith(`${hrefOf(t)}/`));
  const index = tapped?.from === pathname ? tapped.index : here;
  return (
    <div
      data-tabs
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center bg-[linear-gradient(transparent,var(--background)_1rem)] px-3 pt-4 pb-[calc(0.5rem+env(safe-area-inset-bottom))] lg:hidden"
    >
      <nav
        aria-label={tx('nav.main')}
        className="pointer-events-auto glass-menu h-15 w-full max-w-115 rounded-full p-1 [--icon-ground:color-mix(in_srgb,var(--primary)_14%,var(--popover))]"
      >
        <ul className="relative flex h-full">
          <li
            aria-hidden
            className={cn(
              'absolute inset-y-0 left-0 w-1/5 rounded-full bg-(--icon-ground) transition-[translate,opacity] duration-400 ease-out motion-reduce:transition-none',
              index < 0 && 'opacity-0',
            )}
            style={{ translate: `${Math.max(0, index) * 100}% 0` }}
          />
          {TABS.map((tab, i) => (
            <li key={tab} className="relative min-w-0 flex-1">
              <Link
                href={hrefOf(tab)}
                aria-current={i === here ? 'page' : undefined}
                onNavigate={() => setTapped({ index: i, from: pathname })}
                className={cn(
                  'flex h-full flex-col items-center justify-center gap-0.5 rounded-full text-[0.6875rem] font-medium tracking-tight text-muted-foreground transition active:scale-92 motion-reduce:active:scale-100',
                  i === index && 'text-primary',
                )}
              >
                <NavIcon name={tab} active={i === index} />
                <span className="max-w-full truncate">{tx(`nav.${tab}`)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
