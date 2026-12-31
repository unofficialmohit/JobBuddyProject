import Link from 'next/link';
import { cn } from 'cn';
import { ApiError } from '@web/lib/api';
import { ErrorNote } from '@web/components/common/empty-state';
import { tx } from '@web/i18n';

export function SetupHint({ error, className }: { error: unknown; className?: string }) {
  if (error instanceof ApiError && error.code === 'SETUP_REQUIRED') {
    return (
      <p role="alert" className={cn('text-sm text-destructive', className)}>
        {error.message}{' '}
        <Link className="font-medium underline" href="/settings?section=email">
          {tx('outreach.review.openEmailSettings')}
        </Link>
      </p>
    );
  }
  return <ErrorNote error={error} className={className} />;
}
