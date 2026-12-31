import { Suspense } from 'react';
import { OutboxScreen } from '@web/features/outreach/outbox-screen';
import { pageTitle } from '@web/i18n/request';

export const generateMetadata = pageTitle('outbox');

export default function Page() {
  return (
    <Suspense>
      <OutboxScreen />
    </Suspense>
  );
}
