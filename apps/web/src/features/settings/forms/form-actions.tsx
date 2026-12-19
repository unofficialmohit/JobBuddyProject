import { Skeleton } from '@web/components/ui/skeleton';
import { Button } from '@web/components/ui/button';
import { tx } from '@web/i18n';

/** Primary action on the right of the form's last row; skip and test actions sit beside it. */
export function FormActions({
  busy,
  disabled,
  label = tx('common.save'),
  busyLabel = tx('common.saving'),
  children,
}: {
  busy?: boolean;
  disabled?: boolean;
  label?: string;
  busyLabel?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-4">
      {children}
      <Button type="submit" disabled={busy || disabled}>
        {busy ? busyLabel : label}
      </Button>
    </div>
  );
}

export type FormProps = {
  /** called after a successful save; onboarding moves to the next step */
  onDone?: () => void;
  /** button label: "Save" in settings, "Continue" in onboarding */
  submitLabel?: string;
};

export function FormSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-busy>
      <Skeleton className="h-9 w-full" />
      <Skeleton className="h-9 w-full" />
      <Skeleton className="h-9 w-2/3" />
    </div>
  );
}
