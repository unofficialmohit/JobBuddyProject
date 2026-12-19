import type { Metadata } from 'next';
import { Suspense } from 'react';
import { OutboxScreen } from '@web/features/outreach/outbox-screen';
import { tx } from '@web/i18n';

export const generateMetadata = (): Metadata => ({ title: tx('meta.outbox') });

export default function Page() {
  return (
    <Suspense>
      <OutboxScreen />
    </Suspense>
  );
}
