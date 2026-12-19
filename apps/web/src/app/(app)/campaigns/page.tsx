import type { Metadata } from 'next';
import { Suspense } from 'react';
import { CampaignsScreen } from '@web/features/outreach/campaigns-screen';
import { tx } from '@web/i18n';

export const generateMetadata = (): Metadata => ({ title: tx('meta.campaigns') });

export default function Page() {
  return (
    <Suspense>
      <CampaignsScreen />
    </Suspense>
  );
}
