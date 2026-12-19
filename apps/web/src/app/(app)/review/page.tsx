import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ReviewScreen } from '@web/features/outreach/review-screen';
import { tx } from '@web/i18n';

export const generateMetadata = (): Metadata => ({ title: tx('meta.review') });

export default function Page() {
  return (
    <Suspense>
      <ReviewScreen />
    </Suspense>
  );
}
