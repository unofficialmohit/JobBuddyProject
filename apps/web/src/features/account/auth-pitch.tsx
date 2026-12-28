'use client';

import { Brand } from '@web/components/common/brand';
import { tx } from '@web/i18n';

/** The words beside the form. Drawn in the browser too, so they follow a new language at once. */
export function AuthPitch() {
  return (
    <section className="hidden flex-col justify-between bg-rail p-10 text-rail-foreground lg:flex">
      <Brand />
      <div className="max-w-md">
        <p className="text-3xl leading-tight font-semibold tracking-[-0.02em]">{tx('auth.pitchTitle')}</p>
        <p className="mt-4 text-rail-muted">{tx('auth.pitchBody')}</p>
      </div>
      <p className="text-sm text-rail-muted">{tx('auth.pitchFoot')}</p>
    </section>
  );
}
