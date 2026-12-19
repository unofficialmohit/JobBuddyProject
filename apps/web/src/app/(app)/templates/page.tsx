import type { Metadata } from 'next';
import { TemplatesScreen } from '@web/features/outreach/templates-screen';
import { tx } from '@web/i18n';

export const generateMetadata = (): Metadata => ({ title: tx('meta.templates') });

export default function Page() {
  return <TemplatesScreen />;
}
