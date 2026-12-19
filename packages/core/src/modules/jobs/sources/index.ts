import { ashby, greenhouse, lever, workday } from '@core/modules/jobs/sources/ats';
import {
  adzuna,
  arbeitnow,
  hackernews,
  himalayas,
  jobicy,
  remoteok,
  remotive,
  weworkremotely,
} from '@core/modules/jobs/sources/feeds';
import { findwork, jooble } from '@core/modules/jobs/sources/boards';
import { naukri } from '@core/modules/jobs/sources/naukri';
import { careers, linkedin, wellfound } from '@core/modules/jobs/sources/scraper';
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
  jooble,
  findwork,
  linkedin,
  naukri,
  wellfound,
  careers,
];
