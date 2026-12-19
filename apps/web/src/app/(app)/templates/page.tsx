import type { Metadata } from 'next';
import { TemplatesScreen } from '@web/features/outreach/templates-screen';

export const metadata: Metadata = { title: 'Templates' };

export default function Page() {
  return <TemplatesScreen />;
}
