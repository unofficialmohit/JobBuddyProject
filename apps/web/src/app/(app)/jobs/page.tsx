import type { Metadata } from 'next';
import { Suspense } from 'react';
import { JobsScreen } from '@web/features/jobs/jobs-screen';
import { tx } from '@web/i18n';

export const generateMetadata = (): Metadata => ({ title: tx('meta.jobs') });

export default function Page() {
  return (
    <Suspense>
      <JobsScreen />
    </Suspense>
  );
}
