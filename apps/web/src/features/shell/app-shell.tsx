'use client';

import {
  Briefcase,
  FileText,
  Gauge,
  Inbox,
  LogOut,
  Menu,
  Megaphone,
  Send,
  Settings,
  Users,
  type LucideIcon,
} from 'lucide-react';
import type { Route } from 'next';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { cn } from 'cn';
import { Button } from '@web/components/ui/button';
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@web/components/ui/sheet';
import { Skeleton } from '@web/components/ui/skeleton';
import { logout, useMe } from '@web/features/account/api';
import { useSummary } from '@web/features/outreach/api';
import { tx } from '@web/i18n';
import { Brand as BrandWordmark } from '@web/components/common/brand';

type NavItem = { href: Route; labelKey: string; icon: LucideIcon; count?: 'drafts' };

const NAV: NavItem[][] = [
  [
    { href: '/dashboard', labelKey: 'nav.today', icon: Gauge },
    { href: '/jobs', labelKey: 'nav.jobs', icon: Briefcase },
    { href: '/contacts', labelKey: 'nav.contacts', icon: Users },
  ],
  [
    { href: '/review', labelKey: 'nav.review', icon: Inbox, count: 'drafts' },
    { href: '/outbox', labelKey: 'nav.outbox', icon: Send },
    { href: '/campaigns', labelKey: 'nav.campaigns', icon: Megaphone },
    { href: '/templates', labelKey: 'nav.templates', icon: FileText },
  ],
  [{ href: '/settings', labelKey: 'nav.settings', icon: Settings }],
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
                    active && 'bg-rail-active font-medium text-rail-foreground',
                  )}
                >
                  <item.icon className="size-4" aria-hidden />
                  <span className="flex-1">{tx(item.labelKey)}</span>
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

function Account() {
  const { data } = useMe();
  return (
    <div className="flex items-center gap-2 border-t border-sidebar-border pt-3">
      <p className="min-w-0 flex-1 truncate text-sm text-rail-muted" title={data?.user.email}>
        {data?.user.email ?? ''}
      </p>
      <Button
        variant="ghost"
        size="icon-sm"
        className="text-rail-muted hover:bg-rail-active hover:text-rail-foreground"
        aria-label={tx('nav.logOut')}
        onClick={() => void logout()}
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

      <main id="main" className="min-w-0">
        {isPending || setupIncomplete ? (
          <div className="mx-auto flex max-w-[90rem] flex-col gap-4 px-4 py-8 sm:px-8" aria-busy>
            <Skeleton className="h-8 w-48" />
            <Skeleton className="h-64 w-full" />
          </div>
        ) : (
          children
        )}
      </main>
    </div>
  );
}
