import { TodayScreen } from '@web/features/dashboard/today-screen';
import { pageTitle } from '@web/i18n/request';

export const generateMetadata = pageTitle('today');

export default function Page() {
  return <TodayScreen />;
}
