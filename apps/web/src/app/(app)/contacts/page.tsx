import { ContactsScreen } from '@web/features/contacts/contacts-screen';
import { pageTitle } from '@web/i18n/request';

export const generateMetadata = pageTitle('contacts');

export default function Page() {
  return <ContactsScreen />;
}
