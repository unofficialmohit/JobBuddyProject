import type { Metadata } from 'next';
import { Suspense } from 'react';
import { OutboxScreen } from '@web/features/outreach/outbox-screen';

export const metadata: Metadata = { title: 'Outbox' };

export default function Page() {
  return (
    <Suspense>
      <OutboxScreen />
    </Suspense>
  );
}
