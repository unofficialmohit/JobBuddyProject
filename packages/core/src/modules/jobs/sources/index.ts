import {
  ashby,
  greenhouse,
  lever,
  pinpoint,
  recruitee,
  smartrecruiters,
  teamtailor,
  workable,
  workday,
} from '@core/modules/jobs/sources/ats';
import { getonbrd, mycareersfuture } from '@core/modules/jobs/sources/regional';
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
import {
  brightermonday,
  builtin,
  careers,
  jobbank,
  jobberman,
  linkedin,
  wellfound,
} from '@core/modules/jobs/sources/scraper';
import type { JobSourceAdapter } from '@core/modules/jobs/types';

/** Every job source, in the order results are preferred when the same job appears twice. */
export const JOB_SOURCE_ADAPTERS: readonly JobSourceAdapter[] = [
  greenhouse,
  lever,
  ashby,
  workday,
  workable,
  pinpoint,
  recruitee,
  smartrecruiters,
  teamtailor,
  himalayas,
  remotive,
  jobicy,
  remoteok,
  weworkremotely,
  arbeitnow,
  hackernews,
  getonbrd,
  mycareersfuture,
  adzuna,
  jooble,
  findwork,
  linkedin,
  naukri,
  wellfound,
  careers,
  builtin,
  jobbank,
  jobberman,
  brightermonday,
];
