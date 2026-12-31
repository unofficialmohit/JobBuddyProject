import { Suspense } from 'react';
import { SettingsScreen } from '@web/features/settings/settings-screen';
import { pageTitle } from '@web/i18n/request';

export const generateMetadata = pageTitle('settings');

export default function Page() {
  return (
    <Suspense>
      <SettingsScreen />
    </Suspense>
  );
}
