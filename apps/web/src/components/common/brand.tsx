import { cn } from 'cn';

/** The JobBuddy briefcase with its smile, in the current text colour; the smile is cut out so any background shows through. */
function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="300 230 424 380" aria-hidden="true" className={cn('size-6 shrink-0', className)}>
      <defs>
        <mask id="brand-smile">
          <rect x="300" y="230" width="424" height="380" fill="#fff" />
          <path d="M444 446Q512 506 580 446" fill="none" stroke="#000" strokeWidth={34} strokeLinecap="round" />
        </mask>
      </defs>
      <path
        d="M448 318V292A30 30 0 0 1 478 262H546A30 30 0 0 1 576 292V318"
        fill="none"
        stroke="currentColor"
        strokeWidth={34}
        strokeLinecap="round"
      />
      <path
        d="M370 318H654A44 44 0 0 1 698 362V532A44 44 0 0 1 654 576H370A44 44 0 0 1 326 532V362A44 44 0 0 1 370 318Z"
        fill="currentColor"
        mask="url(#brand-smile)"
      />
    </svg>
  );
}

/** Mark and name together, as the app's wordmark. */
export function Brand({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2 text-lg font-semibold tracking-[-0.01em]', className)}>
      <BrandMark />
      JobBuddy
    </span>
  );
}
