import { cn } from 'cn';
import { ErrorNote } from '@web/components/common/empty-state';

/**
 * The buttons of a form on a page. They stay in view at the bottom of the window while a long form scrolls under them,
 * with what went wrong right above them. In a dialog that is `DialogFooter`.
 */
export function FormFooter({
  error,
  note,
  children,
  className,
}: {
  error?: unknown;
  /** more to read before pressing the button */
  note?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'sticky bottom-(--page-bottom) z-10 flex flex-col gap-2 border-t bg-background/90 py-4 backdrop-blur-xl',
        className,
      )}
    >
      <ErrorNote error={error} />
      {note}
      <div className="flex flex-wrap items-center justify-end gap-2">{children}</div>
    </div>
  );
}
