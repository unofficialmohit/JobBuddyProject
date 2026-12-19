import type { Metadata } from 'next';
import { CampaignScreen } from '@web/features/outreach/campaign-screen';
import { tx } from '@web/i18n';

export const generateMetadata = (): Metadata => ({ title: tx('meta.campaign') });

export default async function Page(props: PageProps<'/campaigns/[id]'>) {
  const { id } = await props.params;
  return <CampaignScreen id={id} />;
}
