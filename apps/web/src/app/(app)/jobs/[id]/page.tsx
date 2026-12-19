import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { JobDetailView } from '@web/features/jobs/job-detail';

export const metadata: Metadata = { title: 'Job' };

export default async function Page(props: PageProps<'/jobs/[id]'>) {
  const { id } = await props.params;
  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:px-8 sm:py-8">
      <Link
        href="/jobs"
        className="mb-6 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" /> All jobs
      </Link>
      <JobDetailView id={id} />
    </div>
  );
}
