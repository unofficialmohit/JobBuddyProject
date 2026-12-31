'use client';

import { LogOut, Menu } from 'lucide-react';
import type { Route } from 'next';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { cn } from 'cn';
import { Button } from '@web/components/ui/button';
import { askFirst } from '@web/components/ui/confirm-modal';
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@web/components/ui/sheet';
import { Skeleton } from '@web/components/ui/skeleton';
import { logout, useMe } from '@web/features/account/api';
import { useSummary } from '@web/features/outreach/api';
import { NavIcon, type NavIconName } from '@web/features/shell/nav-icon';
import { TabBar } from '@web/features/shell/tab-bar';
import { tx } from '@web/i18n';
import { Brand as BrandWordmark } from '@web/components/common/brand';

type NavItem = { href: Route; icon: NavIconName; count?: 'drafts' };

const NAV: NavItem[][] = [
  [
    { href: '/dashboard', icon: 'today' },
    { href: '/jobs', icon: 'jobs' },
    { href: '/contacts', icon: 'contacts' },
  ],
  [
    { href: '/review', icon: 'review', count: 'drafts' },
    { href: '/outbox', icon: 'outbox' },
    { href: '/campaigns', icon: 'campaigns' },
    { href: '/templates', icon: 'templates' },
  ],
  [{ href: '/settings', icon: 'settings' }],
];

function Nav({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const { data: summary } = useSummary();
  return (
    <nav aria-label={tx('nav.main')} className="flex flex-col gap-4">
      {NAV.map((group, i) => (
        <ul key={i} className="flex flex-col gap-0.5">
          {group.map(item => {
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            const count = item.count && summary ? summary[item.count] : 0;
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={onNavigate}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'flex items-center gap-3 rounded-md px-3 py-2 text-[0.95rem] text-rail-muted transition-colors hover:bg-rail-active/70 hover:text-rail-foreground',
                    active && 'bg-rail-active font-medium text-rail-foreground [--icon-ground:var(--rail-active)]',
                  )}
                >
                  <NavIcon name={item.icon} active={active} className="size-5" />
                  <span className="flex-1">{tx(`nav.${item.icon}`)}</span>
                  {count ? (
                    <span
                      className="tabular text-sm text-rail-foreground"
                      aria-label={tx('nav.toReview', { n: count })}
                    >
                      {count}
                    </span>
                  ) : null}
                </Link>
              </li>
            );
          })}
        </ul>
      ))}
    </nav>
  );
}

const askLogOut = () =>
  askFirst({
    title: tx('ask.logOut.title'),
    body: tx('ask.logOut.body'),
    keep: tx('ask.logOut.keep'),
    answers: [{ label: tx('nav.logOut'), danger: true, onPress: () => void logout() }],
  });

function Account() {
  const { data } = useMe();
  return (
    <div className="flex items-center gap-2 border-t border-rail-foreground/12 pt-3">
      <p className="min-w-0 flex-1 truncate text-sm text-rail-muted" title={data?.user.email}>
        {data?.user.email ?? ''}
      </p>
      <Button
        variant="ghost"
        size="icon-sm"
        className="text-rail-muted hover:bg-rail-active hover:text-rail-foreground"
        aria-label={tx('nav.logOut')}
        onClick={askLogOut}
      >
        <LogOut />
      </Button>
    </div>
  );
}

function Brand() {
  return (
    <Link href="/dashboard" className="px-3 text-rail-foreground">
      <BrandWordmark />
    </Link>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { data: me, isPending } = useMe();
  const [menuOpen, setMenuOpen] = useState(false);
  const setupIncomplete = me ? !me.onboarding.complete : false;

  useEffect(() => {
    if (setupIncomplete) router.replace('/onboarding');
  }, [setupIncomplete, router]);

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-dvh flex-col justify-between bg-rail px-3 py-5 text-rail-foreground lg:flex">
        <div className="flex flex-col gap-6">
          <Brand />
          <Nav />
        </div>
        <Account />
      </aside>

      <div className="sticky top-0 z-30 flex items-center justify-between bg-rail px-3 py-2 lg:hidden">
        <Brand />
        <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
          <SheetTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="text-rail-foreground hover:bg-rail-active hover:text-rail-foreground"
              aria-label={tx('nav.openMenu')}
            >
              <Menu />
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="w-72 border-none bg-rail p-4 text-rail-foreground">
            <SheetTitle className="sr-only">{tx('nav.menu')}</SheetTitle>
            <div className="flex h-full flex-col justify-between pt-8">
              <Nav onNavigate={() => setMenuOpen(false)} />
              <Account />
            </div>
          </SheetContent>
        </Sheet>
      </div>

      <main id="main" className="min-w-0 pb-(--page-bottom)">
        {isPending || setupIncomplete ? (
          <div className="mx-auto flex max-w-[90rem] flex-col gap-4 px-4 py-8 sm:px-8" aria-busy>
            <Skeleton className="h-8 w-48" />
            <Skeleton className="h-64 w-full" />
          </div>
        ) : (
          children
        )}
      </main>
      <TabBar />
    </div>
  );
}
