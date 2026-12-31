import { cn } from 'cn';
import { Button } from '@web/components/ui/button';
import { errorMessage } from '@web/lib/api';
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
  return (
    <p role="alert" className={cn('text-sm text-destructive', className)}>
      {errorMessage(error)}
    </p>
  );
}

/** A list or page that could not be loaded, with another try. */
export function LoadError({
  query,
  className,
}: {
  query: { error: unknown; isFetching: boolean; refetch: () => unknown };
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col items-start gap-3', className)}>
      <ErrorNote error={query.error} />
      <Button variant="outline" size="sm" disabled={query.isFetching} onClick={() => void query.refetch()}>
        {tx('common.retry')}
      </Button>
    </div>
  );
}
