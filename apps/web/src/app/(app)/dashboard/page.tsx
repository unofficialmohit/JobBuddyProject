import type { Metadata } from 'next';
import { TodayScreen } from '@web/features/dashboard/today-screen';

export const metadata: Metadata = { title: 'Today' };

export default function Page() {
  return <TodayScreen />;
}
