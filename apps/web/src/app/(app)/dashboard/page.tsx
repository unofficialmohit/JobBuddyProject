import type { Metadata } from 'next';
import { TodayScreen } from '@web/features/dashboard/today-screen';
import { tx } from '@web/i18n';

export const generateMetadata = (): Metadata => ({ title: tx('meta.today') });

export default function Page() {
  return <TodayScreen />;
}
