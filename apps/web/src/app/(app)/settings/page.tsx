import type { Metadata } from 'next';
import { Suspense } from 'react';
import { SettingsScreen } from '@web/features/settings/settings-screen';
import { tx } from '@web/i18n';

export const generateMetadata = (): Metadata => ({ title: tx('meta.settings') });

export default function Page() {
  return (
    <Suspense>
      <SettingsScreen />
    </Suspense>
  );
}
