import { Suspense } from 'react';
import { ReviewScreen } from '@web/features/outreach/review-screen';
import { pageTitle } from '@web/i18n/request';

export const generateMetadata = pageTitle('review');

export default function Page() {
  return (
    <Suspense>
      <ReviewScreen />
    </Suspense>
  );
}
