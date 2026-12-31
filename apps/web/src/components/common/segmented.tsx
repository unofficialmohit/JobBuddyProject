import { cn } from 'cn';

/** A few choices side by side, one of them picked. */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
  className,
}: {
  /** what is chosen here, for screen readers */
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={cn('glass-control flex rounded-lg border p-0.5', className)}>
      {options.map(o => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className="min-w-0 flex-auto truncate rounded-md px-3 py-1 text-sm text-muted-foreground aria-pressed:bg-fill aria-pressed:text-fill-foreground"
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
