import { cn } from 'cn';
import { tx } from '@web/i18n';

/** What is missing, why, and the one action that fixes it. */
export function EmptyState({
  title,
  children,
  action,
  className,
}: {
  title: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col items-start gap-2 rounded-lg border border-dashed px-5 py-8', className)}>
      <p className="font-medium">{title}</p>
      {children ? <div className="max-w-[60ch] text-sm text-muted-foreground">{children}</div> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

export function ErrorNote({ error, className }: { error: unknown; className?: string }) {
  if (!error) return null;
  const message = error instanceof Error ? error.message : tx('errors.generic');
  return (
    <p role="alert" className={cn('text-sm text-destructive', className)}>
      {message}
    </p>
  );
}
