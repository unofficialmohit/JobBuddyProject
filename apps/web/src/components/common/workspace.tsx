import { cn } from 'cn';

type Props = {
  /** names the task or selection */
  title: React.ReactNode;
  /** one short line under the title */
  description?: React.ReactNode;
  /** shared controls for the whole view: scope and filters, then the main action */
  tools?: React.ReactNode;
  /** counts, gaps and units for what is shown */
  scope?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
};

/** The page frame: title and shared tools on one row, the work below, a scope line under the work. */
export function Workspace({ title, description, tools, scope, children, className }: Props) {
  return (
    <section className={cn('mx-auto flex w-full max-w-[90rem] flex-col gap-5 px-4 py-6 sm:px-8 sm:py-8', className)}>
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-2xl leading-tight font-semibold tracking-[-0.02em]">{title}</h1>
          {description ? <p className="mt-1 max-w-[65ch] text-sm text-muted-foreground">{description}</p> : null}
        </div>
        {tools ? <div className="flex flex-wrap items-center gap-2">{tools}</div> : null}
      </header>
      <div className="min-w-0">{children}</div>
      {scope ? (
        <footer className="tabular flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">{scope}</footer>
      ) : null}
    </section>
  );
}

/** A titled block inside a page; more space above the heading than below it. */
export function Block({
  title,
  action,
  children,
  className,
}: {
  title: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn('flex flex-col gap-3', className)}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}
