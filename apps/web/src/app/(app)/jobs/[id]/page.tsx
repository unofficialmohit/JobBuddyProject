import { AllJobsLink } from '@web/features/jobs/all-jobs-link';
import { JobDetailView } from '@web/features/jobs/job-detail';
import { pageTitle } from '@web/i18n/request';

export const generateMetadata = pageTitle('job');

export default async function Page(props: PageProps<'/jobs/[id]'>) {
  const { id } = await props.params;
  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:px-8 sm:py-8">
      <AllJobsLink />
      <JobDetailView id={id} />
    </div>
  );
}
