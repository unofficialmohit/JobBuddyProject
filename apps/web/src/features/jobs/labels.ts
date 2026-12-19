import type { JobSource } from '@jobbuddy/shared';
import { tx } from '@web/i18n';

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

/** Job board names stay as they are; a job added by hand shows the translated source page label. */
export const sourceName = (source: JobSource) => (source === 'manual' ? tx('jobs.sourcePage') : SOURCE_NAME[source]);
