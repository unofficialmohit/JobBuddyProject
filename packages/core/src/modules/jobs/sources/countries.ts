import type { JobSource } from '@jobbuddy/shared';
import type { SourceContext } from '@core/modules/jobs/types';

/** The countries Adzuna has a site for, with the currency it pays in. */
export const ADZUNA_CURRENCY: Record<string, string> = {
  gb: 'GBP',
  us: 'USD',
  in: 'INR',
  au: 'AUD',
  ca: 'CAD',
  sg: 'SGD',
  nz: 'NZD',
  za: 'ZAR',
  br: 'BRL',
  mx: 'MXN',
  pl: 'PLN',
  ch: 'CHF',
  at: 'EUR',
  be: 'EUR',
  de: 'EUR',
  es: 'EUR',
  fr: 'EUR',
  it: 'EUR',
  nl: 'EUR',
};

const LATIN_AMERICA = [
  'ar',
  'bo',
  'br',
  'cl',
  'co',
  'cr',
  'do',
  'ec',
  'gt',
  'hn',
  'mx',
  'ni',
  'pa',
  'pe',
  'pr',
  'py',
  'sv',
  'uy',
  've',
];

/** The countries each regional source serves, by ISO code. The worker sources are read by apps/scraper. */
const SOURCE_COUNTRIES: Partial<Record<JobSource, readonly string[]>> = {
  adzuna: Object.keys(ADZUNA_CURRENCY),
  getonbrd: LATIN_AMERICA,
  mycareersfuture: ['sg'],
  builtin: ['us'],
  jobbank: ['ca'],
  jobberman: ['ng', 'gh'],
  brightermonday: ['ke', 'ug', 'tz'],
};

type Search = Pick<SourceContext, 'query'>;

const servesCountry = (source: JobSource, ctx: Search): boolean =>
  SOURCE_COUNTRIES[source]?.includes(ctx.query.country.toLowerCase()) ?? true;

/** The source does not cover the user's country, but they want remote work: only its remote jobs are of use. */
export const remoteOnly = (source: JobSource, ctx: Search): boolean =>
  !servesCountry(source, ctx) && ctx.query.workModes.includes('remote');

/** Whether the source has jobs for this user: it covers their country, or they want remote work. */
export const hasJobsFor = (source: JobSource, ctx: Search): boolean =>
  servesCountry(source, ctx) || remoteOnly(source, ctx);
