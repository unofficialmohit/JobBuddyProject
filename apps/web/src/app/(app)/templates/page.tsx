import { TemplatesScreen } from '@web/features/outreach/templates-screen';
import { pageTitle } from '@web/i18n/request';

export const generateMetadata = pageTitle('templates');

export default function Page() {
  return <TemplatesScreen />;
}
