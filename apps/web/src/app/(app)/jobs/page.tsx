import { Suspense } from 'react';
import { JobsScreen } from '@web/features/jobs/jobs-screen';
import { pageTitle } from '@web/i18n/request';

export const generateMetadata = pageTitle('jobs');

export default function Page() {
  return (
    <Suspense>
      <JobsScreen />
    </Suspense>
  );
}
