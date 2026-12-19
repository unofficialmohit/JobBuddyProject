import { parseSalaryText } from '@core/modules/jobs/infer';
import { compact, makeJob, relativePosted } from '@core/modules/jobs/sources/common';
import type { JobSourceAdapter, NormalizedJob, SourceContext } from '@core/modules/jobs/types';
import { htmlToText } from '@core/modules/jobs/text';

/*
 * Naukri. Its search API wants a captcha token only a real browser can produce, so where the host lends a
 * browser (the phone app) we load Naukri's own search page and read the job JSON that page fetches. Without a
 * browser the Python worker, when configured, is the fallback.
 */

const BASE = 'https://www.naukri.com';
const API_MATCH = '/jobapi/v3/search';
const MAX_DESIGNATIONS = 2;

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

/** Naukri's search page for one keyword phrase and an optional city. */
export function naukriSearchUrl(keyword: string, city: string | null): string {
  const kw = slug(keyword) || 'jobs';
  const loc = city ? slug(city) : '';
  const path = `/${kw}-jobs${loc ? `-in-${loc}` : ''}`;
  const q = new URLSearchParams({ k: keyword });
  if (city) q.set('l', city);
  return `${BASE}${path}?${q.toString()}`;
}

type Placeholder = { type?: string; label?: string };
type Item = {
  title?: string;
  jobId?: string | number;
  companyName?: string;
  jdURL?: string;
  createdDate?: number;
  jobDescription?: string;
  footerPlaceholderLabel?: string;
  placeholders?: Placeholder[];
};

const placeholder = (item: Item, kind: string): string | null =>
  item.placeholders?.find(p => p.type === kind && p.label)?.label ?? null;

/** Maps the search API's JSON to jobs; unusable records are dropped. */
export function parseNaukri(json: unknown, now = new Date()): NormalizedJob[] {
  const items = (json as { jobDetails?: unknown })?.jobDetails;
  if (!Array.isArray(items)) return [];
  const seen = new Set<string>();
  return compact(
    (items as Item[]).map(item => {
      if (!item || typeof item !== 'object' || !item.jobId || !item.title) return null;
      const id = String(item.jobId);
      if (seen.has(id)) return null;
      seen.add(id);
      const path = (item.jdURL ?? `/job-listings-${id}`).split('?')[0] ?? '';
      let salary = placeholder(item, 'salary');
      if (salary && /not disclosed/i.test(salary)) salary = null;
      const created = typeof item.createdDate === 'number' && item.createdDate > 0 ? item.createdDate : null;
      return makeJob({
        source: 'naukri',
        externalId: id,
        company: item.companyName,
        title: item.title,
        location: placeholder(item, 'location'),
        description: htmlToText(item.jobDescription),
        url: new URL(path, BASE).toString(),
        postedAt: created ?? relativePosted(item.footerPlaceholderLabel, now)?.toISOString(),
        salary: salary ? parseSalaryText(salary) : null,
      });
    }),
  );
}

async function viaBrowser(ctx: SourceContext, browser: NonNullable<SourceContext['browser']>) {
  const city = ctx.query.cities[0] ?? null;
  const designations = ctx.query.designations.slice(0, MAX_DESIGNATIONS);
  const jobs: NormalizedJob[] = [];
  const seen = new Set<string>();
  let lastError: Error | null = null;
  let loaded = 0;
  for (const keyword of designations) {
    try {
      const body = await browser.fetchCaptured(naukriSearchUrl(keyword, city), API_MATCH);
      loaded++;
      for (const job of parseNaukri(JSON.parse(body))) {
        if (!seen.has(job.externalId) && ctx.relevant(job.title)) {
          seen.add(job.externalId);
          jobs.push(job);
        }
      }
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      ctx.log(`naukri "${keyword}": ${lastError.message}`);
    }
  }
  if (!loaded && lastError) throw lastError;
  return jobs;
}

export const naukri: JobSourceAdapter = {
  name: 'naukri',
  enabled: ctx => !!ctx.browser || !!ctx.scraper,
  fetchJobs: ctx => {
    if (ctx.browser) return ctx.query.designations.length ? viaBrowser(ctx, ctx.browser) : Promise.resolve([]);
    return ctx.scraperRun ? ctx.scraperRun.search('naukri') : Promise.resolve([]);
  },
};
