import type { Metadata } from 'next';
import { CampaignScreen } from '@web/features/outreach/campaign-screen';

export const metadata: Metadata = { title: 'Campaign' };

export default async function Page(props: PageProps<'/campaigns/[id]'>) {
  const { id } = await props.params;
  return <CampaignScreen id={id} />;
}
