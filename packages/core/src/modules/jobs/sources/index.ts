import { ashby, greenhouse, lever, workday } from '@core/modules/jobs/sources/ats';
import {
  adzuna,
  arbeitnow,
  careerjet,
  hackernews,
  himalayas,
  jobicy,
  remoteok,
  remotive,
  weworkremotely,
} from '@core/modules/jobs/sources/feeds';
import type { JobSourceAdapter } from '@core/modules/jobs/types';

/** Every job source, in the order results are preferred when the same job appears twice. */
export const JOB_SOURCE_ADAPTERS: readonly JobSourceAdapter[] = [
  greenhouse,
  lever,
  ashby,
  workday,
  himalayas,
  remotive,
  jobicy,
  remoteok,
  weworkremotely,
  arbeitnow,
  hackernews,
  adzuna,
  careerjet,
];
