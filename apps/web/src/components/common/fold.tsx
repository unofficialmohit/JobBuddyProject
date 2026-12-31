'use client';

import { ChevronDown } from 'lucide-react';
import { useId, useState } from 'react';
import { cn } from 'cn';

/** Sections that fold, one under the other with lines between them. */
export const Folds = ({ children }: { children: React.ReactNode }) => (
  <div className="divide-y border-y">{children}</div>
);

/**
 * A section folded to one row: its title and how it stands in a few words. A click opens the rest in place. Once opened
 * the content stays alive out of sight, with what was typed, picked or started in it.
 */
export function FoldSection({
  title,
  summary,
  summaryClass = 'text-muted-foreground',
  children,
}: {
  title: string;
  summary?: React.ReactNode;
  summaryClass?: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [opened, setOpened] = useState(false);
  const id = useId();
  return (
    <section>
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={opened ? id : undefined}
          onClick={() => {
            setOpen(!open);
            setOpened(true);
          }}
          className="flex min-h-12 w-full items-center gap-3 rounded-md px-2 py-2 text-left outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <span className="font-semibold">{title}</span>
          <span className={cn('tabular min-w-0 flex-1 truncate text-right text-sm', summaryClass)}>{summary}</span>
          <ChevronDown
            aria-hidden
            className={cn(
              'size-4 flex-none text-muted-foreground transition-transform duration-200',
              open && 'rotate-180',
            )}
          />
        </button>
      </h3>
      {opened ? (
        // a hidden element that is shown again starts its animation again
        <div
          id={id}
          hidden={!open}
          className="flex animate-in flex-col gap-3 px-2 pt-1 pb-5 duration-250 ease-out fade-in-0 slide-in-from-top-2 motion-reduce:animate-none [&[hidden]]:hidden"
        >
          {children}
        </div>
      ) : null}
    </section>
  );
}
