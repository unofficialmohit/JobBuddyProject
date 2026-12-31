'use client';

import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { tx } from '@web/i18n';

/** The way back from a job's own page. Drawn in the browser too, so it follows a new language at once. */
export function AllJobsLink() {
  return (
    <Link
      href="/jobs"
      className="mb-6 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
    >
      <ArrowLeft className="size-4" /> {tx('jobs.detail.allJobs')}
    </Link>
  );
}
