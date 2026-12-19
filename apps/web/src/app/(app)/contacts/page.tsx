import type { Metadata } from 'next';
import { ContactsScreen } from '@web/features/contacts/contacts-screen';
import { tx } from '@web/i18n';

export const generateMetadata = (): Metadata => ({ title: tx('meta.contacts') });

export default function Page() {
  return <ContactsScreen />;
}
