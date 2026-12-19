import type { Metadata } from 'next';
import { Suspense } from 'react';
import { CampaignsScreen } from '@web/features/outreach/campaigns-screen';

export const metadata: Metadata = { title: 'Campaigns' };

export default function Page() {
  return (
    <Suspense>
      <CampaignsScreen />
    </Suspense>
  );
}
