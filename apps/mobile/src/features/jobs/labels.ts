import type { JobSource } from '@jobbuddy/shared';
import { tx } from '@mobile/i18n';

const SOURCE_NAME: Record<Exclude<JobSource, 'manual'>, string> = {
  greenhouse: 'Greenhouse',
  lever: 'Lever',
  ashby: 'Ashby',
  workday: 'Workday',
  workable: 'Workable',
  pinpoint: 'Pinpoint',
  recruitee: 'Recruitee',
  smartrecruiters: 'SmartRecruiters',
  teamtailor: 'Teamtailor',
  remotive: 'Remotive',
  remoteok: 'Remote OK',
  jobicy: 'Jobicy',
  himalayas: 'Himalayas',
  arbeitnow: 'Arbeitnow',
  weworkremotely: 'We Work Remotely',
  hackernews: 'Hacker News',
  getonbrd: 'Get on Board',
  mycareersfuture: 'MyCareersFuture',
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
  builtin: 'Built In',
  jobbank: 'Job Bank',
  jobberman: 'Jobberman',
  brightermonday: 'BrighterMonday',
};

export const sourceName = (source: JobSource) =>
  source === 'manual' ? tx('jobDetail.sourceManual') : SOURCE_NAME[source];
