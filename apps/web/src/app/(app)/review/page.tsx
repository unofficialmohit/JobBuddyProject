import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ReviewScreen } from '@web/features/outreach/review-screen';

export const metadata: Metadata = { title: 'Review' };

export default function Page() {
  return (
    <Suspense>
      <ReviewScreen />
    </Suspense>
  );
}
