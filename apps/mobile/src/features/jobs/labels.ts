import type { JobSource } from '@jobbuddy/shared';
import { tx } from '@mobile/i18n';

const SOURCE_NAME: Record<Exclude<JobSource, 'manual'>, string> = {
  greenhouse: 'Greenhouse',
  lever: 'Lever',
  ashby: 'Ashby',
  workday: 'Workday',
  remotive: 'Remotive',
  remoteok: 'Remote OK',
  jobicy: 'Jobicy',
  himalayas: 'Himalayas',
  arbeitnow: 'Arbeitnow',
  weworkremotely: 'We Work Remotely',
  hackernews: 'Hacker News',
  adzuna: 'Adzuna',
  careerjet: 'Careerjet',
  themuse: 'The Muse',
  jooble: 'Jooble',
  devitjobs: 'DevITjobs UK',
  findwork: 'FindWork',
  linkedin: 'LinkedIn',
  naukri: 'Naukri',
  wellfound: 'Wellfound',
  careers: 'Career pages',
};

export const sourceName = (source: JobSource) =>
  source === 'manual' ? tx('jobDetail.sourceManual') : SOURCE_NAME[source];
