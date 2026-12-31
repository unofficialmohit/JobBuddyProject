import { CampaignScreen } from '@web/features/outreach/campaign-screen';
import { pageTitle } from '@web/i18n/request';

export const generateMetadata = pageTitle('campaign');

export default async function Page(props: PageProps<'/campaigns/[id]'>) {
  const { id } = await props.params;
  return <CampaignScreen id={id} />;
}
