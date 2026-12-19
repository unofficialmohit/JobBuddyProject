import type { Metadata } from 'next';
import { Onboarding } from '@web/features/onboarding/onboarding';
import { tx } from '@web/i18n';

export const generateMetadata = (): Metadata => ({ title: tx('meta.setUp') });

export default function Page() {
  return <Onboarding />;
}
