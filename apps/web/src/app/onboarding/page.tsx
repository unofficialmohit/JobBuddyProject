import { Onboarding } from '@web/features/onboarding/onboarding';
import { pageTitle } from '@web/i18n/request';

export const generateMetadata = pageTitle('setUp');

export default function Page() {
  return <Onboarding />;
}
