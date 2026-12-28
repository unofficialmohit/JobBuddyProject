import { SCRAPER_SOURCES, type ScraperSource } from '@jobbuddy/shared';
import { parseSalaryText } from '@core/modules/jobs/infer';
import { compact, makeJob } from '@core/modules/jobs/sources/common';
import type { JobSourceAdapter, NormalizedJob, ScraperRun, SourceContext } from '@core/modules/jobs/types';
import { hasJobsFor, remoteOnly } from '@core/modules/jobs/sources/countries';
import type { ScraperClient, WorkerJob } from '@core/modules/scraper/client';

/* Sources read by the optional scraper worker. One worker call per refresh serves all of them. */

const PER_SOURCE_LIMIT = 50;

/** The worker sources read with Scrapy where it runs; the others keep the worker's plain fetcher. */
export const SCRAPY_SOURCES: readonly string[] = [
  'careers',
  'builtin',
  'jobbank',
  'jobberman',
  'brightermonday',
] satisfies ScraperSource[];

const keywordsOf = (ctx: SourceContext) =>
  [...new Set([...ctx.query.designations, ...ctx.query.skills.slice(0, 5)])].slice(0, 8);

const fromWorker = (source: ScraperSource, j: WorkerJob) =>
  makeJob({
    source,
    externalId: j.externalId,
    company: j.company,
    title: j.title,
    location: j.location,
    declaredMode: j.remote ? 'remote' : null,
    description: j.description,
    url: j.url,
    postedAt: j.postedAt,
    salary: parseSalaryText(j.salary),
    companyDomain: j.companyDomain,
  });

/** The jobs of a career page opened in the host's browser; a page that lists none may link to the one that does. */
export async function readInBrowser(ctx: SourceContext, pageUrl: string): Promise<NormalizedJob[]> {
  if (!ctx.browser || !ctx.scraper) return [];
  let url = pageUrl;
  for (let hop = 0; hop < 2; hop++) {
    const html = await ctx.browser.fetchPage(url);
    const { jobs, next } = await ctx.scraper.parsePage({ url, html, keywords: keywordsOf(ctx) });
    if (jobs.length || !next) return compact(jobs.map(j => fromWorker('careers', j)));
    url = next;
  }
  return [];
}

/** Starts one worker call (made on first use) for every enabled worker source and hands each adapter its slice. */
export function createScraperRun(
  client: ScraperClient,
  ctx: SourceContext,
  sources: readonly ScraperSource[],
): ScraperRun {
  let pending: Promise<Map<string, NormalizedJob[] | Error>> | null = null;

  const load = async () => {
    if (!(await client.healthy())) throw new Error('scraper worker is not reachable');
    const results = await client.searchJobs({
      sources: [...sources],
      keywords: keywordsOf(ctx),
      location: ctx.query.cities[0] ?? null,
      remote: ctx.query.workModes.includes('remote') && !ctx.query.workModes.some(m => m !== 'remote'),
      limit: PER_SOURCE_LIMIT,
      careerPages: ctx.careerPages,
      ignoreRobots: !!ctx.ignoreRobots,
      country: ctx.query.country,
      remoteOnly: sources.filter(s => remoteOnly(s, ctx)),
    });
    const out = new Map<string, NormalizedJob[] | Error>();
    for (const r of results) {
      if (!(SCRAPER_SOURCES as readonly string[]).includes(r.source)) continue;
      const source = r.source as ScraperSource;
      out.set(source, r.error ? new Error(r.error) : compact(r.jobs.map(j => fromWorker(source, j))));
    }
    return out;
  };

  return {
    async search(source) {
      pending ??= load();
      const result = (await pending).get(source);
      if (result instanceof Error) throw result;
      return result ?? [];
    },
  };
}

const workerAdapter = (name: ScraperSource): JobSourceAdapter => ({
  name,
  enabled: ctx => !!ctx.scraper && hasJobsFor(name, ctx),
  fetchJobs: ctx => (ctx.scraperRun ? ctx.scraperRun.search(name) : Promise.resolve([])),
});

export const linkedin = workerAdapter('linkedin');
export const wellfound = workerAdapter('wellfound');
export const careers = workerAdapter('careers');
/* Regional job sites the worker reads with Scrapy (urllib where Scrapy is not installed) */
export const builtin = workerAdapter('builtin');
export const jobbank = workerAdapter('jobbank');
export const jobberman = workerAdapter('jobberman');
export const brightermonday = workerAdapter('brightermonday');
