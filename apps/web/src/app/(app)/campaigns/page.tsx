import { Suspense } from 'react';
import { CampaignsScreen } from '@web/features/outreach/campaigns-screen';
import { pageTitle } from '@web/i18n/request';

export const generateMetadata = pageTitle('campaigns');

export default function Page() {
  return (
    <Suspense>
      <CampaignsScreen />
    </Suspense>
  );
}
