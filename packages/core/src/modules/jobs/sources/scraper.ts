import { SCRAPER_SOURCES, type ScraperSource } from '@jobbuddy/shared';
import { parseSalaryText } from '@core/modules/jobs/infer';
import { compact, makeJob } from '@core/modules/jobs/sources/common';
import type { JobSourceAdapter, NormalizedJob, ScraperRun, SourceContext } from '@core/modules/jobs/types';
import type { ScraperClient } from '@core/modules/scraper/client';

/* Sources read by the optional scraper worker. One worker call per refresh serves all of them. */

const PER_SOURCE_LIMIT = 50;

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
      keywords: [...new Set([...ctx.query.designations, ...ctx.query.skills.slice(0, 5)])].slice(0, 8),
      location: ctx.query.cities[0] ?? null,
      remote: ctx.query.workModes.includes('remote') && !ctx.query.workModes.some(m => m !== 'remote'),
      limit: PER_SOURCE_LIMIT,
      careerPages: ctx.careerPages,
    });
    const out = new Map<string, NormalizedJob[] | Error>();
    for (const r of results) {
      if (!(SCRAPER_SOURCES as readonly string[]).includes(r.source)) continue;
      const source = r.source as ScraperSource;
      out.set(
        source,
        r.error
          ? new Error(r.error)
          : compact(
              r.jobs.map(j =>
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
                }),
              ),
            ),
      );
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
  enabled: ctx => !!ctx.scraper && (name !== 'careers' || ctx.careerPages.length > 0),
  fetchJobs: ctx => (ctx.scraperRun ? ctx.scraperRun.search(name) : Promise.resolve([])),
});

export const linkedin = workerAdapter('linkedin');
export const wellfound = workerAdapter('wellfound');
export const careers = workerAdapter('careers');
